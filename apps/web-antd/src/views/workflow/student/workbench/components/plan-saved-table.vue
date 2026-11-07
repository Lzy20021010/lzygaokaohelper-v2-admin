<script setup lang="ts">
/**
 * A7-IMPL · 已存方案表格（UAT-R5 方案表格化）。
 * 数据只读 props.plans，组件内零请求；六动作全部 emit 给方案 Tab 复用既有处理函数。
 */
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { Plan, PlanType } from '#/api/workflow/plan';

import { watch } from 'vue';

import { CircleX, Copy, Eye, Pin, RotateCw } from '@vben/icons';

import {
  Button as AButton,
  Popconfirm as APopconfirm,
  Tag as ATag,
} from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';

const props = defineProps<{ plans: Plan[] }>();

const emit = defineEmits<{
  (e: 'edit', plan: Plan): void;
  (e: 'copy', plan: Plan): void;
  (e: 'final', plan: Plan): void;
  (e: 'remove', plan: Plan): void;
  (e: 'versions', plan: Plan): void;
  (e: 'view', plan: Plan): void;
}>();

// ===== 类型着色 / 中文（兜底：CS 后端 type_display 为「高考咨询师方案」，列宽用短标签）=====
const TYPE_COLORS: Record<PlanType, string> = {
  AI: 'purple',
  CS: 'blue',
  SD: 'green',
};
const TYPE_LABELS: Record<PlanType, string> = {
  AI: 'AI生成方案',
  CS: '咨询师方案',
  SD: '考生最终方案',
};

/** 创建时间：ISO → 本地可读（YYYY-MM-DD HH:mm） */
function formatTime(value: null | string | undefined) {
  if (!value) return '-';
  return value.replace('T', ' ').slice(0, 16);
}

// ===== 表格（只读本地数据，无数据代理；分页器须显式 `enabled: false`）=====
const gridOptions: VxeTableGridOptions<Plan> = {
  border: true,
  columns: [
    {
      field: 'name',
      minWidth: 180,
      showOverflow: 'tooltip',
      title: '方案名称',
    },
    { field: 'type', slots: { default: 'type' }, title: '类型', width: 110 },
    {
      field: 'is_final',
      slots: { default: 'isFinal' },
      title: '终稿状态',
      width: 100,
    },
    {
      field: 'created_at',
      slots: { default: 'createdAt' },
      title: '创建时间',
      width: 150,
    },
    {
      field: 'action',
      fixed: 'right',
      slots: { default: 'action' },
      title: '操作',
      width: 500,
    },
  ],
  data: [],
  emptyText: '暂无方案，保存草稿后将出现在这里',
  minHeight: 200,
  pagerConfig: { enabled: false },
  rowConfig: { keyField: 'id' },
};

const [Grid, gridApi] = useVbenVxeGrid({ gridOptions });

watch(
  () => props.plans,
  (list) => gridApi.setGridOptions({ data: [...(list ?? [])] }),
  { deep: true, immediate: true },
);
</script>

<template>
  <Grid>
    <template #type="{ row }">
      <ATag :color="TYPE_COLORS[(row as Plan).type]">
        {{ TYPE_LABELS[(row as Plan).type] }}
      </ATag>
    </template>
    <template #isFinal="{ row }">
      <ATag v-if="(row as Plan).is_final" color="green">终稿</ATag>
      <span v-else class="text-muted-foreground">—</span>
    </template>
    <template #createdAt="{ row }">
      {{ formatTime((row as Plan).created_at) }}
    </template>
    <!-- 行操作：查看 / 编辑（仅 CS/SD）/ 版本回滚 / 复制CS（仅 AI）/ 设终稿（非终稿）/ 删除（二次确认） -->
    <template #action="{ row }">
      <div class="flex flex-wrap items-center gap-2">
        <AButton size="small" type="primary" @click="emit('view', row as Plan)">
          <Eye :size="14" />
          查看
        </AButton>
        <AButton
          v-if="(row as Plan).type !== 'AI'"
          size="small"
          @click="emit('edit', row as Plan)"
        >
          编辑
        </AButton>
        <AButton size="small" @click="emit('versions', row as Plan)">
          <RotateCw :size="14" />
          版本回滚
        </AButton>
        <AButton
          v-if="(row as Plan).type === 'AI'"
          size="small"
          @click="emit('copy', row as Plan)"
        >
          <Copy :size="14" />
          复制CS
        </AButton>
        <APopconfirm
          v-if="!(row as Plan).is_final"
          cancel-text="取消"
          ok-text="确定"
          placement="topRight"
          title="设为终稿"
          @confirm="emit('final', row as Plan)"
        >
          <template #description>
            确定将方案「{{ (row as Plan).name }}」设为终稿？
          </template>
          <AButton size="small">
            <Pin :size="14" />
            设终稿
          </AButton>
        </APopconfirm>
        <APopconfirm
          cancel-text="取消"
          ok-text="删除"
          placement="topRight"
          title="删除方案"
          @confirm="emit('remove', row as Plan)"
        >
          <template #description>
            确定删除方案「{{
              (row as Plan).name
            }}」？删除后不可恢复（历史快照一并删除）。
          </template>
          <AButton danger size="small">
            <CircleX :size="14" />
            删除
          </AButton>
        </APopconfirm>
      </div>
    </template>
  </Grid>
</template>
