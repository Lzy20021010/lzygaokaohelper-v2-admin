/**
 * 该文件可自行根据业务逻辑进行调整
 */
import type { RequestClientOptions } from '@vben/request';

import { useAppConfig } from '@vben/hooks';
import { preferences } from '@vben/preferences';
import {
  authenticateResponseInterceptor,
  defaultResponseInterceptor,
  errorMessageResponseInterceptor,
  RequestClient,
} from '@vben/request';
import { useAccessStore } from '@vben/stores';

import { message } from 'ant-design-vue';

import { refreshTokenApi } from '#/api/core';
import { useAuthStore } from '#/store';

const { apiURL } = useAppConfig(import.meta.env, import.meta.env.PROD);

function createRequestClient(baseURL: string, options?: RequestClientOptions) {
  const client = new RequestClient({
    ...options,
    baseURL,
  });

  /**
   * 重新认证逻辑
   */
  async function doReAuthenticate() {
    console.warn('Access token or refresh token is invalid or expired. ');
    const accessStore = useAccessStore();
    const authStore = useAuthStore();
    accessStore.setAccessToken(null);
    if (
      preferences.app.loginExpiredMode === 'modal' &&
      accessStore.isAccessChecked
    ) {
      accessStore.setLoginExpired(true);
    } else {
      await authStore.logout();
    }
  }

  /**
   * 刷新 token 逻辑
   */
  async function doRefreshToken() {
    const accessStore = useAccessStore();
    const resp = await refreshTokenApi();
    const newToken = resp.token;
    accessStore.setAccessToken(newToken);
    return newToken;
  }

  function formatToken(token: null | string) {
    return token ? `Bearer ${token}` : null;
  }

  // 获取 CSRF Token（从 cookie 中读取）
  function getCsrfToken(): null | string {
    if (typeof document === 'undefined') {
      return null;
    }
    const name = 'csrftoken';
    const match = document.cookie.match(
      String.raw`(?:^|;\s*)${name}\s*=\s*([^;]+)(?:\s*;|$)`,
    );
    return match ? match[1] || null : null;
  }

  // 请求头处理
  client.addRequestInterceptor({
    fulfilled: async (config) => {
      const accessStore = useAccessStore();

      config.headers.Authorization = formatToken(accessStore.accessToken);
      config.headers['Accept-Language'] = preferences.app.locale;

      // 添加 CSRF Token（如果存在）
      const csrfToken = getCsrfToken();
      if (csrfToken) {
        config.headers['X-CSRFToken'] = csrfToken;
        // 开发环境下打印 CSRF token 信息，方便调试
        if (import.meta.env.DEV) {
          console.warn(
            '[CSRF Token]',
            '已添加 CSRF Token 到请求头:',
            `${csrfToken.slice(0, 8)}...`,
          );
        }
      } else {
        // 开发环境下提示警告
        if (import.meta.env.DEV) {
          console.warn(
            '[CSRF Token]',
            '未找到 CSRF Token，请检查后端是否设置了 csrftoken cookie',
          );
        }
      }

      return config;
    },
  });

  // 处理返回的响应数据格式 - 适配 Django DRF 返回格式
  client.addResponseInterceptor(
    defaultResponseInterceptor({
      codeField: 'success',
      dataField: '', // 空字符串表示直接使用整个响应体作为 data
      successCode: true as unknown as number,
    }),
  );

  // token 过期的处理
  client.addResponseInterceptor(
    authenticateResponseInterceptor({
      client,
      doReAuthenticate,
      doRefreshToken,
      enableRefreshToken: preferences.app.enableRefreshToken,
      formatToken,
    }),
  );

  // 通用的错误处理，如果没有进入上面的错误处理逻辑，就会进入这里
  client.addResponseInterceptor(
    errorMessageResponseInterceptor((msg: string, error) => {
      // 这里可以根据业务进行定制，你可以拿到 error 内的信息进行定制化处理，根据不同的 code 做不同的提示，而不是直接使用 message.error 提示 msg
      // 当前 mock 接口返回的错误字段是 error 或者 message
      const responseData = error?.response?.data ?? {};
      const rawDetail = responseData?.detail;
      const errorMessage =
        responseData?.error ??
        responseData?.message ??
        (typeof rawDetail === 'string' ? rawDetail : '');

      // 检查是否需要静默处理（不显示错误提示）
      const url = error?.config?.url || '';
      const isSilentError =
        // 考生档案不存在的情况，由页面自行处理
        (url.includes('/profile/') &&
          (errorMessage === '档案记录不存在' ||
            error?.response?.status === 404)) ||
        // FE-4：服务进度 404 为设计内「尚未创建」态，由页面自行处理（不弹红字）
        (url.includes('/progress/') && error?.response?.status === 404) ||
        // FE-W21-30：产品保存的业务校验（如重名）由 product-modal 自行展示具体原因
        (url.includes('/products/') && error?.response?.status === 400);

      if (!isSilentError) {
        // 如果没有错误信息，则会根据状态码进行提示
        message.error(errorMessage || msg);
      }
    }),
  );

  // W-6：RequestClient.request 会把 axios 错误替换为 error.response.data（request-client.ts:170），
  // 导致组件层拿不到 HTTP 状态码。此处把状态码盖章进响应体，供各页读取（不改 body 其余结构）。
  // 必须注册在 errorMessageResponseInterceptor 之后，保证拦截器链末端仍是原样 reject。
  client.addResponseInterceptor({
    rejected: (error: any) => {
      const data = error?.response?.data;
      const status = error?.response?.status;
      if (status && data && typeof data === 'object') {
        try {
          data.__httpStatus = status;
        } catch {
          // 只读/冻结对象时忽略，不影响原有抛出
        }
      }
      return Promise.reject(error);
    },
  });

  return client;
}

export const requestClient = createRequestClient(apiURL, {
  responseReturn: 'body',
});

export const baseRequestClient = new RequestClient({ baseURL: apiURL });
