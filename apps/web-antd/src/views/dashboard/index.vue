<script setup lang="ts">
import type { EchartsUIType } from '@vben/plugins/echarts';

import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import dayjs from 'dayjs';
import { Page } from '@vben/common-ui';
import { EchartsUI, useEcharts } from '@vben/plugins/echarts';
import { useUserStore } from '@vben/stores';

import {
  getAnalysisRecords,
  type AnalysisRecord,
} from '#/api/ai_analysis/records';
import { getExamParamList } from '#/api/workflow/exam-param';
import { getStudentListPage, type Student } from '#/api/workflow/student';
import { describeLoadError } from '#/utils/load-error';
import { getDisplayName } from '#/utils/user-profile';

/**
 * 仪表盘（真实数据，工作台 + 分析页合并单页）
 * 上：问候、角色降级提示、三张指标卡；下：2×2 四图。
 * API 调用次数与参数保持原两页不变：考生 page_size=1 与 100 各一次、
 * 考情参数一次、分析记录一次。
 */
const userStore = useUserStore();
const router = useRouter();

// ===== 角色判定（AS 无业务管理权限，仅保留问候与降级提示） =====
const info: any = (userStore.userInfo as any)?.data ?? userStore.userInfo;
const roles: string[] =
  Array.isArray(info?.groups) && info.groups.length > 0
    ? info.groups
    : info?.role
      ? [info.role]
      : [];
const isSA = !!info?.is_superuser;
const isAS = !isSA && roles.length === 1 && roles.includes('AS');

