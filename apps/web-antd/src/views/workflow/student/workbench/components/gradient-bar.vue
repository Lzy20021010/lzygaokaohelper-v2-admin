<script setup lang="ts">
/**
 * FE-W3 · 底部梯度统计：四档比例条 + 计数 + 偏离黄条（提示不阻断）
 * 配色按词：冲 #FF4D4F / 稳 #006BE6 / 保 #2BA471 / 垫 #8B8B94
 * 推荐区间（GK 40 志愿）：冲 25%~30% → 10~12 个；稳 30%~40% → 12~16；保 25%~35% → 10~14；垫 5%~10% → 2~4
 */
import { computed } from 'vue';

import { Checkbox as ACheckbox } from 'ant-design-vue';

const props = defineProps<{
  counts: { pillow: number; rush: number; safe: number; stable: number };
  obeyAdjust: boolean;
}>();

const emit = defineEmits<{ (e: 'update:obeyAdjust', v: boolean): void }>();

const BANDS = [
  { color: '#FF4D4F', hi: 12, key: 'rush' as const, lo: 10, label: '冲' },
  { color: '#006BE6', hi: 16, key: 'stable' as const, lo: 12, label: '稳' },
  { color: '#2BA471', hi: 14, key: 'safe' as const, lo: 10, label: '保' },
  { color: '#8B8B94', hi: 4, key: 'pillow' as const, lo: 2, label: '垫' },
];

const total = computed(() =>
  BANDS.reduce((s, b) => s + (props.counts[b.key] ?? 0), 0),
);

const warns = computed(() => {
  if (total.value === 0) return [];
  const out: string[] = [];
  for (const b of BANDS) {
    const n = props.counts[b.key] ?? 0;
    if (n < b.lo) {
      out.push(
        `${b.label}档仅 ${n} 个（建议 ${b.lo}~${b.hi} 个）${b.key === 'safe' ? '，存在滑档风险' : ''}`,
      );
    } else if (n > b.hi) {
      out.push(`${b.label}档 ${n} 个，超出建议区间 ${b.lo}~${b.hi}`);
    }
  }
  return out;
});
</script>

<template>
  <div class="mt-3">
    <div class="flex h-[22px] overflow-hidden rounded-md bg-muted">
      <template v-if="total > 0">
        <div
          v-for="b in BANDS"
          v-show="props.counts[b.key] > 0"
          :key="b.key"
          class="flex min-w-[28px] items-center justify-center text-xs text-white"
          :style="{
            width: `${(props.counts[b.key] / total) * 100}%`,
            background: b.color,
          }"
        >
          {{ b.label }} {{ props.counts[b.key] }}
        </div>
      </template>
      <div v-else class="flex items-center px-3 text-xs text-muted-foreground">
        尚未填入志愿（0/40）
      </div>
    </div>
    <div class="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground">
      档位＝当年实际，参考位次＝前一年折算 ·
      <ACheckbox
        :checked="props.obeyAdjust"
        @update:checked="(v: any) => emit('update:obeyAdjust', !!v)"
      >
        服从调剂
      </ACheckbox>
    </div>
    <div
      v-for="(w, i) in warns"
      :key="i"
      class="mt-1.5 rounded-md border border-yellow-200 bg-yellow-50 px-2.5 py-1.5 text-xs text-yellow-600"
    >
      {{ w }}
    </div>
  </div>
</template>