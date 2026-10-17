<script setup lang="ts">
/**
 * FE-4 · 服务进度跟踪页（考生中心化，QA-1 方案 B）
 * 路由：/workflow/students/:studentId/progress（由 FE-A1 建立，本页不改路由）
 * 数据：api/workflow/progress.ts（FE-A0 已就绪：getStudentProgress / saveStudentProgress(POST 首建) / updateStudentProgress(PUT)）
 *
 * 边界（提示词 v1.1）：
 * - GET 404 =「进度记录不存在」为**设计内正常态**（尚未创建）→ 切创建入口，不弹红字
 *   （request.ts 静默白名单已授权追加 progress 404）；
 * - 更新一律 **PUT**（POST 会 400「进度记录已存在，请使用PUT方法更新」）；
 * - 403 由全局拦截器弹出后端「权限不足」文案，页面落入友好态不崩。
 */
import type { ProgressStatus, StudentProgress } from '#/api/workflow/progress';

import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';

import {
  Button as AButton,
  Empty as AEmpty,
  Modal as AModal,
  Select as ASelect,
  Spin as ASpin,
  Step as AStep,
  Steps as ASteps,
  Textarea as ATextarea,
  Timeline as ATimeline,
  TimelineItem as ATimelineItem,
  message,
} from 'ant-design-vue';

import {
  getStudentProgress,
  saveStudentProgress,
  updateStudentProgress,
} from '#/api/workflow/progress';
import { getStudentDetail } from '#/api/workflow/student';

const route = useRoute();
const router = useRouter();

// 考生上下文来自路由参数（页内不做考生选择器）
const studentId = route.params.studentId as string;

// ===== 状态枚举（与后端 ServiceProgress.status choices 一致）=====
const STATUS_SEQUENCE: ProgressStatus[] = [
  'IN',
  'PA',
  'AN',
  'DR',
  'FI',
  'CO',
  'AR',
];
const STATUS_LABELS: Record<ProgressStatus, string> = {
  AN: '分析中',
  AR: '已归档',
  CO: '已完成',
  DR: '方案初稿',
  FI: '方案终稿',
  IN: '待咨询',
  PA: '已付费',
};
const STATUS_OPTIONS = STATUS_SEQUENCE.map((value) => ({
  label: STATUS_LABELS[value],
  value,
}));

// ===== 状态 =====
const progress = ref<null | StudentProgress>(null);
const studentName = ref('');
const loading = ref(false);
const notCreated = ref(false); // 404 设计内「尚未创建」态
const noPermission = ref(false); // 403 友好态

// ASteps 高亮下标（未知值兜底 0）
const stepIndex = computed(() => {
  const idx = progress.value
    ? STATUS_SEQUENCE.indexOf(progress.value.status)
    : -1;
  return Math.max(idx, 0);
});

// 时间轴节点着色：已完成绿 / 已归档灰 / 其余蓝
const TIMELINE_DOT_COLORS: Record<string, string> = {
  AR: 'gray',
  CO: 'green',
};

// 时间轴条目：history 倒序（最新在上）
const timelineItems = computed(() => {
  const history = progress.value?.history ?? [];
  return history
    .toSorted((a, b) => (a.timestamp < b.timestamp ? 1 : -1))
    .map((h) => ({
      color: TIMELINE_DOT_COLORS[h.to_status ?? ''] ?? 'blue',
      label:
        h.status_display ||
        (h.to_status ? STATUS_LABELS[h.to_status as ProgressStatus] : '') ||
        h.action,
      range:
        h.from_status && h.to_status
          ? `${STATUS_LABELS[h.from_status as ProgressStatus] ?? h.from_status} → ${STATUS_LABELS[h.to_status as ProgressStatus] ?? h.to_status}`
          : '',
      time: (h.timestamp || '').replace('T', ' ').slice(0, 16),
    }));
});

function formatTime(value: null | string | undefined) {
  if (!value) return '-';
  return value.replace('T', ' ').slice(0, 16);
}

