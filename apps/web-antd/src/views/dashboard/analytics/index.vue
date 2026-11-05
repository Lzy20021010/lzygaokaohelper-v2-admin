<script setup lang="ts">
import type { EchartsUIType } from '@vben/plugins/echarts';

import { onMounted, ref } from 'vue';

import { EchartsUI, useEcharts } from '@vben/plugins/echarts';

import {
  getAnalysisRecords,
  type AnalysisRecord,
} from '#/api/ai_analysis/records';
import { getStudentListPage, type Student } from '#/api/workflow/student';
import { describeLoadError } from '#/utils/load-error';

/**
 * M4-FE-WB · 分析页（真实数据，四图 2×2）
 * 考生考试类型分布(饼) / 考生类别分布(横柱) / 分析活动趋势(折线) / 抽取策略分布(饼)。
 * 两页独立请求，不共享 store；考生数 >100 时基于前 100 条计算并底部标注。
 */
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
// B 方案：数据源加载失败页面内持久标注（不弹 toast，失败可回看）
const loadErrors = ref<string[]>([]);
function pushLoadError(e: any, what: string) {
  const msg = describeLoadError(e, what);
  if (!loadErrors.value.includes(msg)) loadErrors.value.push(msg);
}

function countBy<T>(list: T[], pick: (item: T) => string): Record<string, number> {
  const map: Record<string, number> = {};
  for (const item of list) {
    const key = pick(item);
    if (!key) continue;
    map[key] = (map[key] ?? 0) + 1;
  }
  return map;
}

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
  <div class="p-5">
    <!-- B 方案：空态保留 + 一行持久说明（不弹 toast，失败可回看） -->
    <div
      v-if="loadErrors.length"
      data-testid="load-error-bar"
      class="mb-4 rounded border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      <div v-for="(m, i) in loadErrors" :key="i">{{ m }}</div>
    </div>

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
  </div>
</template>