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
  tuition_fee: null | string;
  year: null | number;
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
    }))
    .sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
});

const maxRank = computed(() =>
  history.value.reduce((m, h) => Math.max(m, Number(h.admission_rank ?? 0)), 0),
);

function barWidth(rank: null | string) {
  const n = Number(rank ?? 0);
  if (!n || !maxRank.value) return '0%';
  return `${Math.max(4, Math.round(((maxRank.value - n) / maxRank.value) * 100))}%`;
}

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
        <div v-for="(h, i) in history" :key="i" class="mb-1 flex items-center gap-2 text-sm">
          <span class="w-10">{{ h.year ?? '—' }}</span>
          <span class="flex-1">
            <span
              v-if="h.admission_rank != null"
              class="inline-block h-2.5 rounded bg-primary"
              :style="{ width: barWidth(h.admission_rank) }"
            ></span>
            <!-- 🔴 缺值留空，不补值 -->
            <span v-else class="text-sm text-muted-foreground">缺</span>
          </span>
          <span class="w-[170px] text-muted-foreground">
            位次 {{ dash(h.admission_rank) }} / 最低分 {{ dash(h.lowest_score) }}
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