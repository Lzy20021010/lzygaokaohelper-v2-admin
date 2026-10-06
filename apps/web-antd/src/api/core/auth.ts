import { useAccessStore } from '@vben/stores';

import { requestClient } from '#/api/request';

export namespace AuthApi {
  /** 登录接口参数 */
  export interface LoginParams {
    password: string;
    username: string;
  }

  /** 登录接口返回值 - Django user_role 模块格式 */
  export interface LoginResult {
    token: string;
    success: boolean;
    message: string;
    user?: UserInfo;
  }

  /** 用户信息 - 对应后端的 UserDetailSerializer */
  export interface UserInfo {
    id: number;
    username: string;
    real_name?: string;
    email?: string;
    avatar?: string;
    roles?: string[];
    homePath?: string;
  }

  export interface RefreshTokenResult {
    token: string;
    status: number;
  }
}

/**
 * 登录 - 对接 Django user_role 模块
 * 后端接口：POST /user_role/api/auth/login/
 */
export async function loginApi(data: AuthApi.LoginParams) {
  return requestClient.post<AuthApi.LoginResult>(
    '/user_role/api/auth/login/',
    data,
  );
}

/**
 * 刷新 token - 如后端未实现可保留此函数供框架使用
 * 后端接口：POST /user_role/api/auth/token/refresh/
 */
export async function refreshTokenApi() {
  // 如果后端未实现刷新接口，返回当前 token
  const accessStore = useAccessStore();
  return {
    token: accessStore.accessToken || '',
    status: 200,
  };
}

/**
 * 退出登录
 * 后端接口：POST /user_role/api/auth/logout/
 */
export async function logoutApi() {
  return requestClient.post('/user_role/api/auth/logout/');
}
