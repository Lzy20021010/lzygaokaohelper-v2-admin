interface ImportMetaEnv {
  readonly VITE_APP_VERSION: string;
  readonly VITE_APP_NAMESPACE: string;
  readonly VITE_PORT: number;
  readonly VITE_BASE: string;
  readonly VITE_GLOB_API_URL: string;
  readonly VITE_NITRO_MOCK: string;
  readonly VITE_DEVTOOLS: string;
  readonly VITE_INJECT_APP_LOADING: string;
  readonly VITE_APP_TITLE: string;
  // Vite 默认环境变量
  readonly PROD: boolean;
  readonly DEV: boolean;
  readonly SSR: boolean;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue';

  const component: DefineComponent<object, object, any>;
  export default component;
}

declare module '#/*' {
  const value: any;
  export default value;
}
