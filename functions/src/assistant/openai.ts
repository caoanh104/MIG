/**
 * Vòng gọi OpenAI (Responses API, function calling) cho Trợ lý MIG.
 * Cùng công cụ đọc, cùng lời nhắc và cùng giới hạn như bản Gemini (gemini.ts):
 * mô hình chỉ gọi các công cụ đọc trong tools.ts, bảng / biểu đồ do công cụ dựng từ số liệu thật.
 *
 * Gọi thẳng https://api.openai.com/v1/responses bằng fetch (Node 22), không thêm thư viện.
 * store: false, nên OpenAI không lưu cuộc hỏi; phần suy luận được gửi lại dạng mã hóa giữa các vòng.
 */
import { findTool, TOOLS, type AiBlock, type ToolContext } from './tools';
import type { Audience } from './scope';
import { MAX_ROUNDS, systemPrompt, type AssistantAnswer } from './gemini';

/** Model chính và dự phòng (theo thứ tự). Model không còn (404) thì sang model kế tiếp. */
export const OPENAI_MODEL = 'gpt-6-luna';
export const OPENAI_FALLBACK_MODELS = ['gpt-6-luna', 'gpt-5.6-luna', 'gpt-5.4-mini'];
const OPENAI_URL = 'https://api.openai.com/v1/responses';
const MAX_CALLS_PER_ROUND = 4;
const MAX_BLOCKS = 14;
const MAX_TEXT = 3500;
const REQUEST_TIMEOUT_MS = 40_000;
const RETRYABLE = new Set([429, 500, 502, 503, 504]);

export type OpenAIItem = Record<string, unknown>;
export interface OpenAIRequest {
  model: string;
  instructions: string;
  input: OpenAIItem[];
  tools?: OpenAIItem[];
  reasoning: { effort: string };
  max_output_tokens: number;
  store: false;
  include: string[];
}
export interface OpenAIResponse {
  output?: OpenAIItem[];
  usage?: { input_tokens?: number; output_tokens?: number };
}
export type OpenAIPost = (body: OpenAIRequest) => Promise<OpenAIResponse>;

export class OpenAIError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** POST thật tới OpenAI. Lỗi HTTP ném OpenAIError có mã, không kèm khóa. */
export function openAIFetch(apiKey: string): OpenAIPost {
  return async (body) => {
    const res = await fetch(OPENAI_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 300);
      throw new OpenAIError(res.status, `OpenAI ${res.status}: ${detail}`);
    }
    return (await res.json()) as OpenAIResponse;
  };
}

function statusOf(error: unknown): number | undefined {
  const s = (error as { status?: unknown })?.status;
  if (typeof s === 'number') return s;
  if ((error as Error)?.name === 'TimeoutError') return 504;
  return undefined;
}

/**
 * Thử lại khi OpenAI quá tải (429/5xx, hết giờ chờ) và chuyển model dự phòng khi model không còn (404).
 * Khi một model đã trả lời được thì các vòng sau giữ đúng model đó (phần suy luận gắn theo model).
 */
export function resilientOpenAI(post: OpenAIPost, options: {
  models?: string[];
  attemptsPerModel?: number;
  sleep?: (ms: number) => Promise<void>;
  onRetry?: (info: { model: string; attempt: number; status?: number }) => void;
} = {}): OpenAIPost & { chosenModel: () => string | undefined } {
  const attempts = Math.max(1, options.attemptsPerModel ?? 2);
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let chosen: string | undefined;
  const call = async (body: OpenAIRequest): Promise<OpenAIResponse> => {
    const list = chosen ? [chosen] : [...new Set([body.model, ...(options.models ?? OPENAI_FALLBACK_MODELS)])];
    let lastError: unknown;
    for (const model of list) {
      for (let attempt = 1; attempt <= attempts; attempt += 1) {
        try {
          const res = await post({ ...body, model });
          chosen = model;
          return res;
        } catch (error) {
          lastError = error;
          const status = statusOf(error);
          options.onRetry?.({ model, attempt, status });
          if (status === 404) break;
          if (status === undefined || !RETRYABLE.has(status)) throw error;
          if (attempt < attempts) await sleep(1000 * attempt);
        }
      }
    }
    throw lastError;
  };
  return Object.assign(call, { chosenModel: () => chosen });
}

