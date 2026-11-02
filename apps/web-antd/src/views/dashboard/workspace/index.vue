<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import dayjs from 'dayjs';
import { Page } from '@vben/common-ui';
import { useUserStore } from '@vben/stores';

import { getExamParamList } from '#/api/workflow/exam-param';
import { getStudentListPage } from '#/api/workflow/student';
import { describeLoadError } from '#/utils/load-error';
import { getDisplayName } from '#/utils/user-profile';

/**
 * 工作台（真实数据）
 * UI-E：移除顶部快捷跳转与最近记录区（前者与导航重复，后者随智能分析模块下线失效）；
 * 容器改 Page，数字卡统一 token 与 KPI 字号（规格 §二 档 5b）。
 * 数据源仍为 getStudentListPage / getExamParamList，各只调一次。
 */
const userStore = useUserStore();
const router = useRouter();

// ===== 角色判定（AS 无业务管理权限，仅保留问候与降级提示） =====
const info: any = (userStore.userInfo as any)?.data ?? userStore.userInfo;
const roles: string[] =
  Array.isArray(info?.groups) && info.groups.length > 0
    ? info.groups
    : info?.role
      ? [info.role]
      : [];
const isSA = !!info?.is_superuser;
const isAS = !isSA && roles.length === 1 && roles.includes('AS');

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

// ===== 数字卡 =====
const studentCount = ref<number>(0);
const needMarkCount = ref<number>(0);
const autoCount = ref<number>(0);
const statCards = computed(() => [
  { title: '我的考生', to: '/workflow/students', value: studentCount.value },
  { title: '待审定参数', to: '/workflow/exam-params', value: needMarkCount.value },
  { title: '待产生参数', to: '/workflow/exam-params', value: autoCount.value },
]);

// 数据源加载失败页面内持久标注（不弹 toast，失败可回看）
const loadErrors = ref<string[]>([]);
function pushLoadError(e: any, what: string) {
  const msg = describeLoadError(e, what);
  if (!loadErrors.value.includes(msg)) loadErrors.value.push(msg);
}

function go(path: string) {
  router.push(path).catch(() => undefined);
}

onMounted(async () => {
  if (isAS) return;
  try {
    const sp = await getStudentListPage({ page: 1, page_size: 1 });
    studentCount.value = sp?.count ?? 0;
  } catch (e: any) {
    studentCount.value = 0;
    pushLoadError(e, '考生总数');
  }
  try {
    const ep = await getExamParamList({});
    const combos = ep?.combos ?? [];
    needMarkCount.value = combos.reduce(
      (sum, combo) => sum + (combo.n_needs_mark ?? 0),
      0,
    );
    autoCount.value = combos.reduce((sum, combo) => sum + (combo.n_auto ?? 0), 0);
  } catch (e: any) {
    needMarkCount.value = 0;
    autoCount.value = 0;
    pushLoadError(e, '考情参数');
  }
});
</script>

<template>
  <Page
    content-class="p-6"
    description="我的考生、待审定参数与待产生参数概览"
    title="工作台"
  >
    <!-- 加载失败持久提示 -->
    <div
      v-if="loadErrors.length"
      data-testid="load-error-bar"
      class="mb-4 rounded border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      <div v-for="(m, i) in loadErrors" :key="i">{{ m }}</div>
    </div>

    <!-- 问候区 -->
    <div class="rounded-lg border border-border bg-card p-5">
      <p class="text-base font-semibold">
        {{ greetingText() }}，{{ username }} · 今天是 {{ today }}
      </p>
      <p class="mt-1 text-sm text-muted-foreground">
        Lzy 高招咨询业务智能平台
      </p>
    </div>

    <!-- AS 降级提示 -->
    <div
      v-if="isAS"
      class="mt-4 rounded-lg bg-primary/10 p-4 text-sm text-primary"
    >
      当前角色无业务管理权限
    </div>

    <!-- 三张数字卡 -->
    <div v-else class="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
      <div
        v-for="c in statCards"
        :key="c.title"
        class="cursor-pointer rounded-lg border border-border bg-card p-5 transition-colors hover:border-primary/40"
        @click="go(c.to)"
      >
        <div class="text-sm text-muted-foreground">{{ c.title }}</div>
        <div class="mt-1 text-xl font-semibold tabular-nums">{{ c.value }}</div>
      </div>
    </div>
  </Page>
</template>