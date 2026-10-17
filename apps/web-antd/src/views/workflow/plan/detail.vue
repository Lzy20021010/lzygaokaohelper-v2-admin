<script setup lang="ts">
/**
 * FE-6 · 志愿方案详情页（考生中心化，QA-1 方案 B）
 * 路由：/workflow/students/:studentId/plans/:planId/detail（FE-A1 建，本页不改路由）
 * 数据：GET /workflow/api/plans/{planId}/ → Plan；完整列表只取 content 内的志愿数组
 *
 * 口径要点（FE-6 提示词 v2.0）：
 *  - 容器归一：Page 容器承载标题，内容区间距沿用全站口径（见模板属性）；
 *  - CR-004：该成功率字段已从契约删除，旧方案 content 里可能仍残留同名键，
 *    本页一律不读、不显示（见硬约束 2）；
 *  - 梯度只有 rush / stable / safe 三档（实测无第四档），禁止自造；
 *  - 院校/专业名三级降级：直取 → citation 按「 · 」切分 → 显示破折号；
 *  - 概率缺失显示破折号，不补 0、不补 100%；
 *  - 收藏写入必须「GET 完整 → 取全量 content → 只改一个键 → 整体回写」，
 *    否则接口仍返回 200 却把 content 覆盖成单键（已实证，等于毁数据）；
 *  - 导出属 M4-6，未交付 ⇒ 按钮 disabled，不调接口、不伪造结果。
 */
import type { EchartsUIType } from '@vben/plugins/echarts';

import type { Plan, PlanVolunteerItem } from '#/api/workflow/plan';