// ===== 数据加载 =====
async function loadStudentName() {
  try {
    const response: any = await getStudentDetail(Number(studentId));
    const data = response?.data ?? response;
    studentName.value = data?.name || '';
  } catch {
    studentName.value = '';
  }
}

async function loadProgress() {
  loading.value = true;
  notCreated.value = false;
  noPermission.value = false;
  try {
    const data = await getStudentProgress(Number(studentId));
    if (data && data.status) {
      progress.value = data;
    } else {
      progress.value = null;
      notCreated.value = true;
    }
  } catch (error: any) {
    progress.value = null;
    const status = error?.response?.status;
    if (status === 404) {
      // 设计内「尚未创建」态（request.ts 已静默，不弹红字）
      notCreated.value = true;
    } else if (status === 403) {
      // 后端文案由全局拦截器弹出，此处落友好态
      noPermission.value = true;
    } else {
      noPermission.value = true;
    }
  } finally {
    loading.value = false;
  }
}

// ===== 跳转 =====
function handleBackToStudent() {
  router.push(`/workflow/students/${studentId}/detail`);
}

// ===== 创建 / 更新弹窗 =====
const modalVisible = ref(false);
const modalMode = ref<'create' | 'update'>('update');
const submitting = ref(false);
const form = reactive({
  status: 'IN' as ProgressStatus,
  next_step: '',
});

function openCreateModal() {
  modalMode.value = 'create';
  form.status = 'IN'; // 后端默认待咨询
  form.next_step = '';
  modalVisible.value = true;
}

function openUpdateModal() {
  modalMode.value = 'update';
  form.status = progress.value?.status ?? 'IN';
  form.next_step = progress.value?.next_step || '';
  modalVisible.value = true;
}

async function doSubmit() {
  submitting.value = true;
  try {
    const payload: Partial<StudentProgress> = {
      status: form.status,
      next_step: form.next_step || undefined,
    };
    if (modalMode.value === 'create') {
      // POST 仅首次创建
      await saveStudentProgress(Number(studentId), payload);
      message.success('进度记录创建成功');
    } else {
      // 更新一律 PUT（POST 会 400）
      await updateStudentProgress(Number(studentId), payload);
      message.success('进度更新成功');
    }
    modalVisible.value = false;
    await loadProgress();
  } catch {
    // 失败提示（含 403 权限不足）由全局拦截器统一弹出；保持弹窗数据便于重试
  } finally {
    submitting.value = false;
  }
}

function handleModalOk() {
  const actionText = modalMode.value === 'create' ? '创建' : '更新';
  const statusLabel = STATUS_LABELS[form.status];
  AModal.confirm({
    title: `确认${actionText}服务进度`,
    content: `确认为该考生${actionText}服务进度：状态「${statusLabel}」${
      form.next_step ? `，下一步计划「${form.next_step.slice(0, 40)}」` : ''
    }？${
      modalMode.value === 'update'
        ? '（状态发生变更时后端将自动追加一条历史记录）'
        : ''
    }`,
    okText: `确认${actionText}`,
    cancelText: '取消',
    onOk: doSubmit,
  });
}

onMounted(() => {
  loadStudentName();
  loadProgress();
});
</script>

