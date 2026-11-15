/**
 * Workflow 模块 API - 考生进度派生事实
 *
 * 服务进度表已下线（BE-W21-22）。本条只返回工作台七段进度条无法自行推导的
 * 一项事实：该考生是否已有付清的服务订单。
 *
 * 后端：workflow/views/StudentDetailView.py → StudentProgressView
 * 响应为 { success, data } 包装，经 unwrap 解包为裸数据。
 * 🔴 后端只返回 is_paid 一个布尔，不含任何订单明细，前端也不得据此展示订单信息。
 */
import { requestClient } from '#/api/request';

import { unwrap } from './unwrap';

export interface StudentProgress {
  /** 是否已有付清的服务订单（后端按 payment_status='PD' 派生） */
  is_paid: boolean;
}

/**
 * 获取考生进度派生事实
 */
export async function getStudentProgress(studentId: number) {
  const response = await requestClient.get<any>(
    `/workflow/api/students/${studentId}/progress/`,
  );
  return unwrap<StudentProgress>(response);
}
