/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Set by scripts/local.ts: the addresses on the local chain, as JSON. */
  readonly VITE_LOCAL?: string;
}
