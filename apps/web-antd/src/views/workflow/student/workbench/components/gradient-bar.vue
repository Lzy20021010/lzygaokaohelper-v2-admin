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
  <div class="gradient-bar">
    <div class="gb-track">
      <template v-if="total > 0">
        <div
          v-for="b in BANDS"
          v-show="props.counts[b.key] > 0"
          :key="b.key"
          class="gb-seg"
          :style="{
            width: `${(props.counts[b.key] / total) * 100}%`,
            background: b.color,
          }"
        >
          {{ b.label }} {{ props.counts[b.key] }}
        </div>
      </template>
      <div v-else class="gb-empty">尚未填入志愿（0/40）</div>
    </div>
    <div class="gb-legend">
      档位＝当年实际，参考位次＝前一年折算 ·
      <ACheckbox
        :checked="props.obeyAdjust"
        @update:checked="(v: any) => emit('update:obeyAdjust', !!v)"
      >
        服从调剂
      </ACheckbox>
    </div>
    <div v-for="(w, i) in warns" :key="i" class="gb-warn">{{ w }}</div>
  </div>
</template>

<style scoped>
.gradient-bar {
  margin-top: 12px;
}

.gb-track {
  display: flex;
  height: 22px;
  overflow: hidden;
  background: var(--muted, #f5f5f5);
  border-radius: 6px;
}

.gb-seg {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 28px;
  font-size: 12px;
  color: #fff;
}

.gb-empty {
  display: flex;
  align-items: center;
  padding: 0 12px;
  font-size: 12px;
  color: var(--muted-foreground, #999);
}

.gb-legend {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-top: 6px;
  font-size: 12px;
  color: var(--muted-foreground, #888);
}

.gb-warn {
  margin-top: 6px;
  padding: 6px 10px;
  font-size: 12px;
  color: #d48806;
  background: #fffbe6;
  border: 1px solid #ffe58f;
  border-radius: 6px;
}
</style>