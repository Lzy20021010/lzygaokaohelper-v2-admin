import type { Recordable, UserInfo } from '@vben/types';

import { ref } from 'vue';
import { useRouter } from 'vue-router';

import { LOGIN_PATH } from '@vben/constants';
import { preferences } from '@vben/preferences';
import { resetAllStores, useAccessStore, useUserStore } from '@vben/stores';

import { notification } from 'ant-design-vue';
import { defineStore } from 'pinia';

import { getUserInfoApi, loginApi, logoutApi } from '#/api';
import { $t } from '#/locales';
import { getUserRole, isSuperUser } from '#/utils/user-profile';

export const useAuthStore = defineStore('auth', () => {
  const accessStore = useAccessStore();
  const userStore = useUserStore();
  const router = useRouter();

  const loginLoading = ref(false);

  /**
   * 把后端角色码补成 roles 数组，供路由与菜单按角色过滤。
   * 后端只给单值 role；profile 接口返回外壳 { success, data }，登录接口返回裸用户
   * ⇒ 两种形态都要写，外层给路由守卫读，data 里给 user-profile 读。
   */
  function withRoles(raw: any) {
    if (!raw || typeof raw !== 'object') {
      return raw;
    }
    const role = getUserRole(raw);
    const roles = isSuperUser(raw)
      ? Array.from(new Set(['SA', ...(role ? [role] : [])]))
      : role
        ? [role]
        : [];
    return {
      ...raw,
      roles,
      ...(raw.data && typeof raw.data === 'object'
        ? { data: { ...raw.data, roles } }
        : {}),
    };
  }

  /**
   * 异步处理登录操作 - 对接 Django user_role 模块
   * @param params 登录表单数据
   */
  async function authLogin(
    params: Recordable<any>,
    onSuccess?: () => Promise<void> | void,
  ) {
    let userInfo: null | UserInfo = null;
    try {
      loginLoading.value = true;

      // 调用登录接口，后端返回格式：{ token, success, message, user }
      const response = await loginApi(params);
      const { token, user } = response;

      if (token) {
        // 存储 token
        accessStore.setAccessToken(token);

        // 优先使用登录接口返回的用户信息
        if (user) {
          userInfo = withRoles(user) as unknown as UserInfo;
          userStore.setUserInfo(userInfo);
        } else {
          // 如果登录接口未返回用户信息，则单独获取
          userInfo = await fetchUserInfo();
        }

        // 初始化权限码为空数组（后端未实现权限码接口）
        accessStore.setAccessCodes([]);

        if (accessStore.loginExpired) {
          accessStore.setLoginExpired(false);
        } else {
          onSuccess
            ? await onSuccess?.()
            : await router.push(
                preferences.app.defaultHomePath,
                // TODO 获取用户首页地址
                // userInfo?.homePath || preferences.app.defaultHomePath,
              );
        }

        if (userInfo?.realName) {
          notification.success({
            description: `${$t('authentication.loginSuccessDesc')}:${userInfo?.realName}`,
            duration: 3,
            message: $t('authentication.loginSuccess'),
          });
        }
      }
    } catch (error) {
      console.error('登录失败:', error);
      throw error;
    } finally {
      loginLoading.value = false;
    }

    return {
      userInfo,
    };
  }

  async function logout(redirect: boolean = true) {
    try {
      await logoutApi();
    } catch {
      // 不做任何处理
    }
    resetAllStores();
    accessStore.setLoginExpired(false);

    // 清除 CSRF cookie（如果存在）
    if (typeof document !== 'undefined') {
      document.cookie =
        'csrftoken=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT;';
    }

    // 回登录页带上当前路由地址
    await router.replace({
      path: LOGIN_PATH,
      query: redirect
        ? {
            redirect: encodeURIComponent(router.currentRoute.value.fullPath),
          }
        : {},
    });
  }

  async function fetchUserInfo() {
    let userInfo: null | UserInfo = null;
    try {
      userInfo = withRoles(await getUserInfoApi()) as unknown as UserInfo;
      userStore.setUserInfo(userInfo);
    } catch (error) {
      console.error('获取用户信息失败:', error);
    }
    return userInfo;
  }

  function $reset() {
    loginLoading.value = false;
  }

  return {
    $reset,
    authLogin,
    fetchUserInfo,
    loginLoading,
    logout,
  };
});
