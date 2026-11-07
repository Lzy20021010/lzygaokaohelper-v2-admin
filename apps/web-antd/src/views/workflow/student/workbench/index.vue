<script setup lang="ts">
import type { Plan } from '#/api/workflow/plan';
import type { ProgressStatus, StudentProgress } from '#/api/workflow/progress';
import type { Student, StudentProfile } from '#/api/workflow/student';

import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';
import { ArrowLeft } from '@vben/icons';

import {
  Button as AButton,
  Empty as AEmpty,
  Spin as ASpin,
  TabPane as ATabPane,
  Tabs as ATabs,
  Tag as ATag,
} from 'ant-design-vue';

import { getStudentPlans } from '#/api/workflow/plan';
import { getStudentProgress } from '#/api/workflow/progress';
import { getStudentDetail, getStudentProfile } from '#/api/workflow/student';
import { unwrap } from '#/api/workflow/unwrap';

import { STATUS_LABELS } from '../../progress/status';
import ProfileCard from './components/profile-card.vue';
import StageBar from './components/stage-bar.vue';
import DemandTab from './tabs/demand.vue';
import OverviewTab from './tabs/overview.vue';
import PlanTab from './tabs/plan.vue';
import DeliveryTab from './tabs/delivery.vue';
import ReportTab from './tabs/report.vue';

interface StageItem {
  done: boolean;
  key: string;
  label: string;
}

/** 已交付状态集合（FI=方案终稿 / CO=已完成 / AR=已归档） */
const DELIVERED_STATUSES: ProgressStatus[] = ['AR', 'CO', 'FI'];

const route = useRoute();
const router = useRouter();
const studentId = computed(() => Number(route.params.studentId));

const loading = ref(false);
const student = ref<null | Student>(null);
const profile = ref<null | StudentProfile>(null);
const plans = ref<Plan[]>([]);
const progress = ref<null | StudentProgress>(null);

const activeTab = ref('overview');

/**
 * 顶部四接口一次并发（Promise.all，禁止串行瀑布）。
 * 🔴 profile/progress 在记录不存在时返回 null/404（request.ts 已列入静默白名单），
 *    逐个 catch 兜底，不得报错、不得中断其它数据与 Tab 渲染，页面内禁止叠 message.error。
 */
async function loadAll() {
  loading.value = true;
  try {
    const [detail, prof, planList, prog] = await Promise.all([
      getStudentDetail(studentId.value)
        .then((res: any) => unwrap<Student>(res))
        .catch(() => null),
      getStudentProfile(studentId.value).catch(() => null),
      getStudentPlans(studentId.value).catch(() => []),
      getStudentProgress(studentId.value).catch(() => null),
    ]);
    student.value = detail ?? null;
    profile.value = prof ?? null;
    plans.value = Array.isArray(planList) ? planList : [];
    progress.value = prog ?? null;
  } finally {
    loading.value = false;
  }
}

/**
 * 六阶段推导（纯前端计算，只读）。
 * 🔴 红线：任何 Tab 的完成动作禁止自动 PATCH 服务进度状态，
 *    状态推进仍由咨询师在「服务进度」页手动操作。
 */
const stages = computed<StageItem[]>(() => {
  const s = student.value;
  const p = profile.value;
  const list = plans.value;
  return [
    {
      key: 'enroll',
      label: '建档',
      done:
        !!s &&
        (s.score != null ||
          (s.exam_type === 'VE' &&
            s.candidate_type === 'GS' &&
            !!s.manual_eq_score?.trim())),
    },
    {
      key: 'demand',
      label: '需求',
      done:
        !!p &&
        (!!p.raw_demand?.trim() ||
          (p.preferences?.major_preference?.length ?? 0) > 0),
    },
    { key: 'draft', label: '初稿', done: list.some((x) => x.type === 'AI') },
    {
      key: 'refine',
      label: '精修',
      done: list.some(
        (x) => x.type === 'CS' && (x.content?.optimal_plan?.length ?? 0) > 0,
      ),
    },
    { key: 'final', label: '定稿', done: list.some((x) => x.is_final === true) },
    {
      key: 'delivery',
      label: '交付',
      done: !!progress.value && DELIVERED_STATUSES.includes(progress.value.status),
    },
  ];
});

