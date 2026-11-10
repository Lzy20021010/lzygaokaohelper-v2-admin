import { defineConfig } from '@vben/vite-config';

export default defineConfig(async () => ({
  application: {},
  vite: {
    server: {
      host: 'www.lzygaokaohelper.com',
      allowedHosts: ['www.lzygaokaohelper.com'],
      proxy: {
        // user_role 模块代理
        '/user_role/api': {
          changeOrigin: true,
          target: 'http://www.lzygaokaohelper.com:8000',
          ws: true,
        },
        // workflow 模块代理
        '/workflow/api': {
          changeOrigin: true,
          target: 'http://www.lzygaokaohelper.com:8000',
          ws: true,
        },
        // ai_analysis 模块代理
        '/ai_analysis/api': {
          changeOrigin: true,
          target: 'http://www.lzygaokaohelper.com:8000',
          ws: true,
        },
        // rag 模块代理
        '/rag/api': {
          changeOrigin: true,
          target: 'http://www.lzygaokaohelper.com:8000',
          ws: true,
        },
        // core_data 模块代理
        '/core_data/api': {
          changeOrigin: true,
          target: 'http://www.lzygaokaohelper.com:8000',
          ws: true,
        },
        // agent 模块代理（W14-4 全局指令：POST /agent/api/command/）
        '/agent/api': {
          changeOrigin: true,
          target: 'http://www.lzygaokaohelper.com:8000',
          ws: true,
        },
      },
    },
  },
}));
