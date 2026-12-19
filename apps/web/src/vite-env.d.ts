/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Address of the platform server (apps/api), set at build time once it is hosted. */
  readonly VITE_FIRMOS_API_URL?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
