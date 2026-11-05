<script setup lang="ts">
import { ArrowDown, ArrowLeft, Info, InspectionPanel, Menu } from '@vben/icons';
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
 *  - 导出页已随 FE-7 上线 ⇒ 页头「导出报告」按钮显式跳转导出页。
 *  - 本页为考生查看态，不含暂存类交互（暂存属咨询师设计态，见路线图 §三）。
 */
import type { EchartsUIType } from '@vben/plugins/echarts';

import type {
  Plan,
  PlanAdmissionDetail,
  PlanVolunteerItem,
} from '#/api/workflow/plan';

import { computed, nextTick, onMounted, ref } from 'vue';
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
} from 'ant-design-vue';

import { getPlanDetail } from '#/api/workflow/plan';

const route = useRoute();
const router = useRouter();

// planId 取数据；studentId 仅用于「返回方案列表」（显式 push，刷新或直接打开本页均可用）
const { planId, studentId } = route.params as {
  planId: string;
  studentId?: string;
};
const PLAN_ID = Number(planId);

// ===== 梯度元信息：四档＝冲/稳/保/垫（M4-3-OC-6，Lzy 2026-10-24）=====
//   🔴 「垫」是 2026-10-24 新加的业务层次（兜底段），不是自造档位；
//      旧注释「实测无垫、不得自造第四档」已作废，勿据旧注释删掉它。
const GRADIENT_META = {
  rush: { color: '#ff4d4f', label: '冲刺', tag: 'red' },
  stable: { color: '#1677ff', label: '稳妥', tag: 'blue' },
  safe: { color: '#52c41a', label: '保底', tag: 'green' },
  pillow: { color: '#8c8c8c', label: '垫', tag: 'default' },
};
const GRADIENT_ORDER = ['rush', 'stable', 'safe', 'pillow'] as const;

// ===== 状态 =====
const plan = ref<null | Plan>(null);
const loading = ref(false);
const errorText = ref('');

// ===== 派生 =====
const content = computed<Record<string, any>>(() => plan.value?.content ?? {});
const volunteers = computed<PlanVolunteerItem[]>(() =>
  Array.isArray(content.value.optimal_plan) ? content.value.optimal_plan : [],
);
const ungradedCount = computed(() => Number(content.value.ungraded_count ?? 0));
const pageTitle = computed(() => plan.value?.name || '志愿方案详情');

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
/** FE-7：导出页已上线 ⇒ 放开入口，显式跳本考生导出页（禁 router.back()） */
function handleGoExport() {
  if (studentId) {
    router.push(`/workflow/students/${studentId}/plans/${PLAN_ID}/export`);
  }
}
function handleBackToList() {
  router.push(
    studentId ? `/workflow/students/${studentId}/plans` : '/workflow/students',
  );
}

// ===== 录取数据明细（W-8 只读字段，按 volunteer_index 对齐）=====
const admissionDetails = computed<PlanAdmissionDetail[]>(() =>
  Array.isArray(plan.value?.admission_detail)
    ? plan.value!.admission_detail!
    : [],
);
const detailMap = computed(() => {
  const m = new Map<number, PlanAdmissionDetail>();
  for (const d of admissionDetails.value) {
    if (typeof d?.volunteer_index === 'number') {
      m.set(d.volunteer_index, d);
    }
  }
  return m;
});
const rowDetail = (record: PlanVolunteerItem) =>
  record.volunteer_index === undefined
    ? null
    : (detailMap.value.get(record.volunteer_index) ?? null);
const hasAdmissionDetail = computed(() => admissionDetails.value.length > 0);
const prevYear = computed<null | number>(
  () =>
    admissionDetails.value.find((x) => typeof x?.prev_year === 'number')
      ?.prev_year ?? null,
);
const prevYearLabel = computed(() =>
  prevYear.value ? `（${prevYear.value}）` : '（上年）',
);

