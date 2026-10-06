<script setup lang="ts">
import type { VbenFormSchema } from '#/adapter/form';
import type { UserApi } from '#/api/core/user';

import { computed, onMounted, ref } from 'vue';

import { ProfileBaseSetting, z } from '@vben/common-ui';
import { useUserStore } from '@vben/stores';

import { message } from 'ant-design-vue';
import CryptoJS from 'crypto-js';
import dayjs from 'dayjs';

import { getUserInfoApi, updateProfileApi } from '#/api/core/user';

const userStore = useUserStore();
const profileBaseSettingRef = ref();

const formSchema = computed((): VbenFormSchema[] => {
  return [
    {
      fieldName: 'last_name',
      component: 'Input',
      label: '姓氏',
      componentProps: {
        placeholder: '请输入姓氏',
        maxlength: 30,
      },
      rules: z
        .string()
        .min(1, { message: '请输入姓氏' })
        .max(30, { message: '姓氏长度应在 1-30 个字符之间' }),
    },
    {
      fieldName: 'first_name',
      component: 'Input',
      label: '名字',
      componentProps: {
        placeholder: '请输入名字',
        maxlength: 30,
      },
      rules: z
        .string()
        .min(1, { message: '请输入名字' })
        .max(30, { message: '名字长度应在 1-30 个字符之间' }),
    },
    {
      fieldName: 'email',
      component: 'Input',
      label: '邮箱地址',
      componentProps: {
        type: 'email',
        placeholder: '请输入邮箱地址',
        maxlength: 254,
      },
      rules: z
        .string()
        .min(1, { message: '请输入邮箱地址' })
        .email({ message: '请输入有效的邮箱格式' })
        .max(254, { message: '邮箱地址不能超过 254 个字符' }),
    },
    {
      fieldName: 'mobile',
      component: 'Input',
      label: '手机号',
      componentProps: {
        maxlength: 11,
        placeholder: '请输入 11 位手机号',
      },
      rules: z
        .string()
        .min(1, { message: '请输入手机号' })
        .regex(/^1[3-9]\d{9}$/, { message: '请输入有效的中国大陆手机号码' }),
    },
    {
      fieldName: 'gender',
      component: 'Select',
      label: '性别',
      componentProps: {
        options: [
          { label: '男', value: 'M' },
          { label: '女', value: 'F' },
        ],
        placeholder: '请选择性别',
      },
      rules: z
        .string()
        .min(1, { message: '请选择性别' })
        .refine((val) => ['F', 'M'].includes(val), {
          message: '性别只能选择男 (M) 或女 (F)',
        }),
    },
    {
      fieldName: 'birthday',
      component: 'DatePicker',
      label: '出生日期',
      componentProps: {
        format: 'YYYY-MM-DD',
        showTime: false,
        placeholder: '请选择出生日期',
        disabledDate: (current: any) => {
          // 不允许选择未来日期
          return current && current > dayjs().endOf('day');
        },
      },
      rules: z
        .any()
        .refine((val) => val !== null && val !== undefined, {
          message: '请选择出生日期',
        })
        .refine(
          (val) => {
            if (!val || !dayjs.isDayjs(val)) return true;
            const birthDate = dayjs(val);
            const minDate = dayjs('1900-01-01');
            return birthDate >= minDate;
          },
          {
            message: '出生日期不能早于 1900 年',
          },
        )
        .refine(
          (val) => {
            if (!val || !dayjs.isDayjs(val)) return true;
            const birthDate = dayjs(val);
            return birthDate <= dayjs().endOf('day');
          },
          {
            message: '出生日期不能是未来日期',
          },
        ),
    },
  ];
});

const loading = ref(false);

// 加载用户信息
async function loadUserInfo() {
  try {
    const res = await getUserInfoApi();

    // 检查响应格式 - 后端返回的应该是 { success: true, data: {...} }
    if (res && typeof res === 'object' && 'success' in res) {
      // 如果 res 包含 success 字段，说明是完整的 API 响应
      if (res.success && res.data) {
        const userData = res.data;
        handleUserData(userData);
      } else {
        message.error(res.message || '获取用户信息失败');
      }
    } else {
      // 如果 res 本身就是用户数据（没有 success 字段），直接使用
      handleUserData(res as UserApi.UserProfile);
    }
  } catch (error) {
    console.error('加载用户信息失败:', error);
    message.error('加载用户信息失败');
  }
}

// 处理用户数据的通用函数
function handleUserData(userData: UserApi.UserProfile) {
  // 生成 Gravatar 头像 URL
  let avatarUrl = '';
  if (userData.email) {
    const hash = CryptoJS.MD5(userData.email.trim().toLowerCase()).toString();
    avatarUrl = `https://cravatar.cn/avatar/${hash}?s=100`;
  }

  // 更新 store 中的用户信息
  userStore.setUserInfo({
    ...userData,
    userId: userData.id,
    username: userData.username,
    email: userData.email,
    roleDisplay: userData.role_display,
    gender: userData.gender,
    mobile: userData.mobile,
    firstName: userData.first_name,
    lastName: userData.last_name,
    hireDate: userData.hire_date,
    birthday: userData.birthday,
    groups: userData.groups,
    roles: userData.groups,
    avatar: avatarUrl,
  });

  // 填充表单值 - DatePicker 需要 dayjs 对象
  const formValues = {
    last_name: userData.last_name || '',
    first_name: userData.first_name || '',
    email: userData.email || '',
    mobile: userData.mobile || '',
    gender: userData.gender || '',
    birthday: userData.birthday ? dayjs(userData.birthday) : null,
  };

  const formApi = profileBaseSettingRef.value?.getFormApi();

  if (formApi) {
    formApi.setValues(formValues);
  }
}

// 保存用户信息
async function handleSubmit(values: any) {
  loading.value = true;
  try {
    // 将 dayjs 对象转换为字符串格式提交
    const birthdayValue = values.birthday
      ? dayjs(values.birthday).format('YYYY-MM-DD')
      : '';

    const res = await updateProfileApi({
      last_name: values.last_name,
      first_name: values.first_name,
      email: values.email,
      gender: values.gender,
      mobile: values.mobile,
      birthday: birthdayValue,
    });

    if (res.success) {
      message.success('保存成功');
      await loadUserInfo();
    } else {
      message.error(res.message || '保存失败');
      if (res.errors) {
        Object.entries(res.errors).forEach(([field, errors]) => {
          if (Array.isArray(errors) && errors.length > 0) {
            message.error(`${field}: ${errors.join(', ')}`);
          }
        });
      }
    }
  } catch (error) {
    console.error('保存失败:', error);
    message.error('保存失败，请重试');
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  loadUserInfo();
});
</script>
<template>
  <ProfileBaseSetting
    ref="profileBaseSettingRef"
    :form-schema="formSchema"
    :loading="loading"
    @submit="handleSubmit"
  />
</template>
