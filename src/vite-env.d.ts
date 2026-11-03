/// <reference types="vite/client" />

declare const __APP_VERSION__: string;
declare const __APP_BUILD_TIME__: string;

interface ImportMetaEnv {
  readonly VITE_USE_FIREBASE_EMULATOR?: string;
  readonly VITE_SUPPORT_STORAGE_BUCKET?: string;
}
