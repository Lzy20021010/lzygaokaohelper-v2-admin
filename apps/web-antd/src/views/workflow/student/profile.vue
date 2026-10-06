<script setup lang="ts">
import type { StudentProfile } from '#/api/workflow/student';

import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import {
  Button as AButton,
  Descriptions as ADescriptions,
  DescriptionsItem as ADescriptionsItem,
  Spin as ASpin,
  Tag as ATag,
  message,
} from 'ant-design-vue';

import { useVbenForm } from '#/adapter/form';
import {
  CAREER_GOAL_OPTIONS,
  getEnumLabel,
  getStudentProfile,
  RISK_TOLERANCE_OPTIONS,
  saveStudentProfile,
  SCHOOL_TYPE_OPTIONS,
} from '#/api/workflow/student';

const route = useRoute();
const router = useRouter();

const studentId = ref<number>(Number(route.params.id));
const profile = ref<null | StudentProfile>(null);
const loading = ref(false);
const saving = ref(false);
const hasExistingProfile = ref(false); // 标记是否已存在档案

// 使用 Vben Form 创建档案表单
const [BaseForm, formApi] = useVbenForm({
  // 提交函数
  handleSubmit: onSubmit,
  // 布局方式
  layout: 'horizontal',
  // 所有表单项共用配置
  commonConfig: {
    componentProps: {
      class: 'w-full',
    },
  },
  // 表单项配置
  schema: [
    {
      component: 'Textarea',
      // 表单项样式类，占满整行
      formItemClass: 'col-span-full',
      componentProps: {
        placeholder:
          '请输入考生的原始咨询需求（如：我是2025年考生，想报计算机专业，希望在杭州就业，学费低一些）',
        maxlength: 2000,
        showCount: true,
        // 自动调整高度，最小10行，最大20行
        autoSize: { minRows: 10, maxRows: 20 },
        // 允许清除
        allowClear: true,
        // 粘贴时去除富文本格式
        onPaste: (e: ClipboardEvent) => {
          e.preventDefault();
          const text = e.clipboardData?.getData('text/plain') || '';
          // 使用 execCommand 插入文本，这样可以正确触发表单更新
          document.execCommand('insertText', false, text);
        },
      },
      fieldName: 'raw_demand',
      label: '原始需求',
      rules: 'required',
      help: '这是考生提出的原始需求文本，将用于后续的AI智能分析',
    },
    {
      component: 'Textarea',
      // 表单项样式类，占满整行
      formItemClass: 'col-span-full',
      componentProps: {
        placeholder:
          '请输入咨询备注（如：考生特别关注就业前景、家庭经济情况、需要后续跟进等）',
        maxlength: 1000,
        showCount: true,
        // 自动调整高度，最小4行，最大8行
        autoSize: { minRows: 4, maxRows: 8 },
        // 允许清除
        allowClear: true,
        // 粘贴时去除富文本格式
        onPaste: (e: ClipboardEvent) => {
          e.preventDefault();
          const text = e.clipboardData?.getData('text/plain') || '';
          // 使用 execCommand 插入文本，这样可以正确触发表单更新
          document.execCommand('insertText', false, text);
        },
      },
      fieldName: 'notes',
      label: '咨询备注',
      help: '咨询师记录的额外备注信息，用于补充说明考生的特殊情况或注意事项（选填）',
    },
  ],
  // 表单项排列方式：单列布局
  wrapperClass: 'grid-cols-1',
});

// 提交表单
async function onSubmit(values: Record<string, any>) {
  saving.value = true;
  try {
    // 根据档案是否存在选择创建或更新
    await saveStudentProfile(
      studentId.value,
      values as StudentProfile,
      hasExistingProfile.value,
    );
    message.success('保存成功');

    // 如果是新建档案，提示用户可以进行AI分析
    if (!hasExistingProfile.value) {
      message.info('档案创建成功！您可以在"智能分析"模块进行需求量化分析');
    }

    // 重新加载档案数据
    await loadProfile();
  } catch (error: any) {
    console.error('保存失败:', error);
    message.error(error?.message || '保存失败');
  } finally {
    saving.value = false;
  }
}