<template>
  <Page
    content-class="p-6"
    description="跟踪考生服务进度与阶段流转"
    title="服务进度"
  >
    <!-- ① 考生信息条 -->
    <div class="mb-6 rounded-lg bg-white px-6 py-4 shadow">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <i class="lucide-user-circle text-2xl text-blue-600"></i>
          <div>
            <span class="text-lg font-semibold">
              {{ studentName || '未命名考生' }}
            </span>
            <span class="ml-2 text-sm text-gray-500">
              （考生 ID：{{ studentId }}）
            </span>
          </div>
        </div>
        <AButton @click="handleBackToStudent">
          <i class="lucide-arrow-left"></i>
          返回考生详情
        </AButton>
      </div>
    </div>

    <ASpin :spinning="loading">
      <!-- 403 友好态 -->
      <div v-if="noPermission" class="rounded-lg bg-white p-6 shadow">
        <AEmpty description="权限不足：只能查看自己负责的学生进度" />
      </div>

      <!-- 「尚未创建」态（设计内正常态，非错误） -->
      <div
        v-else-if="notCreated"
        class="rounded-lg bg-white p-6 text-center shadow"
      >
        <AEmpty description="该考生尚未创建服务进度记录" />
        <AButton class="mt-4" type="primary" @click="openCreateModal">
          <i class="lucide-plus"></i>
          创建进度
        </AButton>
      </div>

      <!-- 已有记录 -->
      <template v-else-if="progress">
        <!-- ② 当前状态 -->
        <div class="mb-6 rounded-lg bg-white p-6 shadow">
          <div class="mb-4 flex items-center justify-between">
            <h2 class="flex items-center text-lg font-semibold">
              <i class="lucide-trending-up mr-2"></i>
              当前状态：
              <span class="ml-1">{{ progress.status_display }}</span>
            </h2>
            <AButton type="primary" @click="openUpdateModal">
              <i class="lucide-refresh-cw"></i>
              更新进度
            </AButton>
          </div>

          <ASteps :current="stepIndex" size="small">
            <AStep
              v-for="s in STATUS_SEQUENCE"
              :key="s"
              :title="STATUS_LABELS[s]"
            />
          </ASteps>

          <!-- ④ 下一步计划 -->
          <div class="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <div class="text-sm text-gray-500">下一步计划</div>
              <div class="mt-1">{{ progress.next_step || '-' }}</div>
            </div>
            <div>
              <div class="text-sm text-gray-500">最后联系时间</div>
              <div class="mt-1">{{ formatTime(progress.last_contact) }}</div>
            </div>
            <div>
              <div class="text-sm text-gray-500">最终录取专业</div>
              <div class="mt-1">
                {{ progress.final_admission_major_name || '-' }}
              </div>
            </div>
          </div>
          <div class="mt-4 text-sm text-gray-400">
            咨询师：{{ progress.consultant_name || '-' }}
          </div>
        </div>

        <!-- ③ 状态变更时间轴（倒序） -->
        <div class="rounded-lg bg-white p-6 shadow">
          <h2 class="mb-4 flex items-center text-lg font-semibold">
            <i class="lucide-history mr-2"></i>
            状态变更历史
          </h2>
          <AEmpty
            v-if="timelineItems.length === 0"
            description="暂无状态变更记录（创建后首次更新状态时将生成）"
          />
          <ATimeline v-else>
            <ATimelineItem
              v-for="(item, i) in timelineItems"
              :key="i"
              :color="item.color"
            >
              <div class="font-medium">{{ item.label }}</div>
              <div v-if="item.range" class="text-sm text-gray-500">
                {{ item.range }}
              </div>
              <div class="text-sm text-gray-400">{{ item.time }}</div>
            </ATimelineItem>
          </ATimeline>
        </div>
      </template>
    </ASpin>

    <!-- ⑤ 创建 / 更新弹窗 -->
    <AModal
      v-model:open="modalVisible"
      :confirm-loading="submitting"
      :ok-text="
        modalMode === 'create'
          ? '提交创建（需二次确认）'
          : '提交更新（需二次确认）'
      "
      cancel-text="取消"
      :title="modalMode === 'create' ? '创建服务进度' : '更新服务进度'"
      @ok="handleModalOk"
    >
      <div class="mt-4 space-y-4">
        <div>
          <div class="mb-1 font-medium">
            状态 <span class="text-red-500">*</span>
          </div>
          <ASelect
            v-model:value="form.status"
            :options="STATUS_OPTIONS"
            style="width: 100%"
          />
        </div>
        <div>
          <div class="mb-1 font-medium">下一步计划</div>
          <ATextarea
            v-model:value="form.next_step"
            :maxlength="1000"
            :rows="4"
            :show-count="true"
            placeholder="可选，最长 1000 字"
          />
        </div>
      </div>
    </AModal>
  </Page>
</template>
