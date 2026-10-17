<script setup lang="ts">
/**
 * FE-2 · 订单列表页（考生中心化，QA-1 方案 B）
 * 路由：/workflow/students/:studentId/orders（由 FE-A1 建立，本页不改路由）
 * 数据：GET /workflow/api/students/{studentId}/orders/（FE-A0 已解包，裸 Order[]）
 * 只读页：无写操作；统计条前端聚合（不调 /api/orders/statistics/，该接口未注册）
 */
import type { Order, PaymentStatus } from '#/api/workflow/order';

import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';

import {
  Button as AButton,
  Empty as AEmpty,
  Spin as ASpin,
  Table as ATable,
  Tag as ATag,
  message,
} from 'ant-design-vue';

import { getStudentOrders } from '#/api/workflow/order';
import { getStudentDetail } from '#/api/workflow/student';

const route = useRoute();
const router = useRouter();

// 考生上下文来自路由参数（FE-A1：参数名固定 studentId，页内不做考生选择器）
const studentId = route.params.studentId as string;

// ===== 状态 =====
const orders = ref<Order[]>([]);
const studentName = ref<string>('');
const loading = ref(false);
const loaded = ref(false); // 首次加载完成标记，用于区分加载态与空态

// ===== 统计条：前端按列表聚合 =====
const stats = computed(() => {
  const total = orders.value.reduce(
    (sum, o) => sum + Number(o.total_amount || 0),
    0,
  );
  const paid = orders.value.reduce(
    (sum, o) => sum + Number(o.paid_amount || 0),
    0,
  );
  return {
    count: orders.value.length,
    total: total.toFixed(2),
    paid: paid.toFixed(2),
    unpaid: (total - paid).toFixed(2),
  };
});

// ===== 格式化 =====
/** 金额：后端字符串 → ¥ + 两位小数 */
function formatAmount(value: null | number | string | undefined) {
  return `¥${Number(value || 0).toFixed(2)}`;
}

/** 支付状态着色：未支付(UP)红、部分支付(PL)橙、已付清(PD)绿、已退款(RF)灰 */
const STATUS_COLORS: Record<PaymentStatus, string> = {
  PD: 'green',
  PL: 'orange',
  RF: 'default',
  UP: 'red',
};

/** 创建时间：ISO → 本地可读（YYYY-MM-DD HH:mm） */
function formatTime(value: null | string | undefined) {
  if (!value) return '-';
  return value.replace('T', ' ').slice(0, 16);
}

// ===== 表格列定义 =====
const columns = [
  { dataIndex: 'id', title: '订单号', width: 90 },
  { dataIndex: 'service_type_display', ellipsis: true, title: '服务类型' },
  { dataIndex: 'total_amount', title: '订单总额', width: 130 },
  { dataIndex: 'paid_amount', title: '已付金额', width: 130 },
  { dataIndex: 'payment_status', title: '支付状态', width: 110 },
  { dataIndex: 'consultant_name', title: '咨询师', width: 120 },
  { dataIndex: 'created_at', title: '创建时间', width: 150 },
  { dataIndex: 'action', fixed: 'right' as const, title: '操作', width: 120 },
];

// ===== 数据加载 =====
async function loadStudentName() {
  try {
    // getStudentDetail 返回整个响应体 { success, data }，由调用方提取（沿用 student.ts 既定做法）
    const response: any = await getStudentDetail(Number(studentId));
    const data = response?.data ?? response;
    studentName.value = data?.name || '';
  } catch {
    // 标题降级为仅显示 ID，不阻塞订单列表加载
    studentName.value = '';
  }
}

async function loadOrders() {
  loading.value = true;
  try {
    orders.value = (await getStudentOrders(Number(studentId))) ?? [];
  } catch {
    orders.value = [];
    message.error('获取订单列表失败');
  } finally {
    loading.value = false;
    loaded.value = true;
  }
}

// ===== 跳转 =====
function handleBackToStudent() {
  router.push(`/workflow/students/${studentId}/detail`);
}

function handleViewDetail(record: Order) {
  router.push(`/workflow/students/${studentId}/orders/${record.id}/detail`);
}

