import { auth, firebaseApp } from './firebase';
import { messageForGrantError, type UploadFileIntent } from '../support/uploadGrantClient';

let emulatorConnected = false;

export async function grantSupportUpload(
  ticketId: string,
  files: UploadFileIntent[]
): Promise<{ ticketId: string; expiresAt: number; storagePrefix: string }> {
  const { getFunctions, httpsCallable, connectFunctionsEmulator } = await import('firebase/functions');
  const functions = getFunctions(firebaseApp, 'asia-southeast1');
  if (import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true' && !emulatorConnected) {
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
    emulatorConnected = true;
  }
  const call = httpsCallable<
    { ticketId: string; files: UploadFileIntent[] },
    { ticketId: string; expiresAt: number; storagePrefix: string }
  >(functions, 'grantSupportUpload');
  try {
    const response = await call({ ticketId, files });
    if (!auth.currentUser) {
      throw new Error('Phiên đăng nhập chưa sẵn sàng. Hãy đăng nhập lại rồi gửi phiếu.');
    }
    await auth.currentUser.getIdToken(true);
    return response.data;
  } catch (error) {
    if (error instanceof Error && (
      error.message.startsWith('Phiên đăng nhập') ||
      error.message.startsWith('Chưa bật')
    )) {
      throw error;
    }
    const code = String((error as { code?: string }).code || '');
    const message = error instanceof Error ? error.message : '';
    throw new Error(messageForGrantError(code, message));
  }
}
