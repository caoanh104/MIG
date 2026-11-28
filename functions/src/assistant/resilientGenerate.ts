/**
 * Gọi Gemini bền hơn: thử lại khi máy chủ Gemini quá tải (429/500/503/504) và chuyển sang
 * model dự phòng khi model chính không còn (404) hoặc quá tải kéo dài.
 *
 * Trong một câu hỏi, khi một model đã trả lời được thì các vòng sau (gọi công cụ) giữ đúng
 * model đó, vì Gemini 3.x gắn "thought signature" theo model.
 */
import type { GenerateContentParameters, GenerateContentResponse } from '@google/genai';

export type RawGenerate = (params: GenerateContentParameters) => Promise<GenerateContentResponse>;

/** Model dự phòng, theo thứ tự. gemini-3.5-flash đã bị Google đánh dấu ngừng và tự chuyển sang 3.6. */
export const FALLBACK_MODELS = ['gemini-3.6-flash', 'gemini-3.8-flash', 'gemini-3.5-flash'];

const RETRYABLE = new Set([429, 500, 503, 504]);
const MODEL_GONE = new Set([404]);

export function errorStatus(error: unknown): number | undefined {
  const e = error as { status?: unknown; code?: unknown; message?: unknown };
  if (typeof e?.status === 'number') return e.status;
  if (typeof e?.code === 'number') return e.code;
  const match = /\b(404|429|500|503|504)\b/.exec(String(e?.message || ''));
  return match ? Number(match[1]) : undefined;
}

export interface ResilientOptions {
  models?: string[];
  attemptsPerModel?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  onRetry?: (info: { model: string; attempt: number; status?: number }) => void;
}

export function resilientGenerate(raw: RawGenerate, options: ResilientOptions = {}): RawGenerate & { chosenModel: () => string | undefined } {
  const attempts = Math.max(1, options.attemptsPerModel ?? 2);
  const baseDelay = options.baseDelayMs ?? 1000;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let chosen: string | undefined;

  const call = async (params: GenerateContentParameters): Promise<GenerateContentResponse> => {
    const list = chosen
      ? [chosen]
      : [...new Set([params.model, ...(options.models ?? FALLBACK_MODELS)].filter(Boolean) as string[])];
    let lastError: unknown;
    for (const model of list) {
      for (let attempt = 1; attempt <= attempts; attempt += 1) {
        try {
          const response = await raw({ ...params, model });
          chosen = model;
          return response;
        } catch (error) {
          lastError = error;
          const status = errorStatus(error);
          options.onRetry?.({ model, attempt, status });
          if (status !== undefined && MODEL_GONE.has(status)) break; // sang model kế tiếp
          if (status === undefined || !RETRYABLE.has(status)) throw error; // lỗi khác: không thử lại
          if (attempt < attempts) await sleep(baseDelay * attempt);
        }
      }
    }
    throw lastError;
  };
  return Object.assign(call, { chosenModel: () => chosen });
}