// 初始化空档案数据
function initEmptyProfile() {
  const emptyProfile: StudentProfile = {
    raw_demand: '',
    notes: '',
    preferences: {},
    geo_recommendations: {},
  };

  profile.value = emptyProfile;
  formApi.setValues(emptyProfile);
  hasExistingProfile.value = false;
}

// 加载档案
async function loadProfile() {
  loading.value = true;
  try {
    const data = await getStudentProfile(studentId.value);

    // 如果返回null，说明档案不存在
    if (data === null) {
      console.warn('考生档案不存在，初始化空数据以便创建新档案');
      initEmptyProfile();
      return;
    }

    // 确保 preferences 和 geo_recommendations 存在
    if (!data.preferences) {
      data.preferences = {};
    }
    if (!data.geo_recommendations) {
      data.geo_recommendations = {};
    }

    profile.value = data;
    formApi.setValues(data);
    hasExistingProfile.value = true;
  } catch (error: any) {
    // 仅在真正出错时才显示错误提示（如网络错误、服务器错误等）
    console.error('加载档案错误:', error);
    message.error(error?.message || '加载失败');
    profile.value = null;
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  loadProfile();
});

// 返回考生详情页面
function handleBackToDetail() {
  router.push(`/workflow/students/${studentId.value}/detail`);
}
</script>

