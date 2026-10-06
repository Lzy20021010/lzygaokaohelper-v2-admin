import { requestClient } from '#/api/request';

export namespace UserApi {
  /** 用户详细信息 - 对应后端 UserDetailSerializer */
  export interface UserProfile {
    id: number;
    username: string;
    first_name: string;
    last_name: string;
    email: string;
    role: string;
    role_display: string;
    gender: 'F' | 'M';
    mobile: string;
    is_active: boolean;
    is_staff: boolean;
    is_superuser: boolean;
    last_login: string;
    hire_date: string;
    birthday?: string;
    groups: string[];
  }

  /** 更新用户信息请求参数 */
  export interface UpdateProfileParams {
    first_name?: string;
    last_name?: string;
    email?: string;
    gender?: 'F' | 'M';
    mobile?: string;
    birthday?: string;
  }

  /** 修改密码参数 */
  export interface ChangePasswordParams {
    old_password: string;
    new_password: string;
    confirm_password: string;
  }

  /** 修改密码响应 */
  export interface ChangePasswordResult {
    success: boolean;
    message: string;
    errors?: Record<string, string[]>;
  }

  /** API 响应格式 */
  export interface ApiResponse<T = any> {
    success: boolean;
    data?: T;
    message?: string;
    errors?: Record<string, string[]>;
  }
}

/**
 * 获取用户信息
 * 后端接口：GET /user_role/api/auth/profile/
 */
export async function getUserInfoApi() {
  const response = await requestClient.get<
    UserApi.ApiResponse<UserApi.UserProfile>
  >('/user_role/api/auth/profile/');
  console.error('=== getUserInfoApi 原始响应 (已处理) ===', response);

  // 由于响应拦截器配置为 dataField: '', response 已经是解包后的数据
  // 即 response = { success: true, data: {...}, from_cache: true }
  return response;
}

/**
 * 更新用户信息 (部分更新 - 推荐)
 * 后端接口：PATCH /user_role/api/user/update-profile/
 */
export async function updateProfileApi(data: UserApi.UpdateProfileParams) {
  return requestClient.patch<UserApi.ApiResponse<UserApi.UserProfile>>(
    '/user_role/api/user/update-profile/',
    data,
  );
}

/**
 * 修改密码
 * 后端接口：POST /user_role/api/user/change-password/
 */
export async function changePasswordApi(data: UserApi.ChangePasswordParams) {
  return requestClient.post<UserApi.ChangePasswordResult>(
    '/user_role/api/user/change-password/',
    data,
  );
}
