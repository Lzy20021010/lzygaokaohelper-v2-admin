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
  <div v-if="props.favorites.length > 0" class="favorite-panel">
    <div class="fv-head">收藏（{{ props.favorites.length }}）· 反复比对用，保存时进 content.favorites</div>
    <div class="fv-row fv-row-head">
      <span>院校</span><span>专业</span><span>档位</span><span>参考位次</span><span>操作</span>
    </div>
    <div v-for="(f, i) in props.favorites" :key="f.admission_data_id ?? i" class="fv-row">
      <span :title="f.university?.name">{{ f.university?.name ?? '—' }}</span>
      <span :title="f.major?.name">{{ f.major?.name ?? '—' }}</span>
      <span>
        <ATag v-if="BAND_META[f.suggest_band ?? '']" :color="BAND_META[f.suggest_band ?? ''].color" class="fv-tag">
          {{ BAND_META[f.suggest_band ?? ''].text }}
        </ATag>
        <template v-else>—</template>
      </span>
      <span>{{ f.ref_rank ?? '—' }}</span>
      <span class="fv-ops">
        <AButton size="small" @click="emit('add-to-plan', f)">进志愿表</AButton>
        <AButton danger size="small" @click="emit('remove', i)">移除</AButton>
      </span>
    </div>
  </div>
</template>

<style scoped>
.favorite-panel {
  border: 1px solid var(--border, #f0f0f0);
  border-radius: 8px;
}

.fv-head {
  padding: 8px 12px;
  font-size: 12px;
  font-weight: 600;
  color: var(--muted-foreground, #666);
  background: var(--muted, #fafafa);
  border-radius: 8px 8px 0 0;
}

.fv-row {
  display: grid;
  grid-template-columns: 1.4fr 1.2fr 0.5fr 0.8fr 1.2fr;
  gap: 6px;
  align-items: center;
  padding: 4px 12px;
  font-size: 12px;
  border-bottom: 1px solid var(--border, #f5f5f5);
}

.fv-row-head {
  font-weight: 600;
}

.fv-ops {
  display: flex;
  gap: 4px;
}

.fv-tag {
  margin: 0;
  color: #fff;
}
</style>