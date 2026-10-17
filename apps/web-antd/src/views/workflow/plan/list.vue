<script setup lang="ts">
/**
 * FE-5 · 志愿方案列表页（考生中心化，QA-1 方案 B）
 * 路由：/workflow/students/:studentId/plans（由 FE-A1 建立，本页不改路由）
 * 数据：GET /workflow/api/students/{studentId}/plans/ → { success, data: Plan[], statistics }
 * - 统计卡片直接用响应自带 statistics（不做前端聚合）；
 * - 本页暂以 requestClient + unwrap 直取整包（api 层硬约束零改动，
 *   getStudentPlans 会丢弃 statistics，待组 A 收口再决定是否下沉）；
 * - 写操作：删除 DELETE /plans/{id}/（Popconfirm 二次确认显示方案名）；
 *   设为最终版 PATCH /plans/{id}/ { is_final: true }（Popconfirm 二次确认）。
 *   ⚠️ 后端未实现「唯一最终版」互斥 → 前端不伪造，置为待定（OC 登记）。
 * CR-004：页面无「成功率」列/字样（success_rate 已从 api 类型同步删除）。
 */
import type { Plan, PlanType } from '#/api/workflow/plan';

import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';

import {
  Button as AButton,
  Empty as AEmpty,
  Popconfirm as APopconfirm,
  Spin as ASpin,
  Table as ATable,
  Tag as ATag,
  message,
} from 'ant-design-vue';

import { requestClient } from '#/api/request';
import { deletePlan } from '#/api/workflow/plan';
import { getStudentDetail } from '#/api/workflow/student';
import { unwrap } from '#/api/workflow/unwrap';

const route = useRoute();
const router = useRouter();

// 考生上下文来自路由参数（FE-A1：参数名固定 studentId，页内不做考生选择器）
const studentId = route.params.studentId as string;

// ===== 状态 =====
interface PlanStatistics {
  ai_plan_count: number;
  consultant_plan_count: number;
  final_plan_count: number;
  total_count: number;
}

const plans = ref<Plan[]>([]);
const statistics = ref<null | PlanStatistics>(null);
const studentName = ref('');
const loading = ref(false);
const loaded = ref(false); // 首次加载完成标记，用于区分加载态与空态

// ===== 类型着色 / 中文（兜底：CS 后端 type_display 为「高考咨询师方案」，卡片列宽用短标签）=====
const TYPE_COLORS: Record<PlanType, string> = {
  AI: 'purple',
  CS: 'blue',
  SD: 'green',
};
const TYPE_LABELS: Record<PlanType, string> = {
  AI: 'AI生成方案',
  CS: '咨询师方案',
  SD: '考生最终方案',
};

// ===== 梯度分布（AI 方案 content.gradient_distribution：{rush|stable|safe: {count, label, percentage}}）=====
const GRADIENT_ORDER = ['rush', 'stable', 'safe'] as const;

function gradientEntries(plan: Plan) {
  const distribution = plan.gradient_distribution;
  if (!distribution) return [];
  return GRADIENT_ORDER.map((key) => {
    const item = distribution[key];
    return {
      key,
      label: item?.label ?? key,
      count: item?.count ?? 0,
    };
  }).filter((entry) => entry.count > 0);
}

/** 创建时间：ISO → 本地可读（YYYY-MM-DD HH:mm） */
function formatTime(value: null | string | undefined) {
  if (!value) return '-';
  return value.replace('T', ' ').slice(0, 16);
}

// ===== 表格列定义 =====
const columns = [
  { dataIndex: 'name', ellipsis: true, title: '方案名称' },
  { dataIndex: 'type', title: '类型', width: 110 },
  { dataIndex: 'is_final', title: '是否最终版', width: 110 },
  { dataIndex: 'gradient_distribution', title: '梯度分布', width: 190 },
  { dataIndex: 'total_slots', title: '志愿数', width: 80 },
  { dataIndex: 'created_at', title: '创建时间', width: 150 },
  { dataIndex: 'action', fixed: 'right' as const, title: '操作', width: 300 },
];

// ===== 数据加载 =====
async function loadStudentName() {
  try {
    // getStudentDetail 返回整个响应体 { success, data }，由调用方提取（沿用 student.ts 既定做法）
    const response: any = await getStudentDetail(Number(studentId));
    const data = response?.data ?? response;
    studentName.value = data?.name || '';
  } catch {
    // 标题降级为仅显示 ID，不阻塞方案列表加载
    studentName.value = '';
  }
}

async function loadPlans() {
  loading.value = true;
  try {
    const response: any = await requestClient.get<any>(
      `/workflow/api/students/${studentId}/plans/`,
    );
    plans.value = unwrap<Plan[]>(response) ?? [];
    // statistics 与 data 平级（后端 StudentPlanListView.list 整包返回）
    statistics.value = response?.statistics ?? null;
  } catch {
    plans.value = [];
    statistics.value = null;
    message.error('获取志愿方案列表失败');
  } finally {
    loading.value = false;
    loaded.value = true;
  }
}

// ===== 跳转 =====
function handleBackToStudent() {
  router.push(`/workflow/students/${studentId}/detail`);
}

function handleViewDetail(record: Plan) {
  router.push(`/workflow/students/${studentId}/plans/${record.id}/detail`);
}

function handleExport(record: Plan) {
  router.push(`/workflow/students/${studentId}/plans/${record.id}/export`);
}

// ===== 写操作 =====
async function handleDelete(record: Plan) {
  try {
    await deletePlan(record.id);
    message.success(`方案「${record.name}」删除成功`);
  } catch {
    // 后端文案（如 403「权限不足」）由全局拦截器弹出，此处仅终止
    return;
  }
  await loadPlans();
}