onMounted(() => {
  loadStudentName();
  loadOrders();
});
</script>

<template>
  <Page
    content-class="p-6"
    description="查看名下订单与支付状态"
    title="订单管理"
  >
    <!-- ① 考生信息条（替代旧版考生选择器，QA-1 方案 B） -->
    <div class="mb-6 rounded-lg bg-white px-6 py-4 shadow">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <i class="lucide-user-circle text-2xl text-blue-600"></i>
          <div>
            <span class="text-lg font-semibold">
              {{ studentName || '未命名考生' }}
            </span>
            <span class="ml-2 text-sm text-gray-500">
              （考生 ID：{{ studentId }}）
            </span>
          </div>
        </div>
        <AButton @click="handleBackToStudent">
          <i class="lucide-arrow-left"></i>
          返回考生详情
        </AButton>
      </div>
    </div>

    <!-- ② 统计条（前端按列表聚合，不调后端 statistics 接口） -->
    <div class="mb-6 rounded-lg bg-white p-6 shadow">
      <h2 class="mb-4 flex items-center text-lg font-semibold">
        <i class="lucide-bar-chart-2 mr-2"></i>
        订单统计
      </h2>
      <div class="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div class="rounded-lg border p-4">
          <div class="text-sm text-gray-500">订单数</div>
          <div class="mt-1 text-2xl font-bold">{{ stats.count }}</div>
        </div>
        <div class="rounded-lg border p-4">
          <div class="text-sm text-gray-500">总额</div>
          <div class="mt-1 text-2xl font-bold">¥{{ stats.total }}</div>
        </div>
        <div class="rounded-lg border p-4">
          <div class="text-sm text-gray-500">已付</div>
          <div class="mt-1 text-2xl font-bold text-green-600">
            ¥{{ stats.paid }}
          </div>
        </div>
        <div class="rounded-lg border p-4">
          <div class="text-sm text-gray-500">未付</div>
          <div class="mt-1 text-2xl font-bold text-red-500">
            ¥{{ stats.unpaid }}
          </div>
        </div>
      </div>
    </div>

    <!-- ③ 订单表格（三态：loading / 空态 / 数据） -->
    <div class="rounded-lg bg-white p-6 shadow">
      <h2 class="mb-4 flex items-center text-lg font-semibold">
        <i class="lucide-shopping-cart mr-2"></i>
        订单列表
      </h2>

      <ASpin :spinning="loading">
        <AEmpty
          v-if="loaded && orders.length === 0"
          description="该考生暂无订单"
        />
        <ATable
          v-else
          :columns="columns"
          :data-source="orders"
          :loading="loading"
          :pagination="false"
          bordered
          row-key="id"
          :scroll="{ x: 1000 }"
        >
          <template #bodyCell="{ column, record }">
            <!-- 金额列 -->
            <template v-if="column.dataIndex === 'total_amount'">
              {{ formatAmount((record as Order).total_amount) }}
            </template>
            <template v-else-if="column.dataIndex === 'paid_amount'">
              {{ formatAmount((record as Order).paid_amount) }}
            </template>
            <!-- 支付状态：中文 + 着色 -->
            <template v-else-if="column.dataIndex === 'payment_status'">
              <ATag :color="STATUS_COLORS[(record as Order).payment_status]">
                {{ (record as Order).payment_status_display }}
              </ATag>
            </template>
            <!-- 咨询师可空 -->
            <template v-else-if="column.dataIndex === 'consultant_name'">
              {{ (record as Order).consultant_name || '-' }}
            </template>
            <!-- 创建时间 -->
            <template v-else-if="column.dataIndex === 'created_at'">
              {{ formatTime((record as Order).created_at) }}
            </template>
            <!-- 行操作：查看详情 -->
            <template v-else-if="column.dataIndex === 'action'">
              <AButton
                size="small"
                type="primary"
                @click="handleViewDetail(record as Order)"
              >
                <i class="lucide-eye"></i>
                查看详情
              </AButton>
            </template>
          </template>
        </ATable>
      </ASpin>
    </div>
  </Page>
</template>
