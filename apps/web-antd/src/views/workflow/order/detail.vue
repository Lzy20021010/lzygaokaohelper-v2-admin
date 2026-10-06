<script setup lang="ts">
// TODO: 实现订单详情逻辑
// - 调用 GET /api/orders/{orderId}/ 接口
import { useRoute } from 'vue-router';

const route = useRoute();
const orderId = route.params.orderId as string;
</script>

<template>
  <div class="p-6">
    <h1 class="mb-6 text-2xl font-bold">订单详情</h1>
    <!-- TODO: 实现订单详情页面 -->
    <div class="rounded-lg bg-white p-6 shadow">
      <p>订单详情页面 - 待实现</p>
      <p class="mt-2 text-sm text-gray-500">功能：订单详细信息、支付记录列表</p>
    </div>
  </div>
</template>
