<script setup lang="ts">
/**
 * FE-W3 · 底部梯度统计：四档比例条 + 计数 + 偏离黄条（提示不阻断）
 * 配色按词：冲 #FF4D4F / 稳 #006BE6 / 保 #2BA471 / 垫 #8B8B94
 * 推荐区间基准（按 40 个志愿标定）：冲 25%~30% → 10~12 个；稳 30%~40% → 12~16；保 25%~35% → 10~14；垫 5%~10% → 2~4
 * 上限非 40（如 VE 30）时四档区间按 limit/40 等比缩放并取整；limit=40 时系数为 1，与旧版行为一致
 */
import { computed } from 'vue';


const props = defineProps<{
  counts: { pillow: number; rush: number; safe: number; stable: number };
  /** 志愿上限（GK 40 / VE 30），缺省按 40 处理 */
  limit?: number;
}>();

/** 上限兜底：未传或非法值一律回 40，与旧版行为一致 */
const slotLimit = computed(() =>
  props.limit && props.limit > 0 ? props.limit : 40,
);


/** 基准区间按 40 个志愿标定；其余上限等比缩放 */
const BASE_BANDS = [
  { color: '#FF4D4F', hi: 12, key: 'rush' as const, lo: 10, label: '冲' },
  { color: '#006BE6', hi: 16, key: 'stable' as const, lo: 12, label: '稳' },
  { color: '#2BA471', hi: 14, key: 'safe' as const, lo: 10, label: '保' },
  { color: '#8B8B94', hi: 4, key: 'pillow' as const, lo: 2, label: '垫' },
];

/** limit=40 时系数 1.0，取整后与基准逐字相同，GK 行为不变 */
const BANDS = computed(() => {
  const k = slotLimit.value / 40;
  return BASE_BANDS.map((b) => ({
    ...b,
    hi: Math.max(1, Math.round(b.hi * k)),
    lo: Math.max(1, Math.round(b.lo * k)),
  }));
});

const total = computed(() =>
  BANDS.value.reduce((s, b) => s + (props.counts[b.key] ?? 0), 0),
);

const warns = computed(() => {
  if (total.value === 0) return [];
  const out: string[] = [];
  for (const b of BANDS.value) {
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
      <div v-else class="flex items-center px-3 text-sm text-muted-foreground">
        尚未填入志愿（0/{{ slotLimit }}）
      </div>
    </div>
    <div
      v-for="(w, i) in warns"
      :key="i"
      class="mt-1.5 rounded-md border border-warning/40 bg-warning/10 px-2.5 py-1.5 text-sm text-warning"
    >
      {{ w }}
    </div>
  </div>
</template>