// ===== 问候区 =====
const hour = new Date().getHours();
function greetingText(): string {
  if (hour < 6) return '凌晨好';
  if (hour < 9) return '早上好';
  if (hour < 12) return '上午好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}
const today = dayjs().format('YYYY-MM-DD');
const username = computed(() => getDisplayName(userStore));

// ===== 数字卡 =====
const studentCount = ref<number>(0);
const needMarkCount = ref<number>(0);
const autoCount = ref<number>(0);
const statCards = computed(() => [
  { title: '我的考生', to: '/workflow/students', value: studentCount.value },
  { title: '待审定参数', to: '/workflow/exam-params', value: needMarkCount.value },
  { title: '待产生参数', to: '/workflow/exam-params', value: autoCount.value },
]);

// 数据源加载失败页面内持久标注（不弹 toast，失败可回看）
const loadErrors = ref<string[]>([]);
function pushLoadError(e: any, what: string) {
  const msg = describeLoadError(e, what);
  if (!loadErrors.value.includes(msg)) loadErrors.value.push(msg);
}

function go(path: string) {
  router.push(path).catch(() => undefined);
}

// ===== 分析页四图 =====
const examTypeRef = ref<EchartsUIType>();
const candidateRef = ref<EchartsUIType>();
const trendRef = ref<EchartsUIType>();
const strategyRef = ref<EchartsUIType>();
const { renderEcharts: renderExamType } = useEcharts(examTypeRef);
const { renderEcharts: renderCandidate } = useEcharts(candidateRef);
const { renderEcharts: renderTrend } = useEcharts(trendRef);
const { renderEcharts: renderStrategy } = useEcharts(strategyRef);

const examTypeEmpty = ref(false);
const candidateEmpty = ref(false);
const trendEmpty = ref(false);
const strategyEmpty = ref(false);
const truncated = ref(false);
const recordsTruncated = ref(false);

function countBy<T>(list: T[], pick: (item: T) => string): Record<string, number> {
  const map: Record<string, number> = {};
  for (const item of list) {
    const key = pick(item);
    if (!key) continue;
    map[key] = (map[key] ?? 0) + 1;
  }
  return map;
}

/** 工作台指标 */
onMounted(async () => {
  if (isAS) return;
  try {
    const sp = await getStudentListPage({ page: 1, page_size: 1 });
    studentCount.value = sp?.count ?? 0;
  } catch (e: any) {
    studentCount.value = 0;
    pushLoadError(e, '考生总数');
  }
  try {
    const ep = await getExamParamList({});
    const combos = ep?.combos ?? [];
    needMarkCount.value = combos.reduce(
      (sum, combo) => sum + (combo.n_needs_mark ?? 0),
      0,
    );
    autoCount.value = combos.reduce((sum, combo) => sum + (combo.n_auto ?? 0), 0);
  } catch (e: any) {
    needMarkCount.value = 0;
    autoCount.value = 0;
    pushLoadError(e, '考情参数');
  }
});

/** 分析页四图 */
onMounted(async () => {
  let students: Student[] = [];
  try {
    const sp = await getStudentListPage({ page: 1, page_size: 100 });
    students = sp?.data ?? [];
  } catch (e: any) {
    students = [];
    pushLoadError(e, '考生列表');
  }
  if (students.length >= 100) {
    truncated.value = true; // 🔴 统计基于前 100 条，页面底部标注
  }

  let records: AnalysisRecord[] = [];
  try {
    const ar = await getAnalysisRecords({ page: 1, page_size: 100 });
    records = ar?.rows ?? [];
    if ((ar?.total ?? 0) > records.length) {
      recordsTruncated.value = true; // 🔴 统计基于前 100 条记录，页面底部标注
    }
  } catch (e: any) {
    records = [];
    pushLoadError(e, '分析记录');
  }

  // 1) 考生考试类型分布（饼图）
  const examMap = countBy(students, (s) => {
    const anyS = s as any;
    return anyS.exam_type_display ?? anyS.exam_type ?? '未知';
  });
  const examLabels = Object.keys(examMap);
  if (examLabels.length === 0) {
    examTypeEmpty.value = true;
  } else {
    renderExamType({
      tooltip: { trigger: 'item' },
      legend: { bottom: 0 },
      series: [
        {
          center: ['50%', '50%'],
          data: examLabels.map((k) => ({ name: k, value: examMap[k] })),
          label: { show: true, formatter: '{b}: {c}' },
          radius: '65%',
          type: 'pie',
        },
      ],
    });
  }

  // 2) 考生类别分布（横向柱图）
  const candMap = countBy(students, (s) => {
    const anyS = s as any;
    return anyS.candidate_type_display ?? anyS.candidate_type ?? '未知';
  });
  const candLabels = Object.keys(candMap);
  if (candLabels.length === 0) {
    candidateEmpty.value = true;
  } else {
    renderCandidate({
      grid: { bottom: '3%', containLabel: true, left: '3%', right: '4%' },
      series: [
        {
          data: candLabels.map((k) => candMap[k]),
          itemStyle: { color: '#5ab1ef' },
          label: { show: true, position: 'right' },
          type: 'bar',
        },
      ],
      tooltip: { axisPointer: { type: 'shadow' }, trigger: 'axis' },
      xAxis: { type: 'value' },
      yAxis: { data: candLabels, type: 'category' },
    });
  }

  // 3) 分析活动趋势（折线图，按日期升序）
  const dateMap = countBy(records, (r) =>
    (r.analysis_time || '').slice(0, 10),
  );
  const dates = Object.keys(dateMap).sort();
  if (dates.length === 0) {
    trendEmpty.value = true;
  } else {
    renderTrend({
      areaStyle: {},
      series: [
        {
          areaStyle: {},
          data: dates.map((d) => dateMap[d]),
          itemStyle: { color: '#019680' },
          smooth: true,
          type: 'line',
        },
      ],
      tooltip: { trigger: 'axis' },
      xAxis: { data: dates, type: 'category' },
      yAxis: { minInterval: 1, type: 'value' },
    });
  }

  // 4) 抽取策略分布（饼图，无值归「未知」）
  const stratMap = countBy(records, (r) => r.strategy || '未知');
  const stratLabels = Object.keys(stratMap);
  if (stratLabels.length === 0) {
    strategyEmpty.value = true;
  } else {
    renderStrategy({
      tooltip: { trigger: 'item' },
      legend: { bottom: 0 },
      series: [
        {
          center: ['50%', '50%'],
          data: stratLabels.map((k) => ({ name: k, value: stratMap[k] })),
          label: { show: true, formatter: '{b}: {c}' },
          radius: '65%',
          type: 'pie',
        },
      ],
    });
  }
});
</script>

<template>
  <Page
    content-class="p-6"
    description="考生与分析的完整概览"
    title="仪表盘"
  >
    <!-- 加载失败持久提示 -->
    <div
      v-if="loadErrors.length"
      data-testid="load-error-bar"
      class="mb-4 rounded border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      <div v-for="(m, i) in loadErrors" :key="i">{{ m }}</div>
    </div>

    <!-- 问候区 -->
    <div class="rounded-lg border border-border bg-card p-5">
      <p class="text-base font-semibold">
        {{ greetingText() }}，{{ username }} · 今天是 {{ today }}
      </p>
      <p class="mt-1 text-sm text-muted-foreground">
        Lzy 高招咨询业务智能平台
      </p>
    </div>

    <!-- AS 降级提示 -->
    <div
      v-if="isAS"
      class="mt-4 rounded-lg bg-primary/10 p-4 text-sm text-primary"
    >
      当前角色无业务管理权限
    </div>

    <!-- 三张数字卡 -->
    <div v-else class="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
      <div
        v-for="c in statCards"
        :key="c.title"
        class="cursor-pointer rounded-lg border border-border bg-card p-5 transition-colors hover:border-primary/40"
        @click="go(c.to)"
      >
        <div class="text-sm text-muted-foreground">{{ c.title }}</div>
        <div class="mt-1 text-xl font-semibold tabular-nums">{{ c.value }}</div>
      </div>
    </div>

    <!-- 数据分析 -->
    <h2 class="mt-6 mb-3 text-base font-semibold">数据分析</h2>
    <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div class="rounded-lg border border-border bg-card p-5">
        <h2 class="mb-3 text-base font-semibold">考生考试类型分布</h2>
        <EchartsUI v-if="!examTypeEmpty" ref="examTypeRef" />
        <div
          v-else
          class="flex h-[300px] items-center justify-center text-muted-foreground"
        >
          暂无数据
        </div>
      </div>
      <div class="rounded-lg border border-border bg-card p-5">
        <h2 class="mb-3 text-base font-semibold">考生类别分布</h2>
        <EchartsUI v-if="!candidateEmpty" ref="candidateRef" />
        <div
          v-else
          class="flex h-[300px] items-center justify-center text-muted-foreground"
        >
          暂无数据
        </div>
      </div>
      <div class="rounded-lg border border-border bg-card p-5">
        <h2 class="mb-3 text-base font-semibold">分析活动趋势</h2>
        <EchartsUI v-if="!trendEmpty" ref="trendRef" />
        <div
          v-else
          class="flex h-[300px] items-center justify-center text-muted-foreground"
        >
          暂无数据
        </div>
      </div>
      <div class="rounded-lg border border-border bg-card p-5">
        <h2 class="mb-3 text-base font-semibold">抽取策略分布</h2>
        <EchartsUI v-if="!strategyEmpty" ref="strategyRef" />
        <div
          v-else
          class="flex h-[300px] items-center justify-center text-muted-foreground"
        >
          暂无数据
        </div>
      </div>
    </div>
    <p v-if="truncated" class="mt-3 text-xs text-muted-foreground">
      统计基于最近 100 条考生
    </p>
    <p v-if="recordsTruncated" class="mt-1 text-xs text-muted-foreground">
      统计基于最近 100 条分析记录
    </p>
  </Page>
</template>