async function handleSetFinal(record: Plan) {
  try {
    await requestClient.patch(`/workflow/api/plans/${record.id}/`, {
      is_final: true,
    });
    message.success(`方案「${record.name}」已设为最终版`);
  } catch {
    return;
  }
  await loadPlans();
}

onMounted(() => {
  loadStudentName();
  loadPlans();
});
</script>

<template>
  <Page
    content-class="p-6"
    description="查看与维护考生志愿方案"
    title="志愿方案"
  >
    <!-- ① 考生信息条（替代旧版考生选择器，QA-1 方案 B） -->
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

    <!-- ② 统计卡片 4 个（直接用响应自带 statistics，无需前端聚合） -->
    <div class="mb-6 rounded-lg bg-white p-6 shadow">
      <h2 class="mb-4 flex items-center text-lg font-semibold">
        <i class="lucide-bar-chart-2 mr-2"></i>
        方案统计
      </h2>
      <div class="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div class="rounded-lg border p-4">
          <div class="text-sm text-gray-500">方案总数</div>
          <div class="mt-1 text-2xl font-bold">
            {{ statistics?.total_count ?? plans.length }}
          </div>
        </div>
        <div class="rounded-lg border p-4">
          <div class="text-sm text-gray-500">AI 生成方案</div>
          <div class="mt-1 text-2xl font-bold text-purple-600">
            {{ statistics?.ai_plan_count ?? '-' }}
          </div>
        </div>
        <div class="rounded-lg border p-4">
          <div class="text-sm text-gray-500">咨询师方案</div>
          <div class="mt-1 text-2xl font-bold text-blue-600">
            {{ statistics?.consultant_plan_count ?? '-' }}
          </div>
        </div>
        <div class="rounded-lg border p-4">
          <div class="text-sm text-gray-500">最终版</div>
          <div class="mt-1 text-2xl font-bold text-green-600">
            {{ statistics?.final_plan_count ?? '-' }}
          </div>
        </div>
      </div>
    </div>

    <!-- ③ 方案表格（三态：loading / 空态 / 数据） -->
    <div class="rounded-lg bg-white p-6 shadow">
      <h2 class="mb-4 flex items-center text-lg font-semibold">
        <i class="lucide-file-check mr-2"></i>
        方案列表
      </h2>

      <ASpin :spinning="loading">
        <AEmpty
          v-if="loaded && plans.length === 0"
          description="该考生暂无志愿方案"
        />
        <ATable
          v-else
          :columns="columns"
          :data-source="plans"
          :loading="loading"
          :pagination="false"
          bordered
          row-key="id"
          :scroll="{ x: 1100 }"
        >
          <template #bodyCell="{ column, record }">
            <!-- 类型：中文 + 着色 -->
            <template v-if="column.dataIndex === 'type'">
              <ATag :color="TYPE_COLORS[(record as Plan).type]">
                {{ TYPE_LABELS[(record as Plan).type] }}
              </ATag>
            </template>
            <!-- 是否最终版 -->
            <template v-else-if="column.dataIndex === 'is_final'">
              <ATag v-if="(record as Plan).is_final" color="green">最终版</ATag>
              <span v-else class="text-gray-400">—</span>
            </template>
            <!-- 梯度分布（AI 方案；非 AI / 无数据以 — 占位） -->
            <template v-else-if="column.dataIndex === 'gradient_distribution'">
              <template v-if="gradientEntries(record as Plan).length > 0">
                <ATag
                  v-for="entry in gradientEntries(record as Plan)"
                  :key="entry.key"
                >
                  {{ entry.label }} {{ entry.count }}
                </ATag>
              </template>
              <span v-else class="text-gray-400">—</span>
            </template>
            <!-- 志愿数（非 AI 方案可空） -->
            <template v-else-if="column.dataIndex === 'total_slots'">
              {{ (record as Plan).total_slots ?? '-' }}
            </template>
            <!-- 创建时间 -->
            <template v-else-if="column.dataIndex === 'created_at'">
              {{ formatTime((record as Plan).created_at) }}
            </template>
            <!-- 行操作：详情 / 导出 / 设为最终版（可选）/ 删除 -->
            <template v-else-if="column.dataIndex === 'action'">
              <div class="flex flex-wrap items-center gap-2">
                <AButton
                  size="small"
                  type="primary"
                  @click="handleViewDetail(record as Plan)"
                >
                  <i class="lucide-eye"></i>
                  详情
                </AButton>
                <AButton size="small" @click="handleExport(record as Plan)">
                  <i class="lucide-download"></i>
                  导出
                </AButton>
                <APopconfirm
                  v-if="!(record as Plan).is_final"
                  cancel-text="取消"
                  ok-text="确定"
                  placement="topRight"
                  title="设为最终版"
                  @confirm="handleSetFinal(record as Plan)"
                >
                  <template #description>
                    确定将方案「{{ (record as Plan).name }}」设为最终版？
                    <div class="mt-1 text-xs text-orange-500">
                      后端未做唯一最终版互斥，其他最终版不会自动取消（待定项）
                    </div>
                  </template>
                  <AButton size="small">
                    <i class="lucide-flag"></i>
                    设为最终版
                  </AButton>
                </APopconfirm>
                <APopconfirm
                  cancel-text="取消"
                  ok-text="删除"
                  placement="topRight"
                  title="删除方案"
                  @confirm="handleDelete(record as Plan)"
                >
                  <template #description>
                    确定删除方案「{{
                      (record as Plan).name
                    }}」？删除后不可恢复。
                  </template>
                  <AButton danger size="small">
                    <i class="lucide-trash-2"></i>
                    删除
                  </AButton>
                </APopconfirm>
              </div>
            </template>
          </template>
        </ATable>
      </ASpin>
    </div>
  </Page>
</template>