/** 统一空值口径：缺失显示破折号，不补 0、不猜测、不隐藏列 */
function show(value: any) {
  return value === null || value === undefined || value === ''
    ? '—'
    : String(value);
}

/**
 * 代表分差取值：后端该字段存在两种历史形态（新数据标量 / 旧数据对象）
 * - 标量 / 字符串 → 原样展示
 * - 对象 → 只取其中的 gap_rep 标量，不得整体 String() 化（会渲染成 [object Object]）
 */
function gapRep(value: unknown) {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  if (typeof value === 'object') {
    const rep = (value as { gap_rep?: null | number }).gap_rep;
    return rep === null || rep === undefined ? '—' : String(rep);
  }
  return String(value);
}

// ===== 表格列（9 列，顺序按 §3.1；概率列已随 CR-006 删除）=====
const columns = computed(() => [
  { dataIndex: 'volunteer_index', title: '序号', width: 70 },
  { dataIndex: 'admission_code', title: '院校代码', width: 100 },
  { dataIndex: 'university', ellipsis: true, title: '院校', width: 200 },
  { dataIndex: 'major_code', title: '专业代码', width: 100 },
  { dataIndex: 'major', ellipsis: true, title: '专业', width: 180 },
  { dataIndex: 'gradient', title: '梯度', width: 90 },
  { dataIndex: 'planned_enrollment', title: '招生人数', width: 100 },
  {
    dataIndex: 'lowest_score',
    title: `最低分${prevYearLabel.value}`,
    width: 130,
  },
  {
    dataIndex: 'admission_rank',
    title: `投档位次${prevYearLabel.value}`,
    width: 140,
  },
]);

onMounted(loadPlan);
</script>

