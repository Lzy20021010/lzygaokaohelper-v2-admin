/**
 * Workflow 模块 API - 订单管理相关接口
 *
 * 字段契约与后端 workflow/serializers/OrderSerializers.py 对齐
 * （ServiceOrderSerializer / PaymentSerializer）。
 * 后端响应为 { success, data, count? } 包装，统一经 unwrap 解包为裸数据。
 */
import { requestClient } from '#/api/request';

import { unwrap } from './unwrap';

/** 服务类型：GP=福建高职分类考试志愿填报规划1V1咨询，VP=福建高考志愿填报规划1V1咨询 */
export type ServiceType = 'GP' | 'VP';

/** 支付状态：UP=未支付，PL=部分支付，PD=已付清，RF=已退款 */
export type PaymentStatus = 'PD' | 'PL' | 'RF' | 'UP';

/** 支付方式：WC=微信，AL=支付宝，BK=银行转账 */
export type PaymentMethod = 'AL' | 'BK' | 'WC';

/** 订单接口（对应后端 ServiceOrderSerializer） */
export interface Order {
  id: number;
  /** 学生 ID（外键 pk，只读） */
  student: number;
  /** 学生 ID（序列化器冗余字段） */
  student_id: number;
  /** 学生姓名（考生未登记姓名时为 null） */
  student_name: null | string;
  /** 咨询师用户名（学生未分配咨询师时为 null） */
  consultant_name: null | string;
  service_type: ServiceType;
  /** 服务类型中文名 */
  service_type_display: string;
  /** 服务产品 ID（未挂产品为 null） */
  product?: null | number;
  /** 服务产品名称（只读反射，未挂产品为 null） */
  product_name?: null | string;
  /** 该产品是否支持重复开单（只读反射） */
  product_allow_repeat?: boolean | null;
  /** 订单总额（DecimalField 序列化为字符串） */
  total_amount: string;
  /** 已付金额（DecimalField 序列化为字符串） */
  paid_amount: string;
  payment_status: PaymentStatus;
  /** 支付状态中文名 */
  payment_status_display: string;
  notes?: null | string;
  created_at?: string;
  updated_at?: string;
  /** 嵌套支付记录（详情/缓存路径返回） */
  payments?: Payment[];
}

/** 支付记录接口（对应后端 PaymentSerializer） */
export interface Payment {
  id: number;
  /** 订单 ID（外键 pk） */
  order: number;
  /** 订单 ID（序列化器冗余字段） */
  order_id: number;
  /** 支付金额（DecimalField 序列化为字符串） */
  amount: string;
  payment_method: PaymentMethod;
  /** 支付方式中文名 */
  payment_method_display: string;
  /** 第三方支付平台流水号 */
  transaction_id?: null | string;
  /** 支付时间 */
  pay_time?: null | string;
  notes?: null | string;
}

/**
 * 获取学生订单列表
 */
export async function getStudentOrders(studentId: number) {
  const response = await requestClient.get<any>(
    `/workflow/api/students/${studentId}/orders/`,
  );
  return unwrap<Order[]>(response);
}

/**
 * 获取订单详情
 */
export async function getOrderDetail(orderId: number) {
  const response = await requestClient.get<any>(
    `/workflow/api/orders/${orderId}/`,
  );
  return unwrap<Order>(response);
}

/**
 * 创建订单
 */
export async function createOrder(studentId: number, data: Partial<Order>) {
  const response = await requestClient.post<any>(
    `/workflow/api/students/${studentId}/orders/`,
    data,
  );
  return unwrap<Order>(response);
}

/**
 * 更新订单
 */
export async function updateOrder(orderId: number, data: Partial<Order>) {
  const response = await requestClient.put<any>(
    `/workflow/api/orders/${orderId}/`,
    data,
  );
  return unwrap<Order>(response);
}

/**
 * 获取订单支付记录列表
 */
export async function getOrderPayments(orderId: number) {
  const response = await requestClient.get<any>(
    `/workflow/api/orders/${orderId}/payments/`,
  );
  return unwrap<Payment[]>(response);
}

/**
 * 创建支付记录
 */
export async function createPayment(orderId: number, data: Partial<Payment>) {
  const response = await requestClient.post<any>(
    `/workflow/api/orders/${orderId}/payments/`,
    data,
  );
  return unwrap<Payment>(response);
}

/**
 * 获取支付记录详情
 */
export async function getPaymentDetail(paymentId: number) {
  const response = await requestClient.get<any>(
    `/workflow/api/payments/${paymentId}/`,
  );
  return unwrap<Payment>(response);
}

/**
 * 局部更新订单
 *
 * 🔴 必须用 PATCH：`updateOrder` 走 PUT（全量），而序列化器的
 * `service_type`／`student` 为必填 ⇒ 只传 `total_amount` 会被 400。
 */
export async function patchOrder(orderId: number, data: Partial<Order>) {
  const response = await requestClient.patch<any>(
    `/workflow/api/orders/${orderId}/`,
    data,
  );
  return unwrap<Order>(response);
}

/**
 * 更新支付记录（后端改后自动重算订单已付金额与状态）
 *
 * 🔴 必须用 PATCH：后端 PaymentSerializer 的 `order` 为必填，PUT 局部更新会 400
 * `{"order":["该字段是必填项。"]}`（FE-W21-29 R6 实测）。
 */
export async function updatePayment(
  paymentId: number,
  data: Partial<Payment>,
) {
  const response = await requestClient.patch<any>(
    `/workflow/api/payments/${paymentId}/`,
    data,
  );
  return unwrap<Payment>(response);
}

/** 删除支付记录（后端删后自动重算订单已付金额与状态） */
export async function deletePayment(paymentId: number) {
  const response = await requestClient.delete<any>(
    `/workflow/api/payments/${paymentId}/`,
  );
  return unwrap<null>(response);
}
