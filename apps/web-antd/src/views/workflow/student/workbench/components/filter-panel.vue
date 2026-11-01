<script setup lang="ts">
/**
 * FE-W3 · 上区筛选区：六条件「每字段单独占一行」（硬要求，禁止挤同行）。
 * 🔴 筛选只影响「打开候选池」的候选集，绝不过滤已填志愿行（区底小字常驻）。
 */
import type { RankRecommendFilters } from '#/api/core_data/rank-recommend';

import { computed } from 'vue';

import {
  Button as AButton,
  CheckableTag as ACheckableTag,
  Input as AInput,
  InputNumber as AInputNumber,
} from 'ant-design-vue';

const props = defineProps<{
  bandCounts?: { pillow?: number; rush?: number; safe?: number; stable?: number };
  loading?: boolean;
  majorSuggestions?: string[];
  modelValue: RankRecommendFilters;
  options?: { levels?: string[]; natures?: string[]; regions?: string[] };
}>();

const emit = defineEmits<{
  (e: 'open-pool'): void;
  (e: 'reset'): void;
  (e: 'update:modelValue', v: RankRecommendFilters): void;
}>();

function patch<K extends keyof RankRecommendFilters>(
  key: K,
  value: RankRecommendFilters[K],
) {
  emit('update:modelValue', { ...props.modelValue, [key]: value });
}

function toggleMulti(key: 'region' | 'school_nature', value: string) {
  const cur = new Set(props.modelValue[key] ?? []);
  if (cur.has(value)) cur.delete(value);
  else cur.add(value);
  patch(key, [...cur]);
}

function isChecked(key: 'region' | 'school_nature', value: string) {
  return (props.modelValue[key] ?? []).includes(value);
}

// 省份 chips = 档案预填 ∪ 候选集实际出现过的 region（避免值域对不上）
const regionChips = computed(() => {
  const set = new Set([
    ...(props.options?.regions ?? []),
    ...(props.modelValue.region ?? []),
  ]);
  return [...set].filter(Boolean).sort();
});
const levelChips = computed(() => {
  const set = new Set([
    ...(props.options?.levels ?? []),
    ...(props.modelValue.education_level ? [props.modelValue.education_level] : []),
  ]);
  return [...set].filter(Boolean).sort();
});
const natureChips = computed(() => {
  const set = new Set([
    ...(props.options?.natures ?? []),
    ...(props.modelValue.school_nature ?? []),
  ]);
  return [...set].filter(Boolean).sort();
});
</script>

<template>
  <div class="filter-panel">
    <div class="fp-head">
      <span class="fp-title">筛选区</span>
      <span class="fp-bands">
        冲 {{ props.bandCounts?.rush ?? '—' }} ·
        稳 {{ props.bandCounts?.stable ?? '—' }} ·
        保 {{ props.bandCounts?.safe ?? '—' }} ·
        垫 {{ props.bandCounts?.pillow ?? '—' }}
      </span>
      <span class="fp-actions">
        <AButton size="small" @click="emit('reset')">重置</AButton>
        <AButton :loading="props.loading" size="small" type="primary" @click="emit('open-pool')">
          打开候选池
        </AButton>
      </span>
    </div>

    <div class="fp-row">
      <span class="fp-label">省份</span>
      <span class="fp-chips">
        <ACheckableTag
          v-for="r in regionChips"
          :key="r"
          :checked="isChecked('region', r)"
          @change="toggleMulti('region', r)"
        >
          {{ r }}
        </ACheckableTag>
        <span v-if="regionChips.length === 0" class="fp-empty">（暂无，档案与候选集均无省份）</span>
      </span>
    </div>

    <div class="fp-row">
      <span class="fp-label">院校层次</span>
      <span class="fp-chips">
        <ACheckableTag
          v-for="lv in levelChips"
          :key="lv"
          :checked="props.modelValue.education_level === lv"
          @change="patch('education_level', props.modelValue.education_level === lv ? undefined : lv)"
        >
          {{ lv }}
        </ACheckableTag>
        <span v-if="levelChips.length === 0" class="fp-empty">（暂无）</span>
      </span>
    </div>

    <div class="fp-row">
      <span class="fp-label">办学性质</span>
      <span class="fp-chips">
        <ACheckableTag
          v-for="n in natureChips"
          :key="n"
          :checked="isChecked('school_nature', n)"
          @change="toggleMulti('school_nature', n)"
        >
          {{ n }}
        </ACheckableTag>
        <span v-if="natureChips.length === 0" class="fp-empty">（暂无）</span>
      </span>
    </div>

    <div class="fp-row">
      <span class="fp-label">学费上限</span>
      <span class="fp-chips">
        <AInputNumber
          :max="200000"
          :min="0"
          :value="props.modelValue.tuition_max"
          controls-position="right"
          placeholder="不限"
          style="width: 160px"
          @update:value="(v: any) => patch('tuition_max', v == null ? undefined : Number(v))"
        />
      </span>
    </div>

    <div class="fp-row">
      <span class="fp-label">计划数下限</span>
      <span class="fp-chips">
        <AInputNumber
          :min="0"
          :value="props.modelValue.planned_min"
          controls-position="right"
          placeholder="不限"
          style="width: 160px"
          @update:value="(v: any) => patch('planned_min', v == null ? undefined : Number(v))"
        />
      </span>
    </div>

    <div class="fp-row">
      <span class="fp-label">专业关键词</span>
      <span class="fp-chips fp-keyword">
        <AInput
          :value="props.modelValue.major_keyword"
          allow-clear
          placeholder="如：护理"
          style="width: 200px"
          @update:value="(v: string) => patch('major_keyword', v || undefined)"
        />
        <ACheckableTag
          v-for="m in props.majorSuggestions ?? []"
          :key="m"
          :checked="props.modelValue.major_keyword === m"
          @change="patch('major_keyword', props.modelValue.major_keyword === m ? undefined : m)"
        >
          {{ m }}
        </ACheckableTag>
      </span>
    </div>

    <div class="fp-footnote">
      筛选条件只影响「打开候选池」时的候选集，不会改动已填入志愿表的行。
    </div>
  </div>
</template>

<style scoped>
.filter-panel {
  padding: 12px 16px;
  background: hsl(var(--card));
  border: 1px solid hsl(var(--border));
  border-radius: 8px;
}

.fp-head {
  display: flex;
  gap: 12px;
  align-items: center;
  margin-bottom: 8px;
}

.fp-title {
  font-weight: 600;
}

.fp-bands {
  flex: 1;
  font-size: 12px;
  color: hsl(var(--muted-foreground));
}

.fp-actions {
  display: flex;
  gap: 8px;
}

/* 🔴 每字段单独一行 */
.fp-row {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  padding: 4px 0;
}

.fp-label {
  flex-shrink: 0;
  width: 84px;
  font-size: 12px;
  line-height: 24px;
  color: hsl(var(--muted-foreground));
  text-align: right;
}

.fp-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: center;
}

.fp-keyword {
  gap: 6px;
}

.fp-empty {
  font-size: 12px;
  color: hsl(var(--muted-foreground));
}

.fp-footnote {
  margin-top: 8px;
  font-size: 12px;
  color: hsl(var(--muted-foreground));
}
</style>