<template>
  <Page :title="pageTitle" content-class="p-6">
    <template #extra>
      <div class="flex gap-2">
        <AButton @click="handleBackToList">
          <ArrowLeft />
          返回方案列表
        </AButton>
        <AButton type="primary" @click="handleGoExport">
          <ArrowDown />
          导出报告
        </AButton>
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
        <div class="mb-4 rounded-lg border border-border bg-card">
          <div class="border-b px-6 py-4">
            <h2 class="flex items-center text-base font-semibold">
              <Info class="mr-2" />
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
        <div class="mb-4 rounded-lg border border-border bg-card">
          <div class="border-b px-6 py-4">
            <h2 class="flex items-center text-base font-semibold">
              <InspectionPanel class="mr-2" />
              梯度分布
            </h2>
          </div>
          <div class="p-6">
            <!-- 三档全 0 或缺字段 ⇒ 不画空图，降级为文案（不伪造统计） -->
            <template v-if="hasGradientData">
              <EchartsUI ref="chartRef" style="height: 320px" />
              <div class="mt-2 flex flex-wrap gap-4 text-sm text-muted-foreground">
                <span v-for="r in gradientRows" :key="r.key">
                  <i
                    class="mr-1 inline-block h-2 w-2 rounded-full"
                    :style="{ background: r.color }"
                  ></i>
                  {{ r.label }} {{ r.count }} 条（{{ r.percentage }}%）
                </span>
              </div>
            </template>
            <p v-else class="text-sm text-muted-foreground">该方案未产出梯度统计</p>
            <p v-if="ungradedCount > 0" class="mt-2 text-sm text-muted-foreground">
              未定档 {{ ungradedCount }} 条
            </p>
          </div>
        </div>

        <!-- ③ 完整志愿列表 -->
        <div class="rounded-lg border border-border bg-card">
          <div class="border-b px-6 py-4">
            <h2 class="flex items-center text-base font-semibold">
              <Menu class="mr-2" />
              志愿列表
              <span class="ml-2 text-sm font-normal text-muted-foreground">
                共 {{ volunteers.length }} 条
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
                :scroll="{ x: 1200 }"
                row-key="volunteer_index"
                size="middle"
              >
                <template #bodyCell="{ column, record }">
                  <template v-if="column.dataIndex === 'volunteer_index'">
                    {{ dash((record as PlanVolunteerItem).volunteer_index) }}
                  </template>
                  <template v-else-if="column.dataIndex === 'admission_code'">
                    {{ show((record as PlanVolunteerItem).admission_code) }}
                  </template>
                  <template v-else-if="column.dataIndex === 'university'">
                    {{ resolveName(record as PlanVolunteerItem).university }}
                  </template>
                  <template v-else-if="column.dataIndex === 'major_code'">
                    {{
                      show(
                        rowDetail(record as PlanVolunteerItem)?.major_code_only,
                      )
                    }}
                  </template>
                  <template v-else-if="column.dataIndex === 'major'">
                    {{ resolveName(record as PlanVolunteerItem).major }}
                  </template>
                  <template v-else-if="column.dataIndex === 'gradient'">
                    <ATag :color="gradientOf(record as PlanVolunteerItem).tag">
                      {{ gradientOf(record as PlanVolunteerItem).label }}
                    </ATag>
                  </template>
                  <template
                    v-else-if="column.dataIndex === 'planned_enrollment'"
                  >
                    {{ show((record as PlanVolunteerItem).planned_enrollment) }}
                  </template>
                  <template v-else-if="column.dataIndex === 'lowest_score'">
                    {{
                      show(
                        rowDetail(record as PlanVolunteerItem)?.previous
                          ?.lowest_score,
                      )
                    }}
                  </template>
                  <template v-else-if="column.dataIndex === 'admission_rank'">
                    {{
                      show(
                        rowDetail(record as PlanVolunteerItem)?.previous
                          ?.admission_rank,
                      )
                    }}
                  </template>
                </template>
                <!-- 展开行：结构化字段面板（5 组），不再吐原始 JSON -->
                <template #expandedRowRender="{ record }">
                  <div class="space-y-4 py-2">
                    <AAlert
                      v-if="!hasAdmissionDetail"
                      message="录取数据接口未就绪，代码/分数列暂显 —"
                      show-icon
                      type="info"
                    />
                    <AAlert
                      v-else-if="
                        rowDetail(record as PlanVolunteerItem)?.matched ===
                        false
                      "
                      message="该方案生成时未记录院校/专业代码，无法关联录取数据"
                      show-icon
                      type="warning"
                    />

                    <!-- ① 志愿信息（来自 item 自身） -->
                    <div>
                      <div class="mb-2 text-sm font-semibold text-foreground">
                        志愿信息
                      </div>
                      <ADescriptions :column="3" bordered size="small">
                        <ADescriptionsItem label="志愿序号">
                          {{
                            show((record as PlanVolunteerItem).volunteer_index)
                          }}
                        </ADescriptionsItem>
                        <ADescriptionsItem label="梯度">
                          {{
                            show((record as PlanVolunteerItem).gradient_label)
                          }}
                          <span class="ml-1 text-xs text-muted-foreground">
                            ({{ show((record as PlanVolunteerItem).gradient) }})
                          </span>
                        </ADescriptionsItem>
                        <ADescriptionsItem label="代表分差">
                          {{ gapRep((record as PlanVolunteerItem).score_gap) }}
                        </ADescriptionsItem>
                        <ADescriptionsItem label="考生类别">
                          {{
                            show(
                              (record as PlanVolunteerItem)
                                .candidate_type_display,
                            )
                          }}
                          <span class="ml-1 text-xs text-muted-foreground">
                            ({{
                              show(
                                (record as PlanVolunteerItem).candidate_type,
                              )
                            }})
                          </span>
                        </ADescriptionsItem>
                      </ADescriptions>
                    </div>

                    <template v-if="rowDetail(record as PlanVolunteerItem)">
                      <!-- ② 院校信息（detail.university + detail） -->
                      <div>
                        <div class="mb-2 text-sm font-semibold text-foreground">
                          院校信息
                        </div>
                        <ADescriptions :column="3" bordered size="small">
                          <ADescriptionsItem label="标准院校代码">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)
                                  ?.university?.school_code,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="院校名称">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)
                                  ?.university?.name,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="所在地区">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)
                                  ?.university?.region,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="城市">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)
                                  ?.university?.city,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="城市类型">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)
                                  ?.university?.city_type,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="办学层次">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)
                                  ?.university?.education_level,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="办学性质">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)
                                  ?.university?.school_nature,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="主管部门">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)
                                  ?.university?.governing_body,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="招生院校代号">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)
                                  ?.admission_code,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="招生年份">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)
                                  ?.admission_year,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="考试类型">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)
                                  ?.exam_type,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="招生项目名称">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)
                                  ?.project_name,
                              )
                            }}
                          </ADescriptionsItem>
                        </ADescriptions>
                      </div>

                      <!-- ③ 招生专业（detail + item） -->
                      <div>
                        <div class="mb-2 text-sm font-semibold text-foreground">
                          招生专业
                        </div>
                        <ADescriptions :column="3" bordered size="small">
                          <ADescriptionsItem label="专业代码">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)
                                  ?.major_code_only,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="专业名称">
                            {{ resolveName(record as PlanVolunteerItem).major }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="专业方向">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)
                                  ?.major_direction ??
                                  (record as PlanVolunteerItem).major_direction,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="面向地区">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)
                                  ?.target_region,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="专业大类">
                            {{
                              show((record as PlanVolunteerItem).major_category)
                            }}
                          </ADescriptionsItem>
                        </ADescriptions>
                      </div>

                      <!-- ④ 当年招生数据（detail.current） -->
                      <div>
                        <div class="mb-2 text-sm font-semibold text-foreground">
                          当年招生数据（{{
                            show(
                              rowDetail(record as PlanVolunteerItem)
                                ?.admission_year,
                            )
                          }}）
                        </div>
                        <ADescriptions :column="3" bordered size="small">
                          <ADescriptionsItem label="计划人数">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)?.current
                                  ?.planned_enrollment,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="最高分">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)?.current
                                  ?.highest_score,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="最低分">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)?.current
                                  ?.lowest_score,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="平均分">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)?.current
                                  ?.average_score,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="投档位次">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)?.current
                                  ?.admission_rank,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="学费">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)?.current
                                  ?.tuition_fee,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="备注">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)?.current
                                  ?.remarks,
                              )
                            }}
                          </ADescriptionsItem>
                        </ADescriptions>
                      </div>

                      <!-- ⑤ 上年录取数据（detail.previous；null ⇒ 整组提示） -->
                      <div>
                        <div class="mb-2 text-sm font-semibold text-foreground">
                          上年录取数据（{{
                            show(
                              rowDetail(record as PlanVolunteerItem)?.prev_year,
                            )
                          }}）
                        </div>
                        <AAlert
                          v-if="
                            !rowDetail(record as PlanVolunteerItem)?.previous
                          "
                          :message="`未查询到 ${
                            rowDetail(record as PlanVolunteerItem)?.prev_year ??
                            ''
                          } 年录取数据`"
                          show-icon
                          type="info"
                        />
                        <ADescriptions v-else :column="3" bordered size="small">
                          <ADescriptionsItem label="计划人数">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)?.previous
                                  ?.planned_enrollment,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="最高分">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)?.previous
                                  ?.highest_score,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="最低分">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)?.previous
                                  ?.lowest_score,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="平均分">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)?.previous
                                  ?.average_score,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="投档位次">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)?.previous
                                  ?.admission_rank,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="学费">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)?.previous
                                  ?.tuition_fee,
                              )
                            }}
                          </ADescriptionsItem>
                          <ADescriptionsItem label="备注">
                            {{
                              show(
                                rowDetail(record as PlanVolunteerItem)?.previous
                                  ?.remarks,
                              )
                            }}
                          </ADescriptionsItem>
                        </ADescriptions>
                      </div>
                    </template>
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
