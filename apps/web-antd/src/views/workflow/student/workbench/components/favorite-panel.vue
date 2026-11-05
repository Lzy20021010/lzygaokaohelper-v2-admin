<script setup lang="ts">
/**
 * FE-W4 · 收藏面板：候选池「加入」之外的第二入口产物。
 * 显示 院校 / 专业 / 档位 / 参考位次；支持移除与「进志愿表」（去重与上限由父级把关）。
 */
import type { RankRecommendItem } from '#/api/core_data/rank-recommend';

import { Button as AButton, Tag as ATag } from 'ant-design-vue';

const props = defineProps<{ favorites: RankRecommendItem[] }>();

const emit = defineEmits<{
  (e: 'add-to-plan', item: RankRecommendItem): void;
  (e: 'remove', index: number): void;
}>();

const BAND_META: Record<string, { color: string; text: string }> = {
  pillow: { color: '#8B8B94', text: '垫' },
  rush: { color: '#FF4D4F', text: '冲' },
  safe: { color: '#2BA471', text: '保' },
  stable: { color: '#006BE6', text: '稳' },
};
</script>

<template>
  <div v-if="props.favorites.length > 0" class="rounded-lg border border-border">
    <div class="rounded-t-lg bg-muted px-3 py-2 text-sm font-semibold text-muted-foreground">
      收藏（{{ props.favorites.length }}）· 反复比对用，保存时进 content.favorites
    </div>
    <div
      class="grid grid-cols-[1.4fr_1.2fr_0.5fr_0.8fr_1.2fr] items-center gap-1.5 border-b border-border bg-muted px-3 py-1 text-sm font-semibold"
    >
      <span>院校</span><span>专业</span><span>档位</span><span>参考位次</span><span>操作</span>
    </div>
    <div
      v-for="(f, i) in props.favorites"
      :key="f.admission_data_id ?? i"
      class="grid grid-cols-[1.4fr_1.2fr_0.5fr_0.8fr_1.2fr] items-center gap-1.5 border-b border-border px-3 py-1 text-sm"
    >
      <span :title="f.university?.name">{{ f.university?.name ?? '—' }}</span>
      <span :title="f.major?.name">{{ f.major?.name ?? '—' }}</span>
      <span>
        <ATag
          v-if="BAND_META[f.suggest_band ?? '']"
          :color="BAND_META[f.suggest_band ?? ''].color"
          class="m-0 text-white"
        >
          {{ BAND_META[f.suggest_band ?? ''].text }}
        </ATag>
        <template v-else>—</template>
      </span>
      <span>{{ f.ref_rank ?? '—' }}</span>
      <span class="flex gap-1">
        <AButton size="small" @click="emit('add-to-plan', f)">进志愿表</AButton>
        <AButton danger size="small" @click="emit('remove', i)">移除</AButton>
      </span>
    </div>
  </div>
</template>