<template>
  <div class="p-6">
    <!-- 页面标题和返回按钮 -->
    <div class="mb-6 flex items-center justify-between">
      <h1 class="text-2xl font-bold">考生档案管理</h1>
      <div class="flex gap-2">
        <AButton @click="handleBackToDetail">
          <i class="lucide-arrow-left"></i>
          考生详情
        </AButton>
      </div>
    </div>

    <!-- 加载状态 -->
    <div v-if="loading" class="flex justify-center py-12">
      <ASpin size="large" />
    </div>

    <!-- 档案内容 -->
    <div v-else-if="profile" class="space-y-6">
      <!-- 原始需求（可编辑） -->
      <div class="rounded-lg bg-white p-6 shadow">
        <h2 class="mb-4 flex items-center text-lg font-semibold">
          <i class="lucide-user-search mr-2"></i>
          原始需求
        </h2>
        <BaseForm />

        <!-- 提示信息 -->
        <div class="mt-4 rounded-lg bg-blue-50 p-4">
          <div class="flex items-start">
            <i class="lucide-info mr-2 mt-0.5 text-blue-500"></i>
            <div class="text-sm text-gray-700">
              <p class="font-medium"><strong>使用说明：</strong></p>
              <ul class="mt-2 list-inside list-disc space-y-1">
                <li>这里记录的是考生提出的原始需求文本</li>
                <li>
                  保存后，您可以在<strong>"智能分析"</strong>模块进行需求量化分析
                </li>
                <li>AI会自动分析出专业偏好、地区偏好等结构化数据</li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      <!-- AI分析结果（只读展示） -->
      <div
        v-if="
          hasExistingProfile &&
          profile.preferences &&
          Object.keys(profile.preferences).length > 0
        "
        class="rounded-lg bg-white p-6 shadow"
      >
        <h2 class="mb-4 flex items-center text-lg font-semibold">
          <i class="lucide-sparkles mr-2"></i>
          AI分析结果
        </h2>

        <ADescriptions :column="1" bordered size="middle">
          <!-- 专业偏好 -->
          <ADescriptionsItem
            v-if="
              profile.preferences.major_preference &&
              profile.preferences.major_preference.length > 0
            "
            label="专业偏好"
          >
            <div class="flex flex-wrap gap-2">
              <ATag
                v-for="(major, index) in profile.preferences.major_preference"
                :key="index"
                color="blue"
              >
                {{
                  typeof major === 'object'
                    ? (major as any).name || JSON.stringify(major)
                    : major
                }}
              </ATag>
            </div>
          </ADescriptionsItem>

          <!-- 地区偏好 -->
          <ADescriptionsItem
            v-if="
              profile.preferences.region_preference &&
              profile.preferences.region_preference.length > 0
            "
            label="地区偏好"
          >
            <div class="flex flex-wrap gap-2">
              <ATag
                v-for="(region, index) in profile.preferences.region_preference"
                :key="index"
                color="green"
              >
                {{
                  typeof region === 'object'
                    ? (region as any).prv ||
                      (region as any).name ||
                      JSON.stringify(region)
                    : region
                }}
              </ATag>
            </div>
          </ADescriptionsItem>

          <!-- 学校类型 -->
          <ADescriptionsItem
            v-if="profile.preferences.sch_type"
            label="学校类型"
          >
            <ATag color="purple">
              {{
                getEnumLabel(SCHOOL_TYPE_OPTIONS, profile.preferences.sch_type)
              }}
            </ATag>
          </ADescriptionsItem>

          <!-- 职业目标 -->
          <ADescriptionsItem
            v-if="profile.preferences.career_goal"
            label="职业目标"
          >
            <ATag color="orange">
              {{
                getEnumLabel(
                  CAREER_GOAL_OPTIONS,
                  profile.preferences.career_goal,
                )
              }}
            </ATag>
          </ADescriptionsItem>

          <!-- 风险承受能力 -->
          <ADescriptionsItem
            v-if="profile.preferences.risk_tol"
            label="风险承受能力"
          >
            <ATag color="red">
              {{
                getEnumLabel(
                  RISK_TOLERANCE_OPTIONS,
                  profile.preferences.risk_tol,
                )
              }}
            </ATag>
          </ADescriptionsItem>

          <!-- 元数据信息 -->
          <ADescriptionsItem
            v-if="profile.preferences.metadata"
            label="分析元数据"
          >
            <div class="space-y-1 text-xs text-gray-500">
              <p>
                <strong>分析策略：</strong>
                {{ (profile.preferences.metadata as any).src }}
              </p>
              <p v-if="(profile.preferences.metadata as any).time">
                <strong>分析时间：</strong>
                {{
                  new Date(
                    (profile.preferences.metadata as any).time,
                  ).toLocaleString('zh-CN')
                }}
              </p>
              <p v-if="(profile.preferences.metadata as any).model">
                <strong>使用模型：</strong>
                {{ (profile.preferences.metadata as any).model }}
              </p>
            </div>
          </ADescriptionsItem>
        </ADescriptions>
      </div>

      <!-- 地理推荐（只读展示） -->
      <div
        v-if="
          hasExistingProfile &&
          profile.geo_recommendations &&
          profile.geo_recommendations.cities &&
          profile.geo_recommendations.cities.length > 0
        "
        class="rounded-lg bg-white p-6 shadow"
      >
        <h2 class="mb-4 flex items-center text-lg font-semibold">
          <i class="lucide-map mr-2"></i>
          AI地理推荐
        </h2>

        <ADescriptions :column="1" bordered size="middle">
          <!-- 推荐城市 -->
          <ADescriptionsItem label="推荐城市">
            <div class="flex flex-wrap gap-2">
              <ATag
                v-for="(city, index) in profile.geo_recommendations.cities"
                :key="index"
                color="cyan"
              >
                {{ city }}
              </ATag>
            </div>
          </ADescriptionsItem>

          <!-- 推荐理由 -->
          <ADescriptionsItem
            v-if="profile.geo_recommendations.reason"
            label="推荐理由"
          >
            <p class="text-sm text-gray-600">
              {{ profile.geo_recommendations.reason }}
            </p>
          </ADescriptionsItem>
        </ADescriptions>
      </div>

      <!-- 未进行分析的提示 -->
      <div
        v-if="
          hasExistingProfile &&
          (!profile.preferences ||
            Object.keys(profile.preferences).length === 0)
        "
        class="rounded-lg border-2 border-dashed border-gray-300 bg-gray-50 p-8 text-center"
      >
        <i class="lucide-brain-circuit mx-auto mb-3 text-4xl text-gray-400"></i>
        <p class="mb-2 text-gray-600">尚未进行AI智能分析</p>
        <p class="text-sm text-gray-500">
          保存原始需求后，请前往<strong>"智能分析"</strong>模块进行需求量化分析
        </p>
      </div>
    </div>

    <!-- 错误提示 -->
    <div v-else class="rounded-lg bg-white p-12 text-center shadow">
      <i class="lucide-alert-circle mx-auto mb-4 text-4xl text-red-500"></i>
      <p class="text-lg text-gray-600">加载失败</p>
    </div>
  </div>
</template>
