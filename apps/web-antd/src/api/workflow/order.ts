/**
 * Workflow 模块 API - 订单管理相关接口
 */
import { requestClient } from '#/api/request';

export interface Order {
  id: number;
  student: number;
  service_type: 'GP' | 'VP'; // GP:高职分类，VP:普通高考
  total_amount: number;
  paid_amount?: number;
  status?: 'PAID' | 'PARTIAL' | 'REFUNDED' | 'UNPAID';
  notes?: string;
  created_at?: string;
  updated_at?: string;
}

export interface Payment {
  id: number;
  order: number;
  amount: number;
  payment_method: 'ALIPAY' | 'BANK' | 'WECHAT';
  transaction_id?: string;
  pay_time?: string;
  notes?: string;
  created_at?: string;
}

/**
 * 获取学生订单列表
 */
export async function getStudentOrders(studentId: number) {
  return requestClient.get<Order[]>(
    `/workflow/api/students/${studentId}/orders/`,
  );
}

/**
 * 获取订单详情
 */
export async function getOrderDetail(orderId: number) {
  return requestClient.get<Order>(`/workflow/api/orders/${orderId}/`);
}

/**
 * 创建订单
 */
export async function createOrder(studentId: number, data: Partial<Order>) {
  return requestClient.post<Order>(
    `/workflow/api/students/${studentId}/orders/`,
    data,
  );
}

/**
 * 更新订单
 */
export async function updateOrder(orderId: number, data: Partial<Order>) {
  return requestClient.put<Order>(`/workflow/api/orders/${orderId}/`, data);
}

/**
 * 获取订单支付记录列表
 */
export async function getOrderPayments(orderId: number) {
  return requestClient.get<Payment[]>(
    `/workflow/api/orders/${orderId}/payments/`,
  );
}

/**
 * 创建支付记录
 */
export async function createPayment(orderId: number, data: Partial<Payment>) {
  return requestClient.post<Payment>(
    `/workflow/api/orders/${orderId}/payments/`,
    data,
  );
}

/**
 * 获取支付记录详情
 */
export async function getPaymentDetail(paymentId: number) {
  return requestClient.get<Payment>(`/workflow/api/payments/${paymentId}/`);
}
