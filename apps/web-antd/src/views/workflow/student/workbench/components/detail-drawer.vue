<script setup lang="ts">
/**
 * FE-W3 · 行点击右侧抽屉：三年走势 + 字段详情
 * 🔴 走势不补值：缺年份留空；仅 1 年数据时显式标「仅 {Y} 年数据」。
 * W13：ADrawer → useVbenDrawer（Vben 构件化），自造 CSS 归零。
 */
import type { RankRecommendItem } from '#/api/core_data/rank-recommend';

import { computed, watch } from 'vue';

import {
  Descriptions as ADescriptions,
  DescriptionsItem as ADescriptionsItem,
} from 'ant-design-vue';

import { useVbenDrawer } from '@vben/common-ui';

import { EDUCATION_LEVEL_LABELS, SCHOOL_NATURE_LABELS } from '../constants';

const props = defineProps<{ isVe?: boolean; item: null | RankRecommendItem; open: boolean }>();
const emit = defineEmits<{ (e: 'update:open', v: boolean): void }>();

const [Drawer, drawerApi] = useVbenDrawer({
  onOpenChange: (v: boolean) => emit('update:open', v),
  placement: 'right',
  footer: false,
  title: '志愿行详情',
  width: 480,
});

watch(
  () => props.open,
  (v) => {
    if (v) {
      drawerApi.open();
    } else {
      drawerApi.close();
    }
  },
  { immediate: true },
);

interface HistPoint {
  admission_rank: null | string;
  lowest_score: null | string;
  planned_enrollment: null | string;
  total_candidates: null | number;
  tuition_fee: null | string;
  year: null | number;
}

interface TrendRow extends HistPoint {
  /** 条宽百分比字符串；不算百分位时为 '' ⇒ 不画条 */
  barWidth: string;
  /** 位次较更早一年的变化；最老一年、或高职分类考试为 '' */
  rankDeltaText: string;
  /** 最低分较更早一年的变化（仅高职分类考试）；其余为 '' */
  scoreDeltaText: string;
  /** 「全省 xx%」席次文案；无分母时为 '' */
  shareText: string;
  /** 是否展示位次列；高职分类考试为 false */
  showRank: boolean;
}

// 年份键在 api 层为宽松行类型，此处窄化消费
const history = computed<HistPoint[]>(() => {
  const rows = (props.item?.history ?? []) as any[];
  return rows
    .map((h) => ({
      year: h?.admission_year ?? null,
      lowest_score: h?.lowest_score ?? null,
      admission_rank: h?.admission_rank ?? null,
      planned_enrollment: h?.planned_enrollment ?? null,
      tuition_fee: h?.tuition_fee ?? null,
      total_candidates: h?.total_candidates ?? null,
    }))
    .sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
});

// 条长 =（1 − 该年投档位次 ÷ 该年同类别考生总数）× 100%：位次越靠前条越长，且跨年可比。
// 🔴 分母缺失（高职分类考试无一分一段表、存量方案未回填）⇒ 不画条，改给「较上年」变化量；
//    禁用三年最大值自造刻度 —— 那会把考生总数逐年增长误读成录取门槛下降。
// 🔴 高职分类考试（VE）：位次跨年不可比 ⇒ 不画条、不显示位次，只给最低分及其较上年变化。
const trend = computed<TrendRow[]>(() => {
  const rows = history.value;
  const ve = props.isVe === true;
  return rows.map((h, i) => {
    const rank = Number(h.admission_rank ?? 0);
    const total = Number(h.total_candidates ?? 0);
    const score = Number(h.lowest_score ?? 0);
    const older = rows[i + 1];
    const olderRank = Number(older?.admission_rank ?? 0);
    const olderScore = Number(older?.lowest_score ?? 0);
    const known = !ve && rank > 0 && total > 0;
    const pct = known ? Math.min(100, Math.max(0, (1 - rank / total) * 100)) : 0;
    const rankDelta = !ve && rank > 0 && olderRank > 0 ? rank - olderRank : null;
    const scoreDelta = ve && score > 0 && olderScore > 0 ? score - olderScore : null;
    return {
      ...h,
      barWidth: known ? `${pct.toFixed(1)}%` : '',
      shareText: known ? `全省 ${((rank / total) * 100).toFixed(1)}%` : '',
      rankDeltaText: rankDelta === null ? '' : `较上年 ${rankDelta > 0 ? '+' : ''}${rankDelta}`,
      scoreDeltaText:
        scoreDelta === null ? '' : `较上年 ${scoreDelta > 0 ? '▲' : '▼'}${Math.abs(scoreDelta)}`,
      showRank: !ve,
    };
  });
});

