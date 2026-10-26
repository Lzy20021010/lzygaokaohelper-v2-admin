<script setup lang="ts">
/**
 * M4-FE-8 · 分析记录页（/ai_analysis/records）
 * 数据：GET /ai_analysis/api/analysis-records/，三层分页壳已由 FE-1 的 unwrapPage 吞掉，
 *      本页只拿 { total, rows }（禁止再解包 response.results / response.count）。
 * 只读：仅 get，无行内编辑/删除/新增。
 * 权限：SA/IA 全量；CS 仅自己名下学生；AS 403（渲染「无权访问」，非空态）。
 */
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { AnalysisRecord } from '#/api/ai_analysis/records';

import { ref } from 'vue';

import { Page } from '@vben/common-ui';

import { Tag as ATag } from 'ant-design-vue';

import { useVbenForm } from '#/adapter/form';
import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getAnalysisRecords } from '#/api/ai_analysis/records';

defineOptions({ name: 'AnalysisRecordsPage' });

// 筛选条件（search / strategy / start_date / end_date）
const filterParams = ref<Record<string, any>>({});
// 权限状态（403 → 整块「无权访问」）
const accessDenied = ref(false);
// 其它错误摘要
const loadError = ref<string | null>(null);

const STRATEGY_META: Record<string, { color: string; text: string }> = {
  QW: { color: 'blue', text: '需求量化' },
  BT: { color: 'green', text: '批量' },
  RULE: { color: 'orange', text: '规则' },
};

/** null/undefined/空串 → '—' */
function dash(v: unknown): string {
  return v == null || v === '' ? '—' : String(v);
}

/** raw_demand 截断到 40 字 + '…' */
function truncateRaw(v: unknown): string {
  if (v == null || v === '') return '—';
  const s = String(v);
  return s.length > 40 ? `${s.slice(0, 40)}…` : s;
}

/** analysis_time 格式化 YYYY-MM-DD HH:mm；null/解析失败 → '—' */
function formatTime(value: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(
    d.getDate(),
  )} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const gridOptions: VxeTableGridOptions<AnalysisRecord> = {
  border: true,
  columns: [
    {
      field: 'student_name',
      minWidth: 110,
      title: '学生姓名',
      slots: { default: 'studentName' },
    },
    {
      field: 'analysis_time',
      minWidth: 150,
      title: '分析时间',
      slots: { default: 'analysisTime' },
    },
    {
      field: 'strategy',
      width: 110,
      title: '分析策略',
      slots: { default: 'strategy' },
    },
    {
      field: 'model',
      minWidth: 130,
      title: '模型',
      slots: { default: 'model' },
    },
    {
      field: 'raw_demand',
      minWidth: 260,
      title: '需求原文',
      showOverflow: 'tooltip',
      slots: { default: 'rawDemand' },
    },
    {
      field: 'summary.major_count',
      width: 90,
      title: '专业数',
      slots: { default: 'majorCount' },
    },
    {
      field: 'summary.region_count',
      width: 90,
      title: '地域数',
      slots: { default: 'regionCount' },
    },
    {
      field: 'summary.sch_type',
      width: 100,
      title: '科类',
      slots: { default: 'schType' },
    },
  ],
  emptyText: '暂无分析记录',
  // 服务端分页：page / page_size（page_size=20 固定）
  pagerConfig: { enabled: true, pageSize: 20 },
  proxyConfig: {
    ajax: {
      query: async (params: any) => {
        try {
          const { currentPage } = params.page;
          const queryParams = {
            ...filterParams.value,
            page: currentPage,
            page_size: 20,
          };
          const res = await getAnalysisRecords(queryParams);
          accessDenied.value = false;
          loadError.value = null;
          // 🔴 vxe 需要 { total, result }，rows 不是 items/list/data
          return { total: res.total, result: res.rows };
        } catch (e: any) {
          if (e?.__httpStatus === 403) {
            accessDenied.value = true;
            loadError.value = null;
          } else {
            loadError.value = String(e?.message ?? e ?? '');
          }
          return { total: 0, result: [] };
        }
      },
    },
  },
  rowConfig: { keyField: 'id' },
};
const [Grid, gridApi] = useVbenVxeGrid({ gridOptions });

