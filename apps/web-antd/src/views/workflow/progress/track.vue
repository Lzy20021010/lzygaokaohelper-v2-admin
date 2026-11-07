<script setup lang="ts">
import { ArrowLeft, ArrowUp, Plus, RotateCw, UserRoundPen } from '@vben/icons';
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

import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Page, useVbenModal } from '@vben/common-ui';

import {
  Button as AButton,
  Empty as AEmpty,
  Result as AResult,
  Spin as ASpin,
  Step as AStep,
  Steps as ASteps,
  Timeline as ATimeline,
  TimelineItem as ATimelineItem,
} from 'ant-design-vue';

import { getStudentProgress } from '#/api/workflow/progress';
import { getStudentDetail } from '#/api/workflow/student';

import ProgressFormModal from './components/progress-form-modal.vue';
import { STATUS_LABELS, STATUS_SEQUENCE } from './status';

const route = useRoute();
const router = useRouter();

// 考生上下文来自路由参数（页内不做考生选择器）
const studentId = route.params.studentId as string;

// ===== 状态 =====
const progress = ref<null | StudentProgress>(null);
const studentName = ref('');
const loading = ref(false);
const notCreated = ref(false); // 404 设计内「尚未创建」态
const studentMissing = ref(false); // W-10：404 且文案含「考生」＝考生不存在（非「尚未创建」）
const noPermission = ref(false); // 403 友好态
const errorText = ref(''); // W-6：通用错误态（不得再复用「权限不足」文案）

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
  studentMissing.value = false;
  noPermission.value = false;
  errorText.value = '';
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
    // W-6：状态码由 request.ts 的 __httpStatus 盖章透传（catch 到的通常是响应体本身）
    const status = error?.__httpStatus ?? error?.response?.status;
    const text = String(error?.detail ?? error?.message ?? '');
    // W-10：后端两种 404 同码不同文案（ServiceProgressView.py）
    //   404 '考生不存在'     -> 考生不存在（不得给创建入口）
    //   404 '进度记录不存在' -> 尚未创建（设计内正常态）
    if (status === 404 && /考生/.test(text)) {
      studentMissing.value = true;
    } else if (status === 404 || /进度/.test(text)) {
      // 设计内「尚未创建」态（request.ts 已静默，不弹红字）
      notCreated.value = true;
    } else if (status === 403 || /权限/.test(text)) {
      // 后端文案由全局拦截器弹出，此处落友好态
      noPermission.value = true;
    } else {
      errorText.value = '加载失败，请稍后重试';
    }
  } finally {
    loading.value = false;
  }
}

// ===== 跳转 =====
function handleBackToStudent() {
  router.push(`/workflow/students/${studentId}/detail`);
}

// ===== 创建 / 更新弹窗（B2：抽离为子组件，改 api 驱动）=====
const [ProgressModal, progressModalApi] = useVbenModal({
  connectedComponent: ProgressFormModal,
});

function openCreateModal() {
  progressModalApi
    .setData({
      mode: 'create',
      onSaved: loadProgress,
      status: 'IN', // 后端默认初始状态待咨询
      studentId: Number(studentId),
    })
    .open();
}

function openUpdateModal() {
  progressModalApi
    .setData({
      mode: 'update',
      nextStep: progress.value?.next_step || '',
      onSaved: loadProgress,
      status: progress.value?.status ?? 'IN',
      studentId: Number(studentId),
    })
    .open();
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
    <template #extra>
      <AButton @click="handleBackToStudent">
        <ArrowLeft :size="14" />
        返回考生详情
      </AButton>
    </template>
    <!-- ① 考生信息条 -->
    <div class="mb-4 rounded-lg border border-border bg-card px-5 py-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <UserRoundPen :size="16" class="text-primary" />
          <div>
            <span class="text-base font-semibold">
              {{ studentName || '考生' }}
            </span>
            <span class="ml-2 text-sm text-muted-foreground">
              （考生 ID：{{ studentId }}）
            </span>
          </div>
        </div>
      </div>
    </div>

    <ASpin :spinning="loading">
      <!-- W-6 通用错误态：非 403/404 的错误不得再显示为「权限不足」 -->
      <AResult
        v-if="errorText"
        :sub-title="`考生 ID：${studentId}`"
        :title="errorText"
        status="error"
      >
        <template #extra>
          <AButton type="primary" @click="loadProgress">重试</AButton>
        </template>
      </AResult>

      <!-- 403 友好态 -->
      <div v-else-if="noPermission" class="rounded-lg border border-border bg-card p-5">
        <AEmpty description="权限不足：只能查看自己负责的学生进度" />
      </div>

      <!-- W-10 考生不存在态（studentMissing：404 且文案含「考生」）：不得给创建入口 -->
      <div
        v-else-if="studentMissing"
        class="rounded-lg border border-border bg-card p-5 text-center"
      >
        <AEmpty description="该考生不存在或已被删除" />
        <AButton class="mt-4" @click="router.push('/workflow/students')">
          返回考生列表
        </AButton>
      </div>

      <!-- 「尚未创建」态（设计内正常态，非错误） -->
      <div
        v-else-if="notCreated"
        class="rounded-lg border border-border bg-card p-5 text-center"
      >
        <AEmpty description="该考生尚未创建服务进度记录" />
        <AButton class="mt-4" type="primary" @click="openCreateModal">
          <Plus :size="14" />
          创建进度
        </AButton>
      </div>

      <!-- 已有记录 -->
      <template v-else-if="progress">
        <!-- ② 当前状态 -->
        <div class="mb-4 rounded-lg border border-border bg-card p-5">
          <div class="mb-4 flex items-center justify-between">
            <h2 class="flex items-center text-base font-semibold">
              <ArrowUp :size="16" class="mr-2" />
              当前状态：
              <span class="ml-1">{{ progress.status_display }}</span>
            </h2>
            <AButton type="primary" @click="openUpdateModal">
              <RotateCw :size="14" />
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
              <div class="text-sm text-muted-foreground">下一步计划</div>
              <div class="mt-1">{{ progress.next_step || '-' }}</div>
            </div>
            <div>
              <div class="text-sm text-muted-foreground">最后联系时间</div>
              <div class="mt-1">{{ formatTime(progress.last_contact) }}</div>
            </div>
            <div>
              <div class="text-sm text-muted-foreground">最终录取专业</div>
              <div class="mt-1">
                {{ progress.final_admission_major_name || '-' }}
              </div>
            </div>
          </div>
          <div class="mt-4 text-sm text-muted-foreground">
            咨询师：{{ progress.consultant_name || '-' }}
          </div>
        </div>

        <!-- ③ 状态变更时间轴（倒序） -->
        <div class="rounded-lg border border-border bg-card p-5">
          <h2 class="mb-4 flex items-center text-base font-semibold">
            <RotateCw :size="16" class="mr-2" />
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
              <div v-if="item.range" class="text-sm text-muted-foreground">
                {{ item.range }}
              </div>
              <div class="text-sm text-muted-foreground">{{ item.time }}</div>
            </ATimelineItem>
          </ATimeline>
        </div>
      </template>
    </ASpin>

    <!-- ⑤ 创建 / 更新弹窗（B2 抽离为子组件，api 驱动） -->
    <ProgressModal />
  </Page>
</template>
