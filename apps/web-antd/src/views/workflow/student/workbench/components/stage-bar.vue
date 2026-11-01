<script setup lang="ts">
interface StageItem {
  done: boolean;
  key: string;
  label: string;
}

// 🔴 只读进度条：本组件不响应任何点击、不发任何请求；
// 禁止由 Tab 完成动作自动 PATCH 服务进度状态（红线，沿用现约束）。
defineProps<{ stages: StageItem[] }>();
</script>

<template>
  <div class="stage-bar" aria-label="六阶段进度（只读）" role="list">
    <div
      v-for="(s, i) in stages"
      :key="s.key"
      class="stage-item"
      role="listitem"
    >
      <div class="stage-track">
        <span class="stage-dot" :class="{ 'is-done': s.done }">
          {{ s.done ? '✓' : i + 1 }}
        </span>
        <span
          v-if="i < stages.length - 1"
          class="stage-link"
          :class="{ 'is-done': s.done }"
        ></span>
      </div>
      <div class="stage-label" :class="{ 'is-done': s.done }">
        {{ s.label }}
      </div>
    </div>
  </div>
</template>

<style scoped>
.stage-bar {
  display: flex;
  gap: 4px;
  align-items: flex-start;
  justify-content: center;
  padding: 4px 8px;
}

.stage-item {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 72px;
}

.stage-track {
  display: flex;
  align-items: center;
}

.stage-dot {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  font-size: 12px;
  color: var(--muted-foreground, #999);
  background: var(--muted, #f5f5f5);
  border: 1px solid var(--border, #d9d9d9);
  border-radius: 50%;
}

.stage-dot.is-done {
  color: #fff;
  background: var(--primary, #1677ff);
  border-color: var(--primary, #1677ff);
}

.stage-link {
  flex: 1;
  height: 2px;
  background: var(--border, #d9d9d9);
}

.stage-link.is-done {
  background: var(--primary, #1677ff);
}

.stage-label {
  margin-top: 4px;
  font-size: 12px;
  color: var(--muted-foreground, #999);
  text-align: center;
}

.stage-label.is-done {
  color: var(--primary, #1677ff);
}
</style>