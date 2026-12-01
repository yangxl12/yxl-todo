/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

/** 构建时写入的版本标记，见 vite.config.ts 的 readStamp。 */
declare const __APP_VERSION__: { id: string; builtAt: string }
