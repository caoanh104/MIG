import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  signOut,
  connectAuthEmulator
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const EMULATOR_HOST = 'http://127.0.0.1:9099';

export function emulatorLoginEnabled(): boolean {
  return import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true';
}

export interface ProvisionedLogin {
  uid: string;
  email: string;
}

/**
 * Tạo user Auth trên emulator cục bộ (127.0.0.1:9099), xác minh email và ghi claim phòng ban.
 * Không gọi Firebase production. Nếu emulator không chạy, ném lỗi để giao diện báo cách xử lý.
 */
export async function provisionEmulatorLogin(params: {
  email: string;
  password: string;
  claims?: Record<string, unknown>;
}): Promise<ProvisionedLogin> {
  if (!emulatorLoginEnabled()) {
    throw new Error(
      'Ứng dụng không tạo tài khoản Auth trên Firebase thật. Trên máy local hãy đặt VITE_USE_FIREBASE_EMULATOR=true và bật Auth emulator cổng 9099. Trên hệ thống thật chạy scripts/provision-login.ts.'
    );
  }
  if (params.password.length < 8) {
    throw new Error('Mật khẩu đăng nhập cần ít nhất 8 ký tự.');
  }
  const email = params.email.trim().toLowerCase();
  const name = `mig-provision-${Date.now()}`;
  const secondary: FirebaseApp = initializeApp(firebaseConfig, name);
  const secondaryAuth = getAuth(secondary);
  connectAuthEmulator(secondaryAuth, EMULATOR_HOST, { disableWarnings: true });
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, params.password);
    const uid = cred.user.uid;
    await signOut(secondaryAuth);
    await markEmulatorUserReady(uid, params.claims || {});
    return { uid, email };
  } finally {
    await deleteApp(secondary).catch(() => {});
  }
}

async function markEmulatorUserReady(uid: string, claims: Record<string, unknown>): Promise<void> {
  const projectId = firebaseConfig.projectId;
  const response = await fetch(
    `${EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:update`,
    {
      method: 'POST',
      headers: {
        Authorization: 'Bearer owner',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        localId: uid,
        emailVerified: true,
        customAttributes: JSON.stringify(claims)
      })
    }
  );
  if (!response.ok) {
    throw new Error('Auth emulator không xác minh được email. Hãy bật emulator cổng 9099.');
  }
}
