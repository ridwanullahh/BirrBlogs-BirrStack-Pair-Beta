/// <reference path="../.astro/types.d.ts" />
/// <reference types="astro/client" />

interface ImportMetaEnv {
  /** Fleet pair backend base URL (injected at build via CF Pages settings). */
  readonly API_BASE: string;
  /** Public site origin (injected at build via CF Pages settings). */
  readonly SITE_BASE: string;
  readonly PUBLIC_SITE_URL: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
