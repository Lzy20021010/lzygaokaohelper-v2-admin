<script setup lang="ts">
/**
 * 产品管理页
 * 路由：/workflow/products（业务管理 → 产品管理，位于「考情参数审定」上方）
 * 数据：GET /workflow/api/products/?include_inactive=1（本页要同时看到停用产品）
 * 权限：与订单同域，仅 SA/IA/超管；其余角色整页降级、不发请求。
 */
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { ServiceProduct } from '#/api/workflow/product';

import { computed, onMounted, ref, watch } from 'vue';

import { Page, useVbenDrawer } from '@vben/common-ui';
import { Plus, SwatchBook } from '@vben/icons';
import { useUserStore } from '@vben/stores';

import {
  Button as AButton,
  Empty as AEmpty,
  Popconfirm as APopconfirm,
  Select as ASelect,
  Tag as ATag,
  message,
} from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  deleteProduct,
  getProducts,
  updateProduct,
} from '#/api/workflow/product';
import { getUserRoles, isSuperUser } from '#/utils/user-profile';

import ProductDrawer from './components/product-drawer.vue';

defineOptions({ name: 'ServiceProductListPage' });

const userStore = useUserStore();

const canManage = computed(
  () =>
    getUserRoles(userStore).some((r) => ['IA', 'SA'].includes(r)) ||
    isSuperUser(userStore),
);

const rows = ref<ServiceProduct[]>([]);
/**
 * 年份筛选：卡头下拉的选项集合。
 * 起止：2022 年 ~ 当前年份＋1，倒序，随年份自动增长。
 * 下界与考生页同口径；上界多一年，使下一年度产品可在年内提前配置。
 * 产品总量只有几十行，全部一次取回后在前端过滤，不额外发请求。
 */
const CURRENT_YEAR = new Date().getFullYear();
const MAX_YEAR = CURRENT_YEAR + 1;

/** 默认落在当前年份，不落在下一年度：进页面看到的是今年在卖的档 */
const yearFilter = ref<number>(CURRENT_YEAR);

const yearOptions = Array.from(
  { length: MAX_YEAR - 2022 + 1 },
  (_, i) => {
    const year = MAX_YEAR - i;
    return { label: `${year}年`, value: year };
  },
);

const visibleRows = computed(() =>
  rows.value.filter((row) => Number(row.valid_year) === yearFilter.value),
);

// 表格数据随筛选联动（grid 是 setGridOptions 驱动的本地 data 模式）
watch(visibleRows, (list) => {
  gridApi.setGridOptions({ data: list });
});

const loaded = ref(false);
const loadFailed = ref(false);

function formatTime(value: null | string | undefined) {
  if (!value) return '-';
  return value.replace('T', ' ').slice(0, 16);
}

/** 有效接单时间：只显示起止日期区间 */
function orderWindowText(row: ServiceProduct) {
  const start = row.order_start_date;
  const end = row.order_end_date;
  if (!start && !end) {
    return '-';
  }
  return `${start || '-'} ~ ${end || '-'}`;
}

/** 列表只显示区间：单一价显示一个金额，多档显示 低 ~ 高 */
function priceSummary(row: ServiceProduct) {
  const amounts = (row.price_rules || []).map((rule) => Number(rule.price || 0));
  if (amounts.length === 0) return '—';
  const min = Math.min(...amounts);
  const max = Math.max(...amounts);
  return min === max
    ? `¥${min.toFixed(2)}`
    : `¥${min.toFixed(2)} ~ ¥${max.toFixed(2)}`;
}

const gridOptions: VxeTableGridOptions<ServiceProduct> = {
  border: true,
  // 全表居中：单元格与表头统一
  align: 'center',
  headerAlign: 'center',
  columns: [
    {
      field: 'name',
      minWidth: 180,
      showOverflow: 'tooltip',
      title: '产品名称',
    },
    {
      field: 'order_start_date',
      slots: { default: 'orderWindow' },
      title: '有效接单时间',
      width: 210,
    },
    {
      field: 'provinces',
      slots: { default: 'provinces' },
      title: '服务省份',
      width: 150,
    },
    {
      field: 'exam_types',
      slots: { default: 'examTypes' },
      title: '考试类型',
      width: 170,
    },
    {
      field: 'price',
      slots: { default: 'price' },
      title: '产品定价',
      width: 190,
    },
    {
      field: 'allow_repeat',
      slots: { default: 'allowRepeat' },
      title: '重复开单',
      width: 110,
    },
    {
      field: 'is_active',
      slots: { default: 'isActive' },
      title: '状态',
      width: 100,
    },
    {
      field: 'created_at',
      slots: { default: 'createdAt' },
      title: '创建时间',
      width: 160,
    },
    {
      field: 'action',
      fixed: 'right',
      slots: { default: 'action' },
      title: '操作',
      width: 200,
    },
  ],
  data: [],
  minHeight: 200,
  pagerConfig: { enabled: false },
  rowConfig: { keyField: 'id' },
};

const [Grid, gridApi] = useVbenVxeGrid({ gridOptions });

const [ProductDrawerCmp, productDrawerApi] = useVbenDrawer({
  connectedComponent: ProductDrawer,
});

