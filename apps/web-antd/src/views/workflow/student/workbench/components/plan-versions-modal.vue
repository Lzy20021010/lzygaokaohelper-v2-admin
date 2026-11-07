<script setup lang="ts">
/**
 * A7-IMPL：方案版本/回滚弹窗。
 * 数据：GET /workflow/api/plans/{id}/snapshots/；回滚：POST .../rollback/（后端先把当前内容存档）。
 * 🔴 回滚必须二次确认（当前内容会自动存档为 rollback 快照，可再回滚找回）。
 */
import type { Plan, PlanSnapshot } from '#/api/workflow/plan';

import { ref, watch } from 'vue';

import {
  Button as AButton,
  Modal,
  Modal as AModal,
  Spin as ASpin,
  Tag as ATag,
  message,
} from 'ant-design-vue';

import { getPlanSnapshots, rollbackPlan } from '#/api/workflow/plan';

const props = defineProps<{ open: boolean; plan: null | Plan }>();
const emit = defineEmits<{ 'update:open': [value: boolean]; 'rolled-back': [] }>();

const snaps = ref<PlanSnapshot[]>([]);
const loading = ref(false);
const rollingId = ref<null | number>(null);

const REASON_TEXT: Record<string, string> = {
  edit: '修改前存档',
  rollback: '回滚前存档',
};

async function load() {
  if (props.plan == null) return;
  loading.value = true;
  try {
    snaps.value = await getPlanSnapshots(props.plan.id);
  } catch {
    snaps.value = [];
  } finally {
    loading.value = false;
  }
}

watch(
  () => [props.open, props.plan?.id],
  ([o]) => {
    if (o) void load();
  },
  { immediate: true },
);

/** UAT-E3：快照 created_at 为 UTC ISO 串，Date 解析后转本地时区；解析失败回退原文 */
function fmt(ts?: string) {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts.slice(0, 19).replace('T', ' ');
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function slotCount(s: PlanSnapshot) {
  return Array.isArray(s.content?.optimal_plan) ? s.content.optimal_plan.length : null;
}

function rollback(s: PlanSnapshot) {
  if (props.plan == null) return;
  Modal.confirm({
    title: '回滚确认',
    content: `将把方案内容恢复到 ${fmt(s.created_at)} 的版本。当前内容会先自动存档，可随时再次回滚找回。`,
    okText: '确认回滚',
    cancelText: '取消',
    async onOk() {
      rollingId.value = s.id;
      try {
        await rollbackPlan(props.plan!.id, s.id);
        message.success('已回滚');
        emit('rolled-back');
        await load();
      } catch {
        // 全局拦截器已弹错
      } finally {
        rollingId.value = null;
      }
    },
  });
}
</script>

<template>
  <AModal
    :open="props.open"
    :title="`版本历史 — #${props.plan?.id ?? ''} ${props.plan?.name ?? ''}`"
    :footer="null"
    width="640px"
    @update:open="(v: boolean) => emit('update:open', v)"
  >
    <ASpin :spinning="loading">
      <div v-if="snaps.length === 0 && !loading" class="py-8 text-center text-muted-foreground">
        暂无历史版本（每次保存修改前会自动存档）
      </div>
      <div
        v-for="s in snaps"
        :key="s.id"
        class="flex items-center gap-3 border-b border-dashed border-border py-2.5 last:border-b-0"
      >
        <ATag :color="s.reason === 'edit' ? 'blue' : 'orange'">
          {{ REASON_TEXT[s.reason] ?? s.reason }}
        </ATag>
        <span class="text-sm">{{ fmt(s.created_at) }}</span>
        <span v-if="slotCount(s) != null" class="text-sm text-muted-foreground">
          志愿 {{ slotCount(s) }} 条
        </span>
        <AButton class="ml-auto" size="small" :loading="rollingId === s.id" @click="rollback(s)">
          恢复到此版本
        </AButton>
      </div>
    </ASpin>
  </AModal>
</template>