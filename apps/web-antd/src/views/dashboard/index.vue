<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import dayjs from 'dayjs';
import { Page } from '@vben/common-ui';
import { useUserStore } from '@vben/stores';

import { getDashboardSummary, type DashboardSummary } from '#/api/dashboard';
import { getDisplayName } from '#/utils/user-profile';

const userStore = useUserStore();
const router = useRouter();

// ===== 问候区 =====
const hour = new Date().getHours();
function greetingText(): string {
  if (hour < 6) return '凌晨好';
  if (hour < 9) return '早上好';
  if (hour < 12) return '上午好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}
const today = dayjs().format('YYYY-MM-DD');
const username = computed(() => getDisplayName(userStore));

// ===== 汇总数据 =====
const summary = ref<DashboardSummary | null>(null);

onMounted(async () => {
  try {
    summary.value = await getDashboardSummary();
  } catch {
    summary.value = null;
  }
});

const isAvailable = computed(() => summary.value?.available === true);

const stageOverview = computed(() =>
  isAvailable.value ? (summary.value?.stage_overview ?? []) : [],
);
const students = computed(() =>
  isAvailable.value ? (summary.value?.students ?? []) : [],
);
const revenue = computed(() =>
  isAvailable.value ? (summary.value?.revenue ?? null) : null,
);
const admissions = computed(() =>
  isAvailable.value ? (summary.value?.admissions ?? []) : [],
);
const recentPlans = computed(() =>
  isAvailable.value ? (summary.value?.recent_plans ?? []) : [],
);

const revenueItems = computed(() => {
  const r = revenue.value;
  return r
    ? [
        { label: '服务订单', value: r.order_count },
        { label: '已付清', value: r.paid_order_count },
        { label: '收款笔数', value: r.income_count },
        { label: '退款笔数', value: r.refund_count },
      ]
    : [];
});

// ===== 信息条 =====
const CANDIDATE_TYPE_MAP: Record<string, string> = {
  GS: '面向高中生类',
  LS: '历史组',
  WL: '物理组',
};
const SUBJECT_MAP: Record<string, string> = {
  BI: '生物',
  CH: '化学',
  GE: '地理',
  PO: '政治',
};

interface StudentInfoRow {
  admission_year: number | null;
  exam_type: string;
  candidate_type: string | null;
  optional_subjects: string | null;
  score: string | null;
  rank: string | null;
  manual_eq_score: string | null;
  consultant_name: string | null;
}

function fmt(v: unknown): string {
  return v === null || v === undefined || v === '' ? '—' : String(v);
}
function fmtText(v: string | null | undefined): string {
  return v ? v : '—';
}
function fmtDate(v: string | null | undefined): string {
  return v ? v.slice(0, 10) : '—';
}
function examTypeLabel(v: string): string {
  if (v === 'GK') return '普通高考';
  if (v === 'VE') return '高职分类';
  return '—';
}
function planTypeLabel(v: string): string {
  if (v === 'CS') return '咨询方案';
  if (v === 'SD') return '自主方案';
  return '—';
}
function candidateTypeLabel(v: string | null): string {
  if (!v) return '—';
  return CANDIDATE_TYPE_MAP[v] ?? '—';
}
function optionalSubjectsText(raw: string | null): string {
  if (!raw) return '—';
  const text = raw
    .split(/,\s*/)
    .filter((c) => c.trim())
    .map((c) => SUBJECT_MAP[c.trim()] || c.trim())
    .join('、');
  return text || '—';
}
function studentInfoItems(row: StudentInfoRow): Array<{ k: string; v: string }> {
  const isVe = row.exam_type === 'VE';
  const list: Array<{ k: string; v: string }> = [
    { k: '届次', v: fmt(row.admission_year) },
    { k: '考生类别', v: candidateTypeLabel(row.candidate_type) },
    ...(isVe
      ? []
      : [{ k: '再选科目', v: optionalSubjectsText(row.optional_subjects) }]),
    { k: '分数', v: fmt(row.score) },
    { k: '位次', v: fmt(row.rank) },
  ];
  if (row.exam_type === 'VE' && row.candidate_type === 'GS') {
    list.push({ k: '等位分', v: fmt(row.manual_eq_score) });
  }
  list.push({ k: '咨询师', v: row.consultant_name || '—' });
  return list;
}

function openStudent(id: number) {
  router.push(`/workflow/students/${id}/workbench`).catch(() => undefined);
}
</script>

<template>
  <Page content-class="p-6">
    <!-- 问候区 -->
    <div class="rounded-lg border border-border bg-card p-5">
      <p class="text-base font-semibold">
        {{ greetingText() }}，{{ username }} · 今天是 {{ today }}
      </p>
    </div>

    <!-- 服务阶段：建档、付费、需求、初稿、终稿、交付、录取、已完成 -->
    <section v-if="stageOverview.length" class="mt-6">
      <h2 class="mb-3 text-base font-semibold">服务阶段概览</h2>
      <div class="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-8">
        <div
          v-for="s in stageOverview"
          :key="s.key"
          class="rounded-lg border border-border bg-card p-3"
        >
          <div class="text-xl font-semibold tabular-nums">
            {{ fmt(s.count) }}
          </div>
          <div class="mt-1 text-xs text-muted-foreground">{{ s.label }}</div>
        </div>
      </div>
    </section>

    <!-- 考生服务进度 -->
    <section v-if="students.length" class="mt-6">
      <h2 class="mb-3 text-base font-semibold">考生服务进度</h2>
      <div class="space-y-3">
        <button
          v-for="s in students"
          :key="s.id"
          type="button"
          class="w-full rounded-lg border border-border bg-card p-4 text-left transition-colors hover:border-primary/40"
          @click="openStudent(s.id)"
        >
          <div class="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div class="flex items-center gap-2">
              <span class="text-sm font-medium">{{ fmtText(s.name) }}</span>
              <span
                class="rounded border border-border px-1.5 py-0.5 text-xs text-muted-foreground"
              >
                {{ examTypeLabel(s.exam_type) }}
              </span>
            </div>
            <div class="flex flex-wrap items-center gap-3">
              <div class="flex items-center gap-1">
                <template v-for="(st, si) in s.stages" :key="st.key">
                  <span
                    class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs"
                    :class="
                      st.done
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-muted text-muted-foreground'
                    "
                  >
                    {{ st.done ? '✓' : si + 1 }}
                  </span>
                  <span
                    v-if="si < s.stages.length - 1"
                    class="h-0.5 w-3"
                    :class="st.done ? 'bg-primary' : 'bg-border'"
                  ></span>
                </template>
              </div>
              <span v-if="s.next_label" class="text-xs text-muted-foreground">
                下一步：{{ s.next_label }}
              </span>
            </div>
          </div>
          <div class="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
            <div
              v-for="it in studentInfoItems(s)"
              :key="it.k"
              class="flex flex-col leading-tight whitespace-nowrap"
            >
              <span class="text-xs text-muted-foreground">{{ it.k }}</span>
              <span class="text-sm font-semibold tabular-nums">{{ it.v }}</span>
            </div>
          </div>
        </button>
      </div>
    </section>

    <!-- 回款与服务订单 -->
    <section v-if="revenue" class="mt-6">
      <h2 class="mb-3 text-base font-semibold">回款与服务订单</h2>
      <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div
          v-for="r in revenueItems"
          :key="r.label"
          class="rounded-lg border border-border bg-card p-4"
        >
          <div class="text-sm text-muted-foreground">{{ r.label }}</div>
          <div class="mt-1 text-xl font-semibold tabular-nums">
            {{ fmt(r.value) }}
          </div>
        </div>
      </div>
    </section>

    <!-- 录取成果 -->
    <section v-if="admissions.length" class="mt-6">
      <h2 class="mb-3 text-base font-semibold">录取成果</h2>
      <div class="space-y-3">
        <button
          v-for="(a, i) in admissions"
          :key="`${a.student_id}-${i}`"
          type="button"
          class="w-full rounded-lg border border-border bg-card p-4 text-left transition-colors hover:border-primary/40"
          @click="openStudent(a.student_id)"
        >
          <div class="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
            <span class="text-sm font-medium">{{ fmtText(a.student_name) }}</span>
            <span class="text-sm text-muted-foreground">
              {{ fmtText(a.school) }} · {{ fmtText(a.major) }}
            </span>
          </div>
          <div class="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
            <div
              v-for="it in studentInfoItems(a)"
              :key="it.k"
              class="flex flex-col leading-tight whitespace-nowrap"
            >
              <span class="text-xs text-muted-foreground">{{ it.k }}</span>
              <span class="text-sm font-semibold tabular-nums">{{ it.v }}</span>
            </div>
          </div>
        </button>
      </div>
    </section>

    <!-- 最近方案 -->
    <section v-if="recentPlans.length" class="mt-6">
      <h2 class="mb-3 text-base font-semibold">最近方案</h2>
      <div class="space-y-3">
        <button
          v-for="p in recentPlans"
          :key="p.id"
          type="button"
          class="w-full rounded-lg border border-border bg-card p-4 text-left transition-colors hover:border-primary/40"
          @click="openStudent(p.student_id)"
        >
          <div class="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-sm font-medium">{{ fmtText(p.student_name) }}</span>
              <span class="text-sm font-medium">{{ fmtText(p.name) }}</span>
              <span class="text-sm text-muted-foreground">
                {{ planTypeLabel(p.type) }}
              </span>
              <span
                v-if="p.is_final"
                class="rounded border border-primary/40 px-1.5 py-0.5 text-xs text-primary"
              >
                终稿
              </span>
              <span
                v-if="p.exported"
                class="rounded border border-border px-1.5 py-0.5 text-xs text-muted-foreground"
              >
                已交付
              </span>
            </div>
            <span class="text-xs text-muted-foreground">
              {{ fmtDate(p.updated_at) }}
            </span>
          </div>
          <div class="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
            <div
              v-for="it in studentInfoItems(p)"
              :key="it.k"
              class="flex flex-col leading-tight whitespace-nowrap"
            >
              <span class="text-xs text-muted-foreground">{{ it.k }}</span>
              <span class="text-sm font-semibold tabular-nums">{{ it.v }}</span>
            </div>
          </div>
        </button>
      </div>
    </section>
  </Page>
</template>
