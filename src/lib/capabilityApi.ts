/** Mục 18 Hồ sơ năng lực: đọc và ghi qua hàm máy chủ readCapability / writeCapability (functions/src/capabilityCallables.ts). */
import { firebaseApp } from './firebase';
import { callableErrorMessage } from '../chat/callableError';
import type { CapabilityEntity, CapabilityFields, CapabilityFileRef, CapabilityReadResult, SubmitKind } from '../../functions/src/capability';

let emulatorConnected = false;

export type CapabilityInput =
  | {
      action: 'submit';
      id?: string;
      ifMatch?: string;
      seedKey?: string;
      entity: CapabilityEntity;
      kind: SubmitKind;
      fields: Omit<CapabilityFields, 'file'> & { file: CapabilityFileRef | null };
      changeNote: string;
    }
  | { action: 'decide'; id: string; ifMatch: string; decision: 'APPROVE' | 'REJECT'; reason: string };

async function call<I, O>(name: string, input: I): Promise<O> {
  const { getFunctions, httpsCallable, connectFunctionsEmulator } = await import('firebase/functions');
  const functions = getFunctions(firebaseApp, 'asia-southeast1');
  if (import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true' && !emulatorConnected) {
    try {
      connectFunctionsEmulator(functions, '127.0.0.1', 5001);
    } catch {
      // Đã nối emulator ở module khác.
    }
    emulatorConnected = true;
  }
  try {
    return (await httpsCallable<I, O>(functions, name)(input)).data;
  } catch (error) {
    const code = String((error as { code?: string }).code || '');
    const message = callableErrorMessage(error);
    if (code.endsWith('unavailable') || code.endsWith('internal') || (code.endsWith('not-found') && !message.startsWith('Không'))) {
      throw new Error('Chưa kết nối được dịch vụ hồ sơ năng lực. Thử lại sau.');
    }
    throw new Error(message || 'Không thực hiện được. Thử lại sau.');
  }
}

export const readCapability = () => call<Record<string, never>, CapabilityReadResult>('readCapability', {});
export const writeCapability = (input: CapabilityInput) => call<CapabilityInput, { id: string }>('writeCapability', input);
