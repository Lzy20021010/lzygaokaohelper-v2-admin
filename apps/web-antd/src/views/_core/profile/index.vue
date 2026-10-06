<script setup lang="ts">
import { computed, ref } from 'vue';

import { Profile } from '@vben/common-ui';
import { useUserStore } from '@vben/stores';

import CryptoJS from 'crypto-js';

import ProfileBase from './base-setting.vue';
import ProfilePasswordSetting from './password-setting.vue';

const userStore = useUserStore();

const tabsValue = ref<string>('basic');

const tabs = ref([
  {
    label: '基本设置',
    value: 'basic',
  },
  {
    label: '修改密码',
    value: 'password',
  },
]);

// 生成 Gravatar 头像 URL
function getGravatarUrl(email: string | undefined, size = 100): string {
  if (!email) {
    return '';
  }
  const hash = CryptoJS.MD5(email.trim().toLowerCase()).toString();
  return `https://cravatar.cn/avatar/${hash}?s=${size}`;
}

// 使用实际的用户头像 (Gravatar) - 直接在使用时计算
const avatarUrl = computed(() => {
  const email = userStore.userInfo?.email || '';
  return getGravatarUrl(email);
});
</script>
<template>
  <Profile
    v-model:model-value="tabsValue"
    title="个人中心"
    :user-info="{ ...userStore.userInfo, avatar: avatarUrl } as any"
    :tabs="tabs"
  >
    <template #content>
      <ProfileBase v-if="tabsValue === 'basic'" />
      <ProfilePasswordSetting v-if="tabsValue === 'password'" />
    </template>
  </Profile>
</template>
