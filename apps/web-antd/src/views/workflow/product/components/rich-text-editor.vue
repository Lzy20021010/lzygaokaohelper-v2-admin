<script setup lang="ts">
/**
 * 轻量富文本编辑器（产品服务内容录入）
 *
 * 立项 00_项目管理/产品管理立项_20261116_v1.md §5.4：
 *   本仓无第三方编辑器依赖、且不为此装包 ⇒ 用 contenteditable 实现最小可用富文本，
 *   v-model 绑定 HTML 字符串。对外只有 modelValue / placeholder 两个 prop，
 *   将来若换成完整编辑器，只改本文件内部，调用方与已存数据格式（HTML）都不受影响。
 */
import { onMounted, ref, watch } from 'vue';

import { Button as AButton } from 'ant-design-vue';

const props = withDefaults(
  defineProps<{
    modelValue?: string;
    placeholder?: string;
  }>(),
  {
    modelValue: '',
    placeholder: '请输入服务内容',
  },
);

const emit = defineEmits<{ 'update:modelValue': [string] }>();

const editorRef = ref<HTMLDivElement>();
/** 空态：用于显示占位文案（contenteditable 没有原生 placeholder） */
const isEmpty = ref(true);

onMounted(() => {
  const el = editorRef.value;
  if (el) {
    el.innerHTML = props.modelValue || '';
    isEmpty.value = !el.textContent?.trim();
  }
});

// 外部值变化 → 同步进 DOM。只在内容确实不同、且编辑器未聚焦时写，
// 否则每次输入都会重置光标到开头。
watch(
  () => props.modelValue,
  (val = '') => {
    const el = editorRef.value;
    if (!el) return;
    if (el.innerHTML !== val && document.activeElement !== el) {
      el.innerHTML = val;
      isEmpty.value = !el.textContent?.trim();
    }
  },
);

/** DOM → v-model（空标签归一为 ''，避免把 `<br>` 当成有内容） */
function sync() {
  const el = editorRef.value;
  if (!el) return;
  const html = el.innerHTML || '';
  const blank = !el.textContent?.trim();
  isEmpty.value = blank;
  emit('update:modelValue', blank ? '' : html);
}

/** 执行编辑命令（工具栏按钮统一走这里） */
function exec(command: string) {
  const el = editorRef.value;
  if (!el) return;
  el.focus();
  document.execCommand(command, false);
  sync();
}
</script>

<template>
  <div class="rounded-md border border-border bg-card">
    <!-- 工具栏：mousedown.prevent 阻止失焦，否则命令作用不到选区 -->
    <div
      class="flex flex-wrap items-center gap-1 border-b border-border px-2 py-1"
    >
      <AButton size="small" type="text" @mousedown.prevent="exec('bold')">
        <span class="font-bold">B</span>
      </AButton>
      <AButton size="small" type="text" @mousedown.prevent="exec('italic')">
        <span class="italic">I</span>
      </AButton>
      <AButton size="small" type="text" @mousedown.prevent="exec('underline')">
        <span class="underline">U</span>
      </AButton>
      <AButton
        size="small"
        type="text"
        @mousedown.prevent="exec('insertUnorderedList')"
      >
        项目符号
      </AButton>
      <AButton
        size="small"
        type="text"
        @mousedown.prevent="exec('insertOrderedList')"
      >
        编号
      </AButton>
      <AButton
        size="small"
        type="text"
        @mousedown.prevent="exec('removeFormat')"
      >
        清除格式
      </AButton>
    </div>
    <div class="relative">
      <div
        ref="editorRef"
        class="min-h-[120px] w-full px-3 py-2 text-sm outline-none [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"
        contenteditable="true"
        @input="sync"
        @blur="sync"
      ></div>
      <span
        v-if="isEmpty"
        class="pointer-events-none absolute left-3 top-2 text-sm text-muted-foreground"
      >
        {{ placeholder }}
      </span>
    </div>
  </div>
</template>
