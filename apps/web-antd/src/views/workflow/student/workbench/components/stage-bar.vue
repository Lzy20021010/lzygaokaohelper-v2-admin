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
  <div class="flex items-start" aria-label="六阶段进度（只读）" role="list">
    <div
      v-for="(s, i) in stages"
      :key="s.key"
      class="flex min-w-[72px] flex-1 flex-col"
      role="listitem"
    >
      <div class="flex items-center">
        <span
          class="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border text-xs"
          :class="
            s.done
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-border bg-muted text-muted-foreground'
          "
        >
          {{ s.done ? '✓' : i + 1 }}
        </span>
        <span
          v-if="i < stages.length - 1"
          class="h-0.5 flex-1"
          :class="s.done ? 'bg-primary' : 'bg-border'"
        ></span>
      </div>
      <div
        class="mt-1 text-center text-xs"
        :class="s.done ? 'text-primary' : 'text-muted-foreground'"
      >
        {{ s.label }}
      </div>
    </div>
  </div>
</template>