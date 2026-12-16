/// <reference types="vite/client" />

interface AppRuntimeConfig {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_SHOW_DEMO_HINT?: string;
}

interface Window {
  __APP_CONFIG__?: AppRuntimeConfig;
}

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_SHOW_DEMO_HINT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