import { computed, nextTick, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';
import { EchartsUI, useEcharts } from '@vben/plugins/echarts';

import {
  Alert as AAlert,
  Button as AButton,
  Descriptions as ADescriptions,
  DescriptionsItem as ADescriptionsItem,
  Empty as AEmpty,
  Result as AResult,
  Spin as ASpin,
  Table as ATable,
  Tag as ATag,
  Tooltip as ATooltip,
  message,
} from 'ant-design-vue';

import { getPlanDetail, patchPlan } from '#/api/workflow/plan';

const route = useRoute();
const router = useRouter();

// planId 取数据；studentId 仅用于「返回方案列表」（显式 push，刷新或直接打开本页均可用）
const { planId, studentId } = route.params as {
  planId: string;
  studentId?: string;
};
const PLAN_ID = Number(planId);

// ===== 梯度元信息：仅三档（实测无「垫」，不得自造第四档）=====
const GRADIENT_META = {
  rush: { color: '#ff4d4f', label: '冲刺', tag: 'red' },
  safe: { color: '#52c41a', label: '保底', tag: 'green' },
  stable: { color: '#1677ff', label: '稳妥', tag: 'blue' },
};
const GRADIENT_ORDER = ['rush', 'stable', 'safe'] as const;

// ===== 状态 =====
const plan = ref<null | Plan>(null);
const favorites = ref<PlanVolunteerItem[]>([]);
const loading = ref(false);
const errorText = ref('');
const favPending = reactive<Record<number, boolean>>({});

// ===== 派生 =====
const content = computed<Record<string, any>>(() => plan.value?.content ?? {});
const volunteers = computed<PlanVolunteerItem[]>(() =>
  Array.isArray(content.value.optimal_plan) ? content.value.optimal_plan : [],
);
const ungradedCount = computed(() => Number(content.value.ungraded_count ?? 0));
const pageTitle = computed(() => plan.value?.name || '志愿方案详情');
const favCount = computed(() => favorites.value.length);

/** 三级降级取名称：直取 → citation 切分 → 破折号 */
function resolveName(item: PlanVolunteerItem) {
  const parts = String(item.citation ?? '').split(' \u00B7 ');
  return {
    major: item.major_name || parts[1] || '\u2014',
    university: item.university_name || parts[0] || '\u2014',
  };
}
const missingNameCount = computed(
  () =>
    volunteers.value.filter((v) => resolveName(v).university === '\u2014')
      .length,
);

/** 梯度取值：gradient_label 原文 → gradient 映射 → 破折号 */
function gradientOf(item: PlanVolunteerItem) {
  const label = item.gradient_label;
  if (label) {
    const meta = Object.values(GRADIENT_META).find((m) => m.label === label);
    return { label, tag: meta?.tag ?? 'default' };
  }
  const key = item.gradient ? String(item.gradient) : '';
  const meta = GRADIENT_META[key as keyof typeof GRADIENT_META];
  return meta
    ? { label: meta.label, tag: meta.tag }
    : { label: '\u2014', tag: 'default' };
}

/** 概率：0–1 小数 → 百分数（1 位小数）；缺失显示破折号，不补 0 也不补 100% */
function formatProbability(value: unknown) {
  return typeof value === 'number' && !Number.isNaN(value)
    ? `${(value * 100).toFixed(1)}%`
    : '\u2014';
}

function dash(value: null | number | string | undefined) {
  return value === null || value === undefined || value === ''
    ? '\u2014'
    : value;
}

function formatTime(value: null | string | undefined) {
  return value ? value.replace('T', ' ').slice(0, 16) : '\u2014';
}

/** 梯度分布归一：兼容 number 与 {count,label,percentage}；percentage 已是 0–100，不再 ×100 */
const gradientRows = computed(() => {
  const raw: any =
    plan.value?.gradient_distribution ??
    content.value.gradient_distribution ??
    null;
  if (!raw || typeof raw !== 'object') return [];
  return GRADIENT_ORDER.map((key) => {
    const v = raw[key];
    const count = typeof v === 'number' ? v : Number(v?.count ?? 0);
    const percentage = typeof v === 'number' ? 0 : Number(v?.percentage ?? 0);
    const label =
      (typeof v === 'object' && v?.label) || GRADIENT_META[key].label;
    return { color: GRADIENT_META[key].color, count, key, label, percentage };
  });
});
const hasGradientData = computed(() =>
  gradientRows.value.some((r) => r.count > 0),
);

// ===== 图表（echarts 走框架插件，勿用其它写法）=====
const chartRef = ref<EchartsUIType>();
const { renderEcharts } = useEcharts(chartRef);

function renderChart() {
  if (!hasGradientData.value) return;
  const data = gradientRows.value
    .filter((r) => r.count > 0)
    .map((r) => ({
      itemStyle: { color: r.color },
      name: r.label,
      value: r.count,
    }));
  renderEcharts({
    legend: { bottom: 0, left: 'center' },
    series: [
      {
        data,
        label: { formatter: '{b}\n{c} 条', offset: [-5, 0] },
        radius: ['45%', '68%'],
        type: 'pie',
      },
    ],
    tooltip: { formatter: '{b}：{c} 条（{d}%）', trigger: 'item' },
  });
}

// ===== 错误分档（先确认 error 结构，再取状态码；取不到时按文案兜底）=====
function resolveErrorText(error: any) {
  // W-6：状态码经 request.ts 的 __httpStatus 盖章透传（RequestClient 会把错误替换为响应体，
  // 见 request-client.ts:170），故 error?.detail / error?.message 即响应体字段。
  const status = error?.__httpStatus ?? error?.response?.status;
  const detail = String(
    error?.detail ??
      error?.message ??
      error?.response?.data?.detail ??
      error?.response?.data?.message ??
      '',
  );
  if (import.meta.env.DEV) {
    console.warn('[FE-6] catch error 结构:', {
      detail,
      hasResponse: !!error?.response,
      status,
    });
  }
  if (
    status === 404 ||
    /不存在/.test(detail) ||
    /No .* matches/i.test(detail)
  ) {
    return '方案不存在或已被删除';
  }
  if (status === 403 || /无权|权限不足|权限/.test(detail)) {
    return '无权查看该方案';
  }
  return '加载失败，请稍后重试';
}

// ===== 数据加载 =====
async function loadPlan() {
  loading.value = true;
  errorText.value = '';
  try {
    const data = await getPlanDetail(PLAN_ID);
    if (!data || !data.id) {
      plan.value = null;
      errorText.value = '方案不存在或已被删除';
      return;
    }
    plan.value = data;
    favorites.value = Array.isArray(data.content?.favorites)
      ? [...data.content.favorites]
      : [];
    await nextTick();
    renderChart();
  } catch (error: any) {
    plan.value = null;
    errorText.value = resolveErrorText(error);
  } finally {
    loading.value = false;
  }
}

// ===== 跳转 =====
function handleBackToList() {
  router.push(
    studentId ? `/workflow/students/${studentId}/plans` : '/workflow/students',
  );
}

// ===== 收藏 =====
function isFavorite(index?: number) {
  return index === undefined
    ? false
    : favorites.value.some((f) => f.volunteer_index === index);
}

async function toggleFavorite(row: PlanVolunteerItem) {
  const index = row.volunteer_index;
  if (index === undefined || index === null) {
    message.warning('该条目缺少序号，暂不可收藏');
    return;
  }
  if (favPending[index]) return;

  const wasFavorite = isFavorite(index);
  const before = favorites.value;
  // 元素是整条副本（不增不减键）；取消则按序号过滤掉
  const next = wasFavorite
    ? favorites.value.filter((f) => f.volunteer_index !== index)
    : [...favorites.value, { ...row }];

  favorites.value = next; // 乐观更新
  favPending[index] = true;
  try {
    // 🔴 写库四步（顺序不可变）：先取完整方案 → 复制全量 content → 只改 favorites → 整体回写
    const fresh = await getPlanDetail(PLAN_ID);
    const merged = { ...fresh?.content, favorites: next };
    await patchPlan(PLAN_ID, { content: merged });
    if (plan.value) plan.value = { ...plan.value, content: merged };
    message.success(wasFavorite ? '已取消收藏' : '已收藏该志愿');
  } catch {
    favorites.value = before; // 回滚
    message.error('收藏失败，请重试');
  } finally {
    favPending[index] = false;
  }
}

// ===== 表格列 =====
const columns = [
  { dataIndex: 'volunteer_index', title: '序号', width: 70 },
  { dataIndex: 'university', ellipsis: true, title: '院校' },
  { dataIndex: 'major', ellipsis: true, title: '专业' },
  { dataIndex: 'gradient', title: '梯度', width: 90 },
  { dataIndex: 'probability', title: '录取概率', width: 110 },
  { dataIndex: 'favorite', title: '收藏', width: 120 },
];

onMounted(loadPlan);
</script>

<template>
  <Page :title="pageTitle" content-class="p-6">
    <template #extra>
      <div class="flex gap-2">
        <AButton @click="handleBackToList">
          <i class="lucide-arrow-left"></i>
          返回方案列表
        </AButton>
        <ATooltip title="导出功能将于 M4-6 交付">
          <span>
            <AButton disabled type="primary">
              <i class="lucide-download"></i>
              导出报告
            </AButton>
          </span>
        </ATooltip>
      </div>
    </template>

    <ASpin :spinning="loading">
      <!-- 错误态：分档文案 + 重试 -->
      <AResult
        v-if="errorText"
        :sub-title="`方案 ID：${PLAN_ID}（可点击右上角「返回方案列表」换一个方案）`"
        :title="errorText"
        status="error"
      >
        <template #extra>
          <AButton type="primary" @click="loadPlan">重试</AButton>
        </template>
      </AResult>

      <template v-else-if="plan">
        <!-- ① 基本信息 -->
        <div class="mb-6 rounded-lg bg-white shadow">
          <div class="border-b px-6 py-4">
            <h2 class="flex items-center text-lg font-semibold">
              <i class="lucide-info mr-2"></i>
              基本信息
            </h2>
          </div>
          <div class="p-6">
            <ADescriptions :column="3" bordered size="small">
              <ADescriptionsItem label="方案名称" :span="2">
                {{ dash(plan.name) }}
              </ADescriptionsItem>
              <ADescriptionsItem label="方案类型">
                <ATag
                  v-if="plan.type_display"
                  :color="plan.type === 'AI' ? 'purple' : 'blue'"
                >
                  {{ plan.type_display }}
                </ATag>
                <span v-else>—</span>
              </ADescriptionsItem>
              <ADescriptionsItem label="是否最终版">
                <ATag v-if="plan.is_final" color="green">最终版</ATag>
                <span v-else>—</span>
              </ADescriptionsItem>
              <ADescriptionsItem label="志愿数">
                {{ dash(plan.total_slots ?? volunteers.length) }}
              </ADescriptionsItem>
              <ADescriptionsItem label="生成时间">
                {{ formatTime(plan.generated_at) }}
              </ADescriptionsItem>
              <ADescriptionsItem label="创建时间">
                {{ formatTime(plan.created_at) }}
              </ADescriptionsItem>
              <ADescriptionsItem label="更新时间">
                {{ formatTime(plan.updated_at) }}
              </ADescriptionsItem>
            </ADescriptions>
          </div>
        </div>

        <!-- ② 梯度分布 -->
        <div class="mb-6 rounded-lg bg-white shadow">
          <div class="border-b px-6 py-4">
            <h2 class="flex items-center text-lg font-semibold">
              <i class="lucide-pie-chart mr-2"></i>
              梯度分布
            </h2>
          </div>
          <div class="p-6">
            <!-- 三档全 0 或缺字段 ⇒ 不画空图，降级为文案（不伪造统计） -->
            <template v-if="hasGradientData">
              <EchartsUI ref="chartRef" style="height: 320px" />
              <div class="mt-2 flex flex-wrap gap-4 text-sm text-gray-600">
                <span v-for="r in gradientRows" :key="r.key">
                  <i
                    class="mr-1 inline-block h-2 w-2 rounded-full"
                    :style="{ background: r.color }"
                  ></i>
                  {{ r.label }} {{ r.count }} 条（{{ r.percentage }}%）
                </span>
              </div>
            </template>
            <p v-else class="text-sm text-gray-500">该方案未产出梯度统计</p>
            <p v-if="ungradedCount > 0" class="mt-2 text-sm text-gray-500">
              未定档 {{ ungradedCount }} 条
            </p>
          </div>
        </div>

        <!-- ③ 完整志愿列表 -->
        <div class="rounded-lg bg-white shadow">
          <div class="border-b px-6 py-4">
            <h2 class="flex items-center text-lg font-semibold">
              <i class="lucide-list mr-2"></i>
              志愿列表
              <span class="ml-2 text-sm font-normal text-gray-500">
                共 {{ volunteers.length }} 条
                <template v-if="favCount > 0">
                  ，已收藏 {{ favCount }} 条
                </template>
              </span>
            </h2>
          </div>
          <div class="p-6">
            <AEmpty
              v-if="volunteers.length === 0"
              description="该方案暂无志愿数据"
            />
            <template v-else>
              <ATable
                :columns="columns"
                :data-source="volunteers"
                :pagination="{ pageSize: 20, showSizeChanger: false }"
                row-key="volunteer_index"
                size="small"
              >
                <template #bodyCell="{ column, record }">
                  <template v-if="column.dataIndex === 'volunteer_index'">
                    {{ dash((record as PlanVolunteerItem).volunteer_index) }}
                  </template>
                  <template v-else-if="column.dataIndex === 'university'">
                    {{ resolveName(record as PlanVolunteerItem).university }}
                  </template>
                  <template v-else-if="column.dataIndex === 'major'">
                    {{ resolveName(record as PlanVolunteerItem).major }}
                  </template>
                  <template v-else-if="column.dataIndex === 'gradient'">
                    <ATag :color="gradientOf(record as PlanVolunteerItem).tag">
                      {{ gradientOf(record as PlanVolunteerItem).label }}
                    </ATag>
                  </template>
                  <template v-else-if="column.dataIndex === 'probability'">
                    {{
                      formatProbability(
                        (record as PlanVolunteerItem).probability,
                      )
                    }}
                  </template>
                  <template v-else-if="column.dataIndex === 'favorite'">
                    <AButton
                      :loading="
                        !!favPending[
                          (record as PlanVolunteerItem).volunteer_index ?? -1
                        ]
                      "
                      :type="
                        isFavorite(
                          (record as PlanVolunteerItem).volunteer_index,
                        )
                          ? 'primary'
                          : 'default'
                      "
                      size="small"
                      @click="toggleFavorite(record as PlanVolunteerItem)"
                    >
                      <i
                        :class="
                          isFavorite(
                            (record as PlanVolunteerItem).volunteer_index,
                          )
                            ? 'lucide-star-filled'
                            : 'lucide-star'
                        "
                      ></i>
                      {{
                        isFavorite(
                          (record as PlanVolunteerItem).volunteer_index,
                        )
                          ? '已收藏'
                          : '收藏'
                      }}
                    </AButton>
                  </template>
                </template>
                <!-- 展开行：原始 JSON，用于溯源 citation / score_gap / admission_data_id 等 -->
                <template #expandedRowRender="{ record }">
                  <div
                    class="max-h-64 overflow-auto whitespace-pre-wrap rounded bg-gray-50 p-3 font-mono text-xs"
                  >
                    {{ JSON.stringify(record, null, 2) }}
                  </div>
                </template>
              </ATable>
              <AAlert
                v-if="missingNameCount > 0"
                class="mt-4"
                message="部分志愿为定档阶段生成，未包含院校/专业名称"
                type="info"
              />
            </template>
          </div>
        </div>
      </template>
    </ASpin>
  </Page>
</template>
