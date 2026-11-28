// Trợ lý MIG ở client: nhận diện @TroLyMIG và gọi callable askMigAssistant.
// Firebase được nạp động để file này import được trong test thuần (tsx).
import { callableErrorMessage } from './callableError';

export const ASSISTANT_MENTION = '@TroLyMIG';
export const MAX_ASSISTANT_QUESTION = 1000;

const MENTION = /^\s*@TroLyMIG(?![A-Za-z0-9_])/i;

/** Tin bắt đầu bằng @TroLyMIG (không phân biệt hoa thường, cho phép khoảng trắng đầu). */
export function isAssistantMention(text: string | null | undefined): boolean {
  return typeof text === 'string' && MENTION.test(text);
}

/** Phần câu hỏi sau @TroLyMIG. */
export function assistantQuestion(text: string): string {
  return text.replace(MENTION, '').replace(/^[\s,:]+/, '').trim();
}

export interface AssistantResult {
  /** Phòng nhận câu trả lời đầy đủ: phòng hiện tại, hoặc `ai_<uid>` khi số liệu chỉ gửi riêng. */
  roomId: string;
  messageId: string;
  private: boolean;
}

let emulatorConnected = false;

const FALLBACK: Record<string, string> = {
  'functions/unauthenticated': 'Cần đăng nhập.',
  'functions/permission-denied': 'Bạn không được dùng Trợ lý MIG trong phòng này.',
  'functions/resource-exhausted': 'Bạn đã hỏi quá nhiều trong 1 giờ. Thử lại sau.',
  'functions/invalid-argument': 'Câu hỏi trống hoặc dài quá 1000 ký tự.',
  'functions/unavailable': 'Trợ lý MIG đang bận. Thử lại sau ít phút.',
};

/** Gửi câu hỏi tới Trợ lý MIG. Câu trả lời được ghi thành tin `AI` trong phòng. */
export async function askAssistant(roomId: string, question: string): Promise<AssistantResult> {
  const text = assistantQuestion(question);
  if (!text || text.length > MAX_ASSISTANT_QUESTION) {
    throw new Error('Câu hỏi trống hoặc dài quá 1000 ký tự.');
  }
  const [{ firebaseApp }, { getFunctions, httpsCallable, connectFunctionsEmulator }] = await Promise.all([
    import('../lib/firebase'),
    import('firebase/functions'),
  ]);
  const functions = getFunctions(firebaseApp, 'asia-southeast1');
  if (import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true' && !emulatorConnected) {
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
    emulatorConnected = true;
  }
  const call = httpsCallable<{ roomId: string; question: string }, AssistantResult>(functions, 'askMigAssistant');
  try {
    const response = await call({ roomId, question: text });
    return response.data;
  } catch (error) {
    const code = String((error as { code?: string }).code || '');
    const message = callableErrorMessage(error);
    // Lỗi HttpsError của máy chủ đã viết bằng tiếng Việt.
    if (message && code !== 'functions/internal') throw new Error(message);
    throw new Error(FALLBACK[code] || 'Không gọi được Trợ lý MIG. Thử lại sau.');
  }
}