function outputText(items: OpenAIItem[]): string {
  const parts: string[] = [];
  for (const item of items) {
    if (item.type !== 'message' || !Array.isArray(item.content)) continue;
    for (const c of item.content as OpenAIItem[]) {
      if (c.type === 'output_text' && typeof c.text === 'string') parts.push(c.text);
    }
  }
  return parts.join('\n').trim();
}

function parseArgs(raw: unknown): Record<string, unknown> {
  if (typeof raw !== 'string' || !raw) return {};
  try {
    const value = JSON.parse(raw);
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function dedupe(blocks: AiBlock[]): AiBlock[] {
  const seen = new Set<string>();
  return blocks.filter((b) => {
    const key = JSON.stringify(b);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function runAssistantOpenAI(input: {
  post: OpenAIPost;
  ctx: ToolContext;
  question: string;
  viewer: string;
  model?: string;
}): Promise<AssistantAnswer> {
  const { post, ctx } = input;
  const conversation: OpenAIItem[] = [{ role: 'user', content: input.question }];
  const toolsCalled: string[] = [];
  const blocks: AiBlock[] = [];
  let audience: Audience = 'ROOM';
  let text = '';
  const usage = { input: 0, output: 0 };
  const tools = TOOLS.map((t) => ({
    type: 'function',
    name: t.name,
    description: t.description,
    parameters: t.parametersJsonSchema,
    strict: false,
  }));

  for (let round = 0; round <= MAX_ROUNDS; round += 1) {
    const lastRound = round === MAX_ROUNDS;
    const response = await post({
      model: input.model || OPENAI_MODEL,
      instructions: systemPrompt(ctx.today, input.viewer),
      input: conversation,
      // Vòng cuối không đưa công cụ để buộc mô hình trả lời bằng chữ.
      ...(lastRound ? {} : { tools }),
      reasoning: { effort: 'low' },
      max_output_tokens: 4096,
      store: false,
      include: ['reasoning.encrypted_content'],
    });
    usage.input += response.usage?.input_tokens || 0;
    usage.output += response.usage?.output_tokens || 0;
    const output = Array.isArray(response.output) ? response.output : [];
    const calls = output.filter((item) => item.type === 'function_call').slice(0, MAX_CALLS_PER_ROUND);
    if (!calls.length || lastRound) {
      text = outputText(output);
      break;
    }
    // Gửi lại nguyên các mục mô hình vừa trả (kể cả suy luận mã hóa), rồi kết quả từng công cụ.
    // Lệnh gọi vượt giới hạn mỗi vòng vẫn phải có kết quả, nên trả "bỏ qua" cho chúng.
    conversation.push(...output);
    const allowed = new Set(calls.map((c) => c.call_id));
    for (const item of output) {
      if (item.type !== 'function_call') continue;
      const name = String(item.name || '');
      let result: Record<string, unknown>;
      if (!allowed.has(item.call_id)) {
        result = { loi: 'BO_QUA', thong_bao: 'Quá nhiều lệnh trong một lượt, bỏ qua.' };
      } else {
        const tool = findTool(name);
        if (!tool) {
          result = { loi: 'KHONG_CO_CONG_CU', thong_bao: 'Công cụ không tồn tại.' };
        } else {
          toolsCalled.push(name);
          try {
            const out = await tool.run(ctx, parseArgs(item.arguments));
            result = out.result;
            blocks.push(...out.blocks);
            if (out.audience === 'PRIVATE') audience = 'PRIVATE';
          } catch {
            result = { loi: 'LOI_DOC_DU_LIEU', thong_bao: 'Không đọc được dữ liệu lúc này.' };
          }
        }
      }
      conversation.push({ type: 'function_call_output', call_id: item.call_id, output: JSON.stringify(result) });
    }
  }

  if (!text) text = blocks.length ? 'Đây là số liệu tra được.' : 'Mình chưa tìm được câu trả lời từ dữ liệu của phần mềm.';
  return {
    text: text.slice(0, MAX_TEXT),
    blocks: dedupe(blocks).slice(0, MAX_BLOCKS),
    audience,
    toolsCalled,
    usage,
  };
}