const [QueryForm] = useVbenForm({
  collapsed: false,
  handleSubmit: onSubmit,
  handleReset: onReset,
  layout: 'horizontal',
  schema: [
    {
      component: 'Input',
      componentProps: {
        placeholder: '搜索需求原文或学生姓名',
      },
      fieldName: 'search',
      label: '关键词',
    },
    {
      component: 'Select',
      componentProps: {
        allowClear: true,
        options: [
          { label: '需求量化', value: 'QW' },
          { label: '批量', value: 'BT' },
          { label: '规则', value: 'RULE' },
        ],
        placeholder: '全部策略',
      },
      fieldName: 'strategy',
      label: '分析策略',
    },
    {
      component: 'RangePicker',
      componentProps: {
        placeholder: ['开始日期', '结束日期'],
      },
      fieldName: 'dateRange',
      label: '日期区间',
    },
  ],
  submitButtonOptions: { content: '查询' },
  resetButtonOptions: { content: '重置' },
  wrapperClass: 'grid-cols-1 md:grid-cols-4',
});

async function onSubmit(values: Record<string, any>) {
  accessDenied.value = false;
  loadError.value = null;
  const range = values.dateRange;
  const start = Array.isArray(range) ? range[0] : undefined;
  const end = Array.isArray(range) ? range[1] : undefined;
  filterParams.value = {
    search: values.search || undefined,
    strategy: values.strategy || undefined,
    start_date:
      start && typeof start.toISOString === 'function'
        ? start.toISOString()
        : undefined,
    end_date:
      end && typeof end.toISOString === 'function'
        ? end.toISOString()
        : undefined,
  };
  await gridApi.reload();
}

async function onReset() {
  accessDenied.value = false;
  loadError.value = null;
  filterParams.value = {};
  await gridApi.reload();
}
</script>

<template>
  <Page
    content-class="p-6"
    description="AI 分析记录查询（只读）"
    title="分析记录"
  >
    <!-- 403：整块无权访问（不是空态） -->
    <div v-if="accessDenied" class="rounded-lg bg-white p-8 text-center shadow">
      <div class="text-lg font-medium text-red-600">
        当前账号无权访问分析记录
      </div>
      <div class="mt-2 text-sm text-gray-500">
        仅 IA / SA / CS 可访问，AS 角色无权限。
      </div>
    </div>

    <!-- 其它错误：加载失败，不白屏 -->
    <div v-else-if="loadError" class="rounded-lg bg-white p-8 text-center shadow">
      <div class="text-lg font-medium text-gray-700">加载失败，请稍后重试</div>
      <div class="mt-2 break-all text-sm text-gray-400">{{ loadError }}</div>
    </div>

    <!-- 正常：筛选 + 表格 -->
    <template v-else>
      <div class="mb-6 rounded-lg bg-white shadow">
        <div class="border-b px-6 py-4">
          <h2 class="flex items-center text-lg font-semibold">
            <i class="lucide-search mr-2"></i>
            筛选条件
          </h2>
        </div>
        <div class="p-6">
          <QueryForm />
        </div>
      </div>

      <div class="rounded-lg bg-white shadow">
        <div class="p-6">
          <Grid>
            <template #studentName="{ row }">
              {{ dash((row as AnalysisRecord).student_name) }}
            </template>
            <template #analysisTime="{ row }">
              {{ formatTime((row as AnalysisRecord).analysis_time) }}
            </template>
            <template #strategy="{ row }">
              <ATag
                v-if="(row as AnalysisRecord).strategy"
                :color="
                  STRATEGY_META[(row as AnalysisRecord).strategy ?? '']?.color ??
                  'default'
                "
              >
                {{
                  STRATEGY_META[(row as AnalysisRecord).strategy ?? '']?.text ??
                  (row as AnalysisRecord).strategy
                }}
              </ATag>
              <span v-else class="text-gray-400">—</span>
            </template>
            <template #model="{ row }">
              {{ dash((row as AnalysisRecord).model) }}
            </template>
            <template #rawDemand="{ row }">
              <span
                :title="String((row as AnalysisRecord).raw_demand ?? '')"
              >
                {{ truncateRaw((row as AnalysisRecord).raw_demand) }}
              </span>
            </template>
            <template #majorCount="{ row }">
              {{ (row as AnalysisRecord).summary?.major_count ?? 0 }}
            </template>
            <template #regionCount="{ row }">
              {{ (row as AnalysisRecord).summary?.region_count ?? 0 }}
            </template>
            <template #schType="{ row }">
              {{ dash((row as AnalysisRecord).summary?.sch_type) }}
            </template>
          </Grid>
        </div>
      </div>
    </template>
  </Page>
</template>