function handleSaved() {
  return loadProducts();
}

function openCreate() {
  productDrawerApi.setData({
    onSaved: handleSaved,
    year: yearFilter.value,
  }).open();
}

function openEdit(row: ServiceProduct) {
  // 编辑不带 year：年度只读，取产品自身年度
  productDrawerApi.setData({ onSaved: handleSaved, product: row }).open();
}

async function toggleActive(row: ServiceProduct) {
  try {
    await updateProduct(row.id, { is_active: !row.is_active });
    message.success(row.is_active ? '产品已停用' : '产品已启用');
    await loadProducts();
  } catch {
    // 统一提示
  }
}

async function handleDelete(row: ServiceProduct) {
  try {
    await deleteProduct(row.id);
    message.success('产品已删除');
    await loadProducts();
  } catch {
    // 已有订单的产品：后端 400 已给出「不能删除，可改为停用」的提示
  }
}

async function loadProducts() {
  if (!canManage.value) {
    loaded.value = true;
    return;
  }
  gridApi.setLoading(true);
  try {
    const list = (await getProducts({ include_inactive: true })) ?? [];
    rows.value = list;
    loadFailed.value = false;
  } catch {
    rows.value = [];
    loadFailed.value = true;
    message.error('获取产品列表失败');
  } finally {
    loaded.value = true;
    gridApi.setLoading(false);
  }
}

onMounted(loadProducts);
</script>

<template>
  <Page content-class="p-6" title="产品管理">
    <div v-if="!canManage" class="rounded-lg border border-border bg-card p-5">
      <AEmpty description="产品管理仅对管理员开放" />
    </div>
    <template v-else>
      <div class="rounded-lg border border-border bg-card">
        <!-- 卡头：左图标＋标题，右年份筛选＋新建 -->
        <div
          class="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3"
        >
          <h2 class="flex items-center gap-2 text-base font-semibold">
            <SwatchBook :size="16" />
            服务产品
          </h2>
          <div class="flex items-center gap-2">
            <AButton type="primary" @click="openCreate">
              <Plus :size="14" />
              新建产品
            </AButton>
            <ASelect
              v-model:value="yearFilter"
              :options="yearOptions"
              style="width: 140px"
            />
          </div>
        </div>

        <!-- 表体：与筛选同卡 -->
        <div class="p-5">
          <Grid>
            <template #empty>
              <template v-if="loaded">
                {{
                  loadFailed
                    ? '获取产品列表失败'
                    : '暂无产品，点击右上角「新建产品」开始维护'
                }}
              </template>
            </template>
            <template #orderWindow="{ row }">
              {{ orderWindowText(row as ServiceProduct) }}
            </template>
            <template #provinces="{ row }">
              <div class="flex flex-wrap justify-center gap-1">
                <ATag
                  v-for="p in (row as ServiceProduct).provinces_display ||
                  (row as ServiceProduct).provinces ||
                  []"
                  :key="p"
                  color="blue"
                >
                  {{ p }}
                </ATag>
              </div>
            </template>
            <template #examTypes="{ row }">
              <div class="flex flex-wrap justify-center gap-1">
                <ATag
                  v-for="t in (row as ServiceProduct).exam_types_display ||
                  (row as ServiceProduct).exam_types ||
                  []"
                  :key="t"
                >
                  {{ t }}
                </ATag>
              </div>
            </template>
            <template #price="{ row }">
              <div class="text-center">
                <div>{{ priceSummary(row as ServiceProduct) }}</div>
                <div
                  v-if="((row as ServiceProduct).price_rules || []).length > 1"
                  class="text-xs text-muted-foreground"
                >
                  共 {{ (row as ServiceProduct).price_rules.length }} 档
                </div>
              </div>
            </template>
            <template #allowRepeat="{ row }">
              <ATag
                :color="
                  (row as ServiceProduct).allow_repeat ? 'green' : 'default'
                "
              >
                {{ (row as ServiceProduct).allow_repeat ? '允许' : '不支持' }}
              </ATag>
            </template>
            <template #isActive="{ row }">
              <ATag
                :color="(row as ServiceProduct).is_active ? 'green' : 'default'"
              >
                {{ (row as ServiceProduct).is_active ? '启用' : '停用' }}
              </ATag>
            </template>
            <template #createdAt="{ row }">
              {{ formatTime((row as ServiceProduct).created_at) }}
            </template>
            <template #action="{ row }">
              <div class="flex items-center justify-center gap-2">
                <AButton
                  size="small"
                  type="primary"
                  @click="openEdit(row as ServiceProduct)"
                >
                  编辑
                </AButton>
                <AButton size="small" @click="toggleActive(row as ServiceProduct)">
                  {{ (row as ServiceProduct).is_active ? '停用' : '启用' }}
                </AButton>
                <APopconfirm
                  description="删除后不可恢复；已产生订单的产品不能删除，可改为停用。"
                  title="删除该产品？"
                  @confirm="handleDelete(row as ServiceProduct)"
                >
                  <AButton danger ghost size="small">删除</AButton>
                </APopconfirm>
              </div>
            </template>
          </Grid>
        </div>
      </div>

      <ProductDrawerCmp />
    </template>
  </Page>
</template>
