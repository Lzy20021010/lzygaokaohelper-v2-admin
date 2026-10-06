<script lang="ts" setup>
import { computed, watch } from 'vue';
import { useRouter } from 'vue-router';

import { AuthenticationLoginExpiredModal } from '@vben/common-ui';
import { useWatermark } from '@vben/hooks';
import { BasicLayout, LockScreen, UserDropdown } from '@vben/layouts';
import { preferences } from '@vben/preferences';
import { useAccessStore, useUserStore } from '@vben/stores';

import CryptoJS from 'crypto-js';

import { $t } from '#/locales';
import { useAuthStore } from '#/store';
import LoginForm from '#/views/_core/authentication/login.vue';

const router = useRouter();
const userStore = useUserStore();
const authStore = useAuthStore();
const accessStore = useAccessStore();
const { destroyWatermark, updateWatermark } = useWatermark();

// 生成 Gravatar 头像 URL（使用中国大陆镜像源）
function getGravatarUrl(email: string | undefined, size = 100): string {
  if (!email) {
    return preferences.app.defaultAvatar;
  }

  // 使用 crypto-js 的 md5 加密邮箱
  const hash = CryptoJS.MD5(email.trim().toLowerCase()).toString();

  // 使用中国大陆的 Gravatar 镜像源
  const gravatarMirrors = [
    'https://cravatar.cn/avatar',
    'https://www.gravatar.net/avatar',
    'https://sdn.geekzu.org/avatar',
  ];

  // 优先使用第一个镜像源
  return `${gravatarMirrors[0]}/${hash}?s=${size}`;
}

const menus = computed(() => [
  {
    handler: () => {
      router.push({ name: 'Profile' });
    },
    icon: 'lucide:user',
    text: $t('page.auth.profile'),
  },
]);

// 使用实际的用户头像（Gravatar）
const avatar = computed(() => {
  const email = userStore.userInfo?.email || '';
  return getGravatarUrl(email);
});

// 显示用户名（后端返回 username 字段）
const username = computed(() => {
  return userStore.userInfo?.username || '用户';
});

// 显示用户邮箱（后端返回 email 字段）
const userEmail = computed(() => {
  return userStore.userInfo?.email || '';
});

// 显示用户所属角色（优先使用 role_display 中文名称，其次 groups[0]）
const userRole = computed(() => {
  // 优先使用 role_display（角色的中文显示名称）
  const roleDisplay =
    userStore.userInfo?.roleDisplay || userStore.userInfo?.role_display;
  if (roleDisplay) {
    return roleDisplay;
  }

  // 降级到 groups[0]（可能是英文标识或缩略名）
  const groups = userStore.userInfo?.groups;
  if (groups && groups.length > 0) {
    return groups[0];
  }

  return '未知用户';
});

async function handleLogout() {
  await authStore.logout(false);
}

watch(
  () => ({
    enable: preferences.app.watermark,
    content: preferences.app.watermarkContent,
  }),
  async ({ enable, content }) => {
    if (enable) {
      await updateWatermark({
        content:
          content ||
          `${userStore.userInfo?.username} - ${userStore.userInfo?.realName}`,
      });
    } else {
      destroyWatermark();
    }
  },
  {
    immediate: true,
  },
);
</script>

<template>
  <BasicLayout @clear-preferences-and-logout="handleLogout">
    <template #user-dropdown>
      <UserDropdown
        :avatar="avatar"
        :menus
        :text="username"
        :description="userEmail"
        :tag-text="userRole"
        @logout="handleLogout"
      />
    </template>
    <template #extra>
      <AuthenticationLoginExpiredModal
        v-model:open="accessStore.loginExpired"
        :avatar="avatar"
      >
        <LoginForm />
      </AuthenticationLoginExpiredModal>
    </template>
    <template #lock-screen>
      <LockScreen :avatar="avatar" @to-login="handleLogout" />
    </template>
  </BasicLayout>
</template>
