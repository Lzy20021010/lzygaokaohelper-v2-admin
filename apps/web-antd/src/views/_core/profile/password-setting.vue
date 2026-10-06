<script setup lang="ts">
import type { VbenFormSchema } from '#/adapter/form';

import { computed } from 'vue';

import { ProfilePasswordSetting, z } from '@vben/common-ui';

import { message } from 'ant-design-vue';

import { changePasswordApi } from '#/api/core/user';
import { useAuthStore } from '#/store/auth';

const authStore = useAuthStore();

const formSchema = computed((): VbenFormSchema[] => {
  return [
    {
      fieldName: 'old_password',
      label: '旧密码',
      component: 'VbenInputPassword',
      componentProps: {
        placeholder: '请输入旧密码',
      },
      rules: z
        .string()
        .min(1, { message: '请输入旧密码' })
        .max(128, { message: '密码长度不能超过 128 个字符' }),
    },
    {
      fieldName: 'new_password',
      label: '新密码',
      component: 'VbenInputPassword',
      componentProps: {
        passwordStrength: true,
        placeholder: '请输入新密码',
      },
      rules: z
        .string()
        .min(8, { message: '密码长度至少为 8 位' })
        .max(128, { message: '密码长度不能超过 128 个字符' })
        .regex(/[a-z]/i, { message: '密码必须包含字母' })
        .regex(/\d/, { message: '密码必须包含数字' }),
    },
    {
      fieldName: 'confirm_password',
      label: '确认密码',
      component: 'VbenInputPassword',
      componentProps: {
        passwordStrength: true,
        placeholder: '请再次输入新密码',
      },
      dependencies: {
        rules(values) {
          const { new_password } = values;
          return z
            .string({ required_error: '请再次输入新密码' })
            .min(1, { message: '请再次输入新密码' })
            .refine((value) => value === new_password, {
              message: '两次输入的密码不一致',
            });
        },
        triggerFields: ['new_password'],
      },
    },
  ];
});

async function handleSubmit(values: any) {
  try {
    const res = await changePasswordApi({
      old_password: values.old_password,
      new_password: values.new_password,
      confirm_password: values.confirm_password,
    });

    if (res.success) {
      message.success('密码修改成功，请重新登录');
      // 清除本地存储并退出登录
      await authStore.logout();
    } else {
      message.error(res.message || '密码修改失败');
      if (res.errors) {
        Object.entries(res.errors).forEach(([field, errors]) => {
          if (Array.isArray(errors) && errors.length > 0) {
            message.error(`${field}: ${errors.join(', ')}`);
          }
        });
      }
    }
  } catch (error: any) {
    console.error('密码修改失败:', error);
    message.error(error?.message || '密码修改失败，请重试');
  }
}
</script>
<template>
  <ProfilePasswordSetting
    class="w-1/3"
    :form-schema="formSchema"
    @submit="handleSubmit"
  />
</template>
