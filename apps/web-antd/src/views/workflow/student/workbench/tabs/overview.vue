<script setup lang="ts">
import type { Student, StudentProfile } from '#/api/workflow/student';
import { BookOpenText, ClipboardCheck, SquareCheckBig, UserRoundPen } from '@vben/icons';

import { computed } from 'vue';

import { Button as AButton, Empty as AEmpty, Tag as ATag } from 'ant-design-vue';

import { getEnumLabel, RISK_TOLERANCE_OPTIONS } from '#/api/workflow/student';

interface StageItem {
  done: boolean;
  key: string;
  label: string;
}

const props = defineProps<{
  plans: any[];
  profile: null | StudentProfile;
  progress: any;
  stages: StageItem[];
  student: null | Student;
}>();

const emit = defineEmits<{
  (e: 'go-route', path: string): void;
  (e: 'go-tab', key: string): void;
}>();

const DASH = '—';
const fmt = (v: unknown) =>
  v === null || v === undefined || v === '' ? DASH : String(v);

const sid = computed(() => props.student?.id ?? 0);

// ===== A 画像 =====
const profileRows = computed(() => {
  const s = props.student;
  if (!s) return [];
  return [
    { k: '性别', v: s.gender === 'M' ? '男' : s.gender === 'F' ? '女' : DASH },
    { k: '生源地', v: fmt(s.origin_area) },
    { k: '毕业高中', v: fmt(s.high_school) },

  ];
});
const healthText = computed(() => (props.student?.health_restrictions || '').trim());

// ===== B 意向摘要 =====
const prefs = computed(() => props.profile?.preferences ?? null);
const majorTop3 = computed(() => {
  const arr = (prefs.value as any)?.major_preference ?? [];
  return [...arr]
    .sort((a: any, b: any) => (a?.pri ?? 99) - (b?.pri ?? 99))
    .slice(0, 3)
    .map((x: any) => (typeof x === 'string' ? x : (x?.name ?? '')))
    .filter(Boolean);
});
const regionTop3 = computed(() => {
  const arr = (prefs.value as any)?.region_preference ?? [];
  return [...arr]
    .sort((a: any, b: any) => (a?.pri ?? 99) - (b?.pri ?? 99))
    .slice(0, 3)
    .map((x: any) => [x?.prv, x?.cty].filter(Boolean).join(' '))
    .filter(Boolean);
});
const tuitionMax = computed(() => {
  const n = (prefs.value as any)?.constraint_req?.tuition_max;
  return typeof n === 'number' ? `¥${n.toLocaleString()} 以内` : DASH;
});
const riskTol = computed(() => {
  const v = (prefs.value as any)?.risk_tol;
  return v ? getEnumLabel(RISK_TOLERANCE_OPTIONS, v) : DASH;
});
const careerGoal = computed(() => fmt((prefs.value as any)?.career_goal));
const hasDemand = computed(
  () => majorTop3.value.length > 0 || regionTop3.value.length > 0,
);

// ===== C 阶段待办 =====
const nextStage = computed(() => props.stages.find((s) => !s.done) ?? null);
const NEXT_ACTION: Record<string, { label: string; tab?: string; route?: string }> = {
  delivery: { label: '去交付', tab: 'delivery' },
  demand: { label: '去量化', tab: 'demand' },
  draft: { label: '去生成方案', tab: 'plan' },
  enroll: { label: '补全建档', route: 'detail' },
  final: { label: '去定稿', tab: 'plan' },
  refine: { label: '去精修', tab: 'plan' },
};
const nextAction = computed(() =>
  nextStage.value ? NEXT_ACTION[nextStage.value.key] ?? { label: '去处理' } : null,
);
function runNext() {
  const a = nextAction.value;
  if (!a) return;
  if (a.tab) emit('go-tab', a.tab);
  else if (a.route) emit('go-route', `/workflow/students/${sid.value}/detail`);
}

// ===== D 方案列表 =====
const PLAN_TYPE: Record<string, string> = {
  AI: 'AI 初稿',
  CS: '咨询师方案',
  ST: '考生方案',
};
const planRows = computed(() =>
  (props.plans ?? []).map((p: any) => ({
    created: (p?.created_at ?? '').slice(0, 16).replace('T', ' '),
    final: p?.is_final === true,
    id: p?.id,
    name: p?.name || `方案 #${p?.id}`,
    type: PLAN_TYPE[p?.type] ?? (p?.type || DASH),
  })),
);
</script>

