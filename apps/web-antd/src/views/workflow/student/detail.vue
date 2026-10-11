<script setup lang="ts">
import type { Student } from '#/api/workflow/student';

import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import {
  Button as AButton,
  Descriptions as ADescriptions,
  DescriptionsItem as ADescriptionsItem,
  Spin as ASpin,
  message,
} from 'ant-design-vue';

import { getStudentDetail } from '#/api/workflow/student';

const router = useRouter();
const route = useRoute();

const student = ref<null | Student>(null);
const loading = ref(false);
const studentId = ref<number>(Number(route.params.id));

// 格式化日期（YYYY-MM-DD）
function formatDate(dateStr?: string) {
  if (!dateStr) return '-';
  try {
    // 处理纯日期字符串，避免时区问题
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return dateStr;
    }
    const date = new Date(dateStr);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  } catch {
    return dateStr;
  }
}

// 格式化再选科目（将代码转换为中文）
function formatOptionalSubjects(subjects?: string) {
  if (!subjects || subjects.trim() === '') return null;

  const subjectMap: Record<string, string> = {
    CH: '化学',
    BI: '生物',
    PO: '政治',
    GE: '地理',
  };

  return subjects
    .split(/,\s*/)
    .filter((code) => code.trim())
    .map((code) => {
      const trimmedCode = code.trim();
      return subjectMap[trimmedCode] || trimmedCode;
    })
    .join(', ');
}

// 格式化考试类型
function formatExamType(examType?: string) {
  if (!examType) return '-';
  return examType === 'GK' ? '普通高考' : '高职分类考试';
}

// 加载考生详情
async function loadStudentDetail() {
  loading.value = true;
  try {
    const response = await getStudentDetail(studentId.value);

    // 处理后端返回的数据结构
    if (response && response.data) {
      const data = response.data;

      // 调试：打印后端返回的咨询师相关字段
      console.warn('[DEBUG] 咨询师相关字段:', {
        consultant_id: data.consultant_id,
        consultant_name: data.consultant_name,
        consultant_display: data.consultant_display,
      });

      // 字段映射：将后端返回的字段转换为前端期望的格式
      student.value = {
        id: data.id,
        name: data.name || '-',
        gender: data.gender,
        mobile: data.mobile,
        wechat: data.wechat,
        origin_area: data.origin_area,
        admission_year: data.admission_year,
        exam_type: data.exam_type,
        candidate_type: data.candidate_type_display || data.candidate_type, // 优先使用中文显示
        optional_subjects: data.optional_subjects,
        score: data.score ? Number(data.score) : undefined,
        rank: data.rank,
        health_restrictions: data.health_restrictions,
        consultant: data.consultant_id,
        order_date: data.order_date,
        created_at: data.created_at,
        updated_at: data.updated_at,
        // @ts-ignore - 保存后端返回的咨询师显示字段
        consultant_display: data.consultant_display,
      } as Student;
    } else {
      student.value = null;
    }
  } catch (error) {
    console.error('加载考生详情失败:', error);
    message.error('加载失败');
    student.value = null;
  } finally {
    loading.value = false;
  }
}

// 返回列表
function handleBack() {
  router.back();
}

// 编辑考生
function handleEdit() {
  router.push(`/workflow/students/${studentId.value}/edit`);
}

// 查看档案
function handleViewProfile() {
  router.push(`/workflow/students/${studentId.value}/profile`);
}

// 导航到订单管理
function navigateToOrder() {
  router.push(`/workflow/students/${studentId.value}/orders`);
}

// 导航到服务进度
function navigateToProgress() {
  router.push(`/workflow/students/${studentId.value}/progress`);
}

// 导航到志愿方案
function navigateToPlan() {
  router.push(`/workflow/students/${studentId.value}/plans`);
}

onMounted(() => {
  loadStudentDetail();
});
</script>