/** UAT-R3[一5]：服务记录时间线（自交付 Tab 迁入，与进度条同卡；只读，用壳已加载的 progress） */
const timeline = computed(() => [...(progress.value?.history ?? [])].reverse());
const ACTION_TEXT: Record<string, string> = {
  create: '创建',
  status_change: '状态变更',
  update: '更新',
};
const statusText = (s?: string | null): string =>
  s ? (STATUS_LABELS[s as ProgressStatus] ?? s) : '—';
/** UAT-D1：history.timestamp 为 UTC ISO 串，须 Date 解析后转本地时区；解析失败回退原文 */
const fmtTime = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

onMounted(loadAll);
</script>

<template>
  <Page content-class="p-6" title="考生工作台">
    <template #extra>
      <AButton @click="router.push(`/workflow/students/${studentId}/detail`)">
        <ArrowLeft :size="16" />
        返回考生详情
      </AButton>
    </template>
    <!-- FE-W9：顶部一张卡（考生条横排 + 右侧版本占位与两个入口 + 下方六阶段条） -->
    <div class="mb-4 rounded-lg border border-border bg-card px-5 py-4">
      <div class="flex flex-wrap items-center gap-x-6 gap-y-3">
        <ProfileCard :student="student" />

      </div>
      <div class="mt-3 border-t border-border pt-3">
        <StageBar :stages="stages" />
        <!-- UAT-R5[(一)<1>]：时间线与六阶段条融为一体——状态摘要紧贴阶段条，逐条记录走左轴竖线 -->
        <div class="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <ATag color="blue">{{ progress?.status_display ?? progress?.status ?? '—' }}</ATag>
          <span v-if="progress?.last_contact" class="text-muted-foreground">
            最后联系 {{ progress.last_contact }}
          </span>
          <span v-if="progress?.next_step" class="text-muted-foreground">
            下一步 {{ progress.next_step }}
          </span>
        </div>
        <div v-if="timeline.length > 0" class="mt-2 border-l-2 border-border pl-4">
          <div
            v-for="(h, i) in timeline"
            :key="i"
            class="flex gap-3 py-1.5 text-sm"
          >
            <span class="w-[180px] shrink-0 text-muted-foreground">{{ fmtTime(h.timestamp) }}</span>
            <span class="flex items-center gap-2">
              {{ ACTION_TEXT[h.action] ?? h.action }}
              <template v-if="h.from_status || h.to_status">
                {{ statusText(h.from_status) }} → {{ statusText(h.to_status) }}
              </template>
              <ATag v-if="h.status_display && !h.from_status && !h.to_status">{{ h.status_display }}</ATag>
            </span>
          </div>
        </div>
        <div v-if="!progress" class="text-sm text-muted-foreground">
          尚未创建服务进度记录（状态推进请在「服务进度」页操作）
        </div>
      </div>
    </div>
    <ASpin :spinning="loading">
      <!-- 🔴 Tab 切换只切展示，绝不重新拉取顶部四接口（数据已在壳里） -->
      <div class="rounded-lg border border-border bg-card px-5 pt-3 pb-5">
        <ATabs v-model:activeKey="activeTab" type="card">
        <ATabPane key="overview" tab="概览">
          <OverviewTab
            :plans="plans"
            :profile="profile"
            :progress="progress"
            :stages="stages"
            :student="student"
            @go-route="(path) => router.push(path)"
            @go-tab="(k) => (activeTab = k)"
          />
        </ATabPane>
        <ATabPane key="demand" tab="需求">
          <DemandTab :student-id="studentId" :profile="profile" @update:profile="(p) => (profile = p)" />
        </ATabPane>
        <ATabPane key="plan" tab="方案">
          <PlanTab :plans="plans" :profile="profile" :student-id="studentId" @refresh="loadAll" />
        </ATabPane>
        <ATabPane key="report" tab="报告">
          <ReportTab :plans="plans" :student-id="studentId" />
        </ATabPane>
        <ATabPane key="delivery" tab="交付">
          <DeliveryTab :plans="plans" :student-id="studentId" />
        </ATabPane>
        </ATabs>
      </div>
    </ASpin>
  </Page>
</template>