<template>
  <div class="space-y-6">
    <div class="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <!-- A 画像卡 -->
      <div class="rounded-lg border border-border bg-card p-6">
        <h2 class="mb-4 flex items-center text-base font-semibold">
          <UserRoundPen class="mr-2 size-4" />考生画像</h2>
        <div class="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
          <div v-for="r in profileRows" :key="r.k" class="min-w-0">
            <div class="text-sm text-muted-foreground">{{ r.k }}</div>
            <div class="truncate text-sm font-medium" :title="r.v">{{ r.v }}</div>
          </div>
        </div>
        <div
          v-if="healthText"
          class="mt-3 rounded border border-warning/40 bg-warning/10 px-3 py-2 text-sm"
        >
          <span class="font-medium">体检受限：</span>{{ healthText }}
        </div>
      </div>

      <!-- B 意向摘要卡 -->
      <div class="rounded-lg border border-border bg-card p-6">
        <h2 class="mb-4 flex items-center text-base font-semibold">
          <BookOpenText class="mr-2 size-4" />意向摘要</h2>
        <template v-if="hasDemand">
          <div class="mb-4">
            <div class="mb-1 text-sm text-muted-foreground">专业偏好 Top3</div>
            <div class="flex flex-wrap gap-2">
              <ATag v-for="m in majorTop3" :key="m" color="blue">{{ m }}</ATag>
              <span v-if="majorTop3.length === 0" class="text-sm">{{ DASH }}</span>
            </div>
          </div>
          <div class="mb-4">
            <div class="mb-1 text-sm text-muted-foreground">地域偏好 Top3</div>
            <div class="flex flex-wrap gap-2">
              <ATag v-for="r in regionTop3" :key="r">{{ r }}</ATag>
              <span v-if="regionTop3.length === 0" class="text-sm">{{ DASH }}</span>
            </div>
          </div>
          <div class="grid grid-cols-3 gap-x-4 gap-y-2">
            <div>
              <div class="text-sm text-muted-foreground">学费上限</div>
              <div class="text-sm font-medium">{{ tuitionMax }}</div>
            </div>
            <div>
              <div class="text-sm text-muted-foreground">风险偏好</div>
              <div class="text-sm font-medium">{{ riskTol }}</div>
            </div>
            <div>
              <div class="text-sm text-muted-foreground">职业目标</div>
              <div class="truncate text-sm font-medium" :title="careerGoal">
                {{ careerGoal }}
              </div>
            </div>
          </div>
        </template>
        <div v-else class="flex flex-col items-center gap-3 py-6">
          <AEmpty :image="AEmpty.PRESENTED_IMAGE_SIMPLE" description="尚未做需求量化" />
          <AButton type="primary" @click="emit('go-tab', 'demand')">去量化</AButton>
        </div>
      </div>

      <!-- C 阶段待办 -->
      <div class="rounded-lg border border-border bg-card p-6">
        <h2 class="mb-4 flex items-center text-base font-semibold">
          <ClipboardCheck class="mr-2 size-4" />当前待办</h2>
        <template v-if="nextStage">
          <div class="flex items-center gap-3">
            <ATag color="orange">待完成</ATag>
            <span class="text-sm">
              下一阶段：<b>{{ nextStage.label }}</b>
            </span>
            <AButton
              v-if="nextAction"
              class="ml-auto"
              size="small"
              type="primary"
              @click="runNext"
            >
              {{ nextAction.label }}
            </AButton>
          </div>
        </template>
        <div v-else class="flex items-center gap-3">
          <ATag color="green">已完成</ATag>
          <span class="text-sm">六阶段已全部完成</span>
          <AButton class="ml-auto" size="small" @click="emit('go-tab', 'delivery')">
            去交付
          </AButton>
        </div>
        <div class="mt-3 text-sm text-muted-foreground">
          🔒 阶段状态由咨询师在「服务进度」页推进，工作台内动作不会自动改状态。
        </div>
      </div>

      <!-- D 方案版本 -->
      <div class="rounded-lg border border-border bg-card p-6">
        <div class="mb-4 flex items-center">
          <h2 class="flex items-center text-base font-semibold">
          <SquareCheckBig class="mr-2 size-4" />方案版本</h2>
          <div class="ml-auto flex gap-2">
            <AButton size="small" @click="emit('go-route', `/workflow/students/${sid}/orders`)">
              订单管理
            </AButton>
            <AButton size="small" @click="emit('go-route', `/workflow/students/${sid}/progress`)">
              服务进度
            </AButton>
          </div>
        </div>
        <div v-if="planRows.length > 0" class="overflow-hidden rounded border border-border">
          <table class="w-full text-sm">
            <thead>
              <tr class="bg-muted text-left text-sm text-muted-foreground">
                <th class="px-3 py-2 font-medium">方案名</th>
                <th class="px-3 py-2 font-medium">类型</th>
                <th class="px-3 py-2 font-medium">创建时间</th>
                <th class="px-3 py-2 font-medium">状态</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="p in planRows"
                :key="p.id"
                class="border-t border-border hover:bg-muted"
              >
                <td class="px-3 py-2 font-medium">{{ p.name }}</td>
                <td class="px-3 py-2">{{ p.type }}</td>
                <td class="px-3 py-2 tabular-nums text-muted-foreground">{{ p.created || DASH }}</td>
                <td class="px-3 py-2">
                  <ATag v-if="p.final" color="green">终稿</ATag>
                  <span v-else class="text-muted-foreground">草稿</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-else class="flex flex-col items-center gap-3 py-6">
          <AEmpty :image="AEmpty.PRESENTED_IMAGE_SIMPLE" description="还没有方案" />
          <AButton type="primary" @click="emit('go-tab', 'plan')">去生成</AButton>
        </div>
      </div>
    </div>
  </div>
</template>