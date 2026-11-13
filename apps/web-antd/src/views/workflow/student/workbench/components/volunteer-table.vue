<script setup lang="ts">
/**
 * FE-W3 · 15 列志愿表（分组表头，全仓首次引入 columns.children）
 * 🔴 §3.4 映射层在本组件内（toRow）：VxeGrid 只按行对象顶层键取 field，
 *    接口 item 是嵌套结构，原样塞 :data 会让第 6–14 列全取 undefined（空表不报错）。
 *    W4 草稿保存将复用「同一份 toRow」，本笔按词就地定义、不提前抽公共 util。
 * 🔴 类型口径（实测）：latest/prev_year 值字段恒 string|null，ref_rank 恒 number|null；
 *    缺失一律显示「—」，禁止 Number() 强转（空值会变 0）。
 */
import type { RankRecommendItem } from '#/api/core_data/rank-recommend';

import { computed, watch } from 'vue';

import { Button as AButton, Tag as ATag } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';

import { isHighTuition } from '../constants';

interface VolunteerRow {
  admission_data_id: number;
  band: string;
  major_code: string;
  major_name: string;
  plan_prev: null | string;
  plan_y: null | string;
  prev_average: null | string;
  prev_highest: null | string;
  prev_lowest: null | string;
  prev_rank: null | string;
  project_code: string;
  project_name: string;
  ref_rank: null | number;
  ref_score: null | number;
  school_nature: string;
  seq: number;
  tuition: null | string;
}

const props = defineProps<{
  dataYear: number;
  /** 考试类型：VE 无一分一段表 ⇒ `{Y} 年参考数据`（参考最低分／参考位次）恒空，整列不渲染 */
  examType?: string;
  items: RankRecommendItem[];
}>();

const emit = defineEmits<{
  (e: 'detail', index: number): void;
  (e: 'move', index: number, delta: number): void;
  (e: 'remove', index: number): void;
}>();

const BAND_META: Record<string, { color: string; text: string }> = {
  pillow: { color: '#8B8B94', text: '垫' },
  rush: { color: '#FF4D4F', text: '冲' },
  safe: { color: '#2BA471', text: '保' },
  stable: { color: '#006BE6', text: '稳' },
};

/** §3.4 映射表：columns field（扁平）← item（嵌套） */
function toRow(item: RankRecommendItem) {
  const py = item.prev_year ?? null;
  const latest = item.latest ?? null;
  return {
    seq: 0, // 志愿号由前端序号回填
    project_code: item.project_code ?? '',
    project_name: item.project_name ?? '',
    major_code: item.major_code ?? '',
    major_name: item.major?.name ?? '',
    plan_y: latest?.planned_enrollment ?? null,
    plan_prev: py?.planned_enrollment ?? null,
    prev_highest: py?.highest_score ?? null,
    prev_lowest: py?.lowest_score ?? null,
    prev_average: py?.average_score ?? null,
    prev_rank: py?.admission_rank ?? null,
    ref_rank: item.ref_rank ?? null,
    ref_score: item.ref_score ?? null,
    band: item.suggest_band ?? '',
    school_nature: item.university?.school_nature ?? '',
    tuition: latest?.tuition_fee ?? null,
    admission_data_id: item.admission_data_id,
  };
}

const rows = computed<VolunteerRow[]>(() =>
  props.items.map((item, i) => ({ ...toRow(item), seq: i + 1 })),
);

function dashFormatter({ cellValue }: { cellValue: any }) {
  return cellValue == null || cellValue === '' ? '—' : String(cellValue);
}

/** 分组表头：2–5 列平铺；招生计划(6–7)与「{Y-1} 年录取数据」(8–11)两个母头；第 12 列列名 {Y}参考位次 */
function buildColumns(y: number, examType?: string): any[] {
  const cols: any[] = [
    // 🔴 档位前置（Lzy 11-07 [6]<6>）：档位第 1 列、志愿号第 2 列，两列固定左侧
    { field: 'band', title: '档位', width: 80, fixed: 'left', slots: { default: 'band' } },
    { field: 'seq', title: '志愿号', width: 70, fixed: 'left' },
    { field: 'project_code', title: '招生代码', width: 90 },
    { field: 'project_name', title: '招生项目名称', minWidth: 200 },
    { field: 'major_code', title: '专业代码', width: 90 },
    { field: 'major_name', title: '专业名称', minWidth: 160 },
    {
      title: '招生计划',
      children: [
        { field: 'plan_y', title: String(y), width: 80, formatter: dashFormatter },
        { field: 'plan_prev', title: String(y - 1), width: 80, formatter: dashFormatter },
      ],
    },
    {
      title: `${y - 1} 年录取数据`,
      children: [
        { field: 'prev_highest', title: '最高分', width: 80, formatter: dashFormatter },
        { field: 'prev_lowest', title: '最低分', width: 80, formatter: dashFormatter },
        { field: 'prev_average', title: '平均分', width: 80, formatter: dashFormatter },
        { field: 'prev_rank', title: '投档位次', width: 100, formatter: dashFormatter },
      ],
    },
    { field: 'tuition', slots: { default: 'tuition' }, title: '学费', width: 90 },
    { field: 'action', title: '操作', width: 120, fixed: 'right', slots: { default: 'action' } },
  ];
  // 🔴 VE 无一分一段表：`calc_ref_rank` / `calc_ref_score` 对 exam_type != 'GK' 恒返回 None
  //    ⇒「{Y} 年参考数据」两列必然全「—」，整列不渲染（Lzy 20:50 [1]）。
  //    位置：插在学费之前，「{Y-1} 年录取数据」之后，非 VE 时列序与旧版逐列一致。
  if (examType !== 'VE') {
    const at = cols.findIndex((c) => c.field === 'tuition');
    cols.splice(at < 0 ? cols.length : at, 0, {
      // 🔴 合并表头（Lzy 15:16 裁定 [1]）：大表头「{Y} 年参考数据」，子列＝最低分、参考位次
      title: `${y} 年参考数据`,
      children: [
        { field: 'ref_score', title: '最低分', width: 80, formatter: dashFormatter },
        { field: 'ref_rank', title: '参考位次', width: 100, formatter: dashFormatter },
      ],
    });
  }
  return cols;
}

const gridOptions: any = {
  border: true,
  columns: buildColumns(props.dataYear || 0, props.examType),
  emptyText: '志愿表为空——点上方「打开候选池」挑选院校专业',
  // 🔴 项目约定：关分页（志愿表不分页）
  pagerConfig: { enabled: false },
  rowConfig: { keyField: 'admission_data_id' },
  showOverflow: true,
  size: 'small',
};

const [Grid, gridApi] = useVbenVxeGrid({
  gridOptions,
  gridEvents: {
    cellClick: ({ row }: any) => {
      if (row?.seq) emit('detail', row.seq - 1);
    },
  },
});

// 🔴 Vben 包装组件根节点是 div，模板 :data 不会透传给 vxe-grid——
// 数据实际经 gridOptions.data 通道下发（setGridOptions）；:data 保留作映射结果的声明位。
watch(
  rows,
  (v) => gridApi.setGridOptions({ data: v }),
  { immediate: true },
);

// data_year 到手后列头（含「{Y} 年参考数据」）随真实年份重建
watch(
  [() => props.dataYear, () => props.examType],
  ([y, et]) => {
    gridApi.setGridOptions({ columns: buildColumns((y as number) || 0, et as string) });
  },
);
</script>

<template>
  <div class="min-w-0">
    <Grid :data="rows">
      <template #band="{ row }">
        <ATag v-if="BAND_META[row.band]" :color="BAND_META[row.band].color" class="m-0 text-white">
          {{ BAND_META[row.band].text }}
        </ATag>
        <span v-else>—</span>
      </template>
      <template #tuition="{ row }">
        <span :class="isHighTuition(row.tuition, row.school_nature) ? 'font-semibold text-red-500' : ''">
          {{ row.tuition ?? '—' }}
        </span>
      </template>
      <template #action="{ row }">
        <AButton
          size="small"
          :disabled="row.seq <= 1"
          @click.stop="emit('move', row.seq - 1, -1)"
        >
          ↑
        </AButton>
        <AButton
          size="small"
          :disabled="row.seq >= rows.length"
          @click.stop="emit('move', row.seq - 1, 1)"
        >
          ↓
        </AButton>
        <AButton danger size="small" @click.stop="emit('remove', row.seq - 1)">删</AButton>
      </template>
    </Grid>
  </div>
</template>