<template>
  <div class="p-6">
    <!-- 页面标题和操作按钮 -->
    <div class="mb-6 flex items-center justify-between">
      <h1 class="text-2xl font-bold">考生详情</h1>
      <div class="flex gap-2">
        <AButton type="primary" @click="handleEdit">
          <i class="lucide-edit"></i>
          编辑
        </AButton>
        <AButton @click="handleViewProfile">
          <i class="lucide-file-text"></i>
          查看档案
        </AButton>
      </div>
    </div>

    <!-- 加载状态 -->
    <div v-if="loading" class="flex justify-center py-12">
      <ASpin size="large" />
    </div>

    <!-- 详情内容 -->
    <div v-else-if="student" class="space-y-6">
      <!-- 基本信息 -->
      <div class="rounded-lg bg-white p-6 shadow">
        <h2 class="mb-4 flex items-center text-lg font-semibold">
          <i class="lucide-user mr-2"></i>
          基本信息
        </h2>
        <ADescriptions
          bordered
          :column="{ xxl: 3, xl: 2, lg: 2, md: 2, sm: 1, xs: 1 }"
        >
          <ADescriptionsItem label="考生 ID">
            {{ student.id }}
          </ADescriptionsItem>
          <ADescriptionsItem label="姓名">
            {{ student.name }}
          </ADescriptionsItem>
          <ADescriptionsItem label="性别">
            {{ student.gender === 'M' ? '男' : '女' }}
          </ADescriptionsItem>
          <ADescriptionsItem label="考试类型">
            {{ formatExamType(student.exam_type) }}
          </ADescriptionsItem>
          <ADescriptionsItem label="招生年份">
            {{ student.admission_year || '-' }}
          </ADescriptionsItem>
          <ADescriptionsItem label="考生类别">
            {{ student.candidate_type || '-' }}
          </ADescriptionsItem>
          <ADescriptionsItem label="再选科目">
            {{ formatOptionalSubjects(student.optional_subjects) || '-' }}
          </ADescriptionsItem>
          <ADescriptionsItem label="分数">
            {{ student.score ?? '-' }}
          </ADescriptionsItem>
          <ADescriptionsItem label="位次">
            {{ student.rank ?? '-' }}
          </ADescriptionsItem>
          <ADescriptionsItem label="生源地">
            {{ student.origin_area || '-' }}
          </ADescriptionsItem>
          <ADescriptionsItem label="体检情况">
            {{ student.health_restrictions || '-' }}
          </ADescriptionsItem>
          <ADescriptionsItem label="手机号">
            {{ student.mobile || '-' }}
          </ADescriptionsItem>
          <ADescriptionsItem label="微信">
            {{ student.wechat || '-' }}
          </ADescriptionsItem>
          <ADescriptionsItem label="咨询师">
            {{ (student as any).consultant_display || '-' }}
          </ADescriptionsItem>
          <ADescriptionsItem label="接单时间">
            {{ formatDate(student.order_date) }}
          </ADescriptionsItem>
        </ADescriptions>
      </div>

      <!-- 快捷操作 -->
      <div class="rounded-lg bg-white p-6 shadow">
        <h2 class="mb-4 flex items-center text-lg font-semibold">
          <i class="lucide-zap mr-2"></i>
          快捷操作
        </h2>
        <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          <a
            href="#"
            class="block rounded-lg border p-4 transition-colors hover:bg-gray-50"
            @click.prevent="navigateToOrder"
          >
            <div class="flex items-center">
              <i class="lucide-shopping-cart mr-3 text-purple-600"></i>
              <div>
                <h3 class="font-medium">订单管理</h3>
                <p class="text-sm text-gray-500">查看该考生的订单</p>
              </div>
            </div>
          </a>
          <a
            href="#"
            class="block rounded-lg border p-4 transition-colors hover:bg-gray-50"
            @click.prevent="navigateToProgress"
          >
            <div class="flex items-center">
              <i class="lucide-trending-up mr-3 text-orange-600"></i>
              <div>
                <h3 class="font-medium">服务进度</h3>
                <p class="text-sm text-gray-500">跟踪服务进度</p>
              </div>
            </div>
          </a>
          <a
            href="#"
            class="block rounded-lg border p-4 transition-colors hover:bg-gray-50"
            @click.prevent="navigateToPlan"
          >
            <div class="flex items-center">
              <i class="lucide-file-check mr-3 text-indigo-600"></i>
              <div>
                <h3 class="font-medium">志愿方案</h3>
                <p class="text-sm text-gray-500">管理志愿方案</p>
              </div>
            </div>
          </a>
        </div>
      </div>
    </div>

    <!-- 错误提示 -->
    <div v-else class="rounded-lg bg-white p-12 text-center shadow">
      <i class="lucide-alert-circle mx-auto mb-4 text-4xl text-red-500"></i>
      <p class="text-lg text-gray-600">加载失败或考生不存在</p>
      <AButton type="primary" class="mt-4" @click="handleBack">
        返回列表
      </AButton>
    </div>
  </div>
</template>