const onlyOneYear = computed(() => {
  const known = history.value.filter((h) => h.year != null);
  return known.length === 1 ? known[0]!.year : null;
});

function dash(v: unknown) {
  return v == null || v === '' ? '—' : String(v);
}

function label(map: Record<string, string>, v: unknown) {
  if (v == null || v === '') return '—';
  return map[String(v)] ?? String(v);
}
</script>

<template>
  <Drawer>
    <template v-if="props.item">
      <div class="mb-4">
        <div class="mb-2 font-semibold">三年走势</div>
        <div v-if="onlyOneYear" class="mb-1.5 text-sm text-yellow-600">仅 {{ onlyOneYear }} 年数据</div>
        <div v-for="(h, i) in trend" :key="i" class="mb-1 flex items-center gap-2 text-sm">
          <span class="w-10">{{ h.year ?? '—' }}</span>
          <span class="flex-1">
            <span
              v-if="h.barWidth"
              class="inline-block h-2.5 rounded bg-primary"
              :style="{ width: h.barWidth }"
            ></span>
            <!-- 🔴 缺值留空，不补值；高职分类考试本就不画条，也不留「缺」 -->
            <span v-else-if="h.showRank && h.admission_rank == null" class="text-sm text-muted-foreground">缺</span>
          </span>
          <span class="w-[200px] text-muted-foreground">
            <template v-if="h.showRank">位次 {{ dash(h.admission_rank) }} / </template>最低分
            {{ dash(h.lowest_score) }}<template v-if="h.shareText">
              · {{ h.shareText }}</template><template v-else-if="h.rankDeltaText">
              · {{ h.rankDeltaText }}</template><template v-else-if="h.scoreDeltaText">
              · {{ h.scoreDeltaText }}</template>
          </span>
        </div>
        <div v-if="history.length === 0" class="text-sm text-muted-foreground">
          无走势数据
        </div>
      </div>

      <ADescriptions :column="1" bordered size="small">
        <ADescriptionsItem label="学校名称">{{ dash(props.item.university?.name) }}</ADescriptionsItem>
        <ADescriptionsItem label="办学层次">{{ label(EDUCATION_LEVEL_LABELS, props.item.university?.education_level) }}</ADescriptionsItem>
        <ADescriptionsItem label="办学性质">{{ label(SCHOOL_NATURE_LABELS, props.item.university?.school_nature) }}</ADescriptionsItem>
        <ADescriptionsItem label="所在地区">{{ dash(props.item.university?.region) }}</ADescriptionsItem>
        <ADescriptionsItem label="所在城市">{{ dash(props.item.university?.city) }}</ADescriptionsItem>
        <ADescriptionsItem label="招生专业名称">{{ dash(props.item.major?.name) }}</ADescriptionsItem>
        <ADescriptionsItem label="招生专业方向">{{ dash(props.item.major?.direction) }}</ADescriptionsItem>
        <ADescriptionsItem label="面向（定向）地区">{{ dash(props.item.major?.target_region) }}</ADescriptionsItem>
        <ADescriptionsItem label="考生类别">{{ dash(props.item.major?.candidate_type_display) }}</ADescriptionsItem>
        <ADescriptionsItem label="招生院校（项目）代码">{{ dash(props.item.project_code) }}</ADescriptionsItem>
        <ADescriptionsItem label="招生院校（项目）名称">{{ dash(props.item.project_name) }}</ADescriptionsItem>
        <ADescriptionsItem label="招生专业代码">{{ dash(props.item.major_code) }}</ADescriptionsItem>
        <ADescriptionsItem label="计划人数">{{ dash(props.item.latest?.planned_enrollment) }}</ADescriptionsItem>
        <ADescriptionsItem label="收费标准">{{ dash(props.item.latest?.tuition_fee) }}</ADescriptionsItem>
        <ADescriptionsItem label="最低分">{{ dash(props.item.prev_year?.lowest_score) }}</ADescriptionsItem>
        <ADescriptionsItem label="投档位次">{{ dash(props.item.prev_year?.admission_rank) }}</ADescriptionsItem>
        <ADescriptionsItem v-if="!props.isVe" label="参考位次">{{ dash(props.item.ref_rank) }}</ADescriptionsItem>
      </ADescriptions>
    </template>
  </Drawer>
</template>