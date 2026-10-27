/**
 * core_data 模块 API - admission_data_id → admission_major_id 批量映射
 * POST /core_data/api/admission-data/resolve/
 * 入参：{ admission_data_ids: [int] }；出参：{ success, count, data: [{admission_data_id, admission_major_id}] }
 * 🔴 响应是 {success,count,data} 壳（与 RAG 不同）⇒ 用 unwrap()
 * 🔴 上限 200 条；调用方一次最多传 50 个（RAG 结果条数受限），不需分批。
 */
import { requestClient } from '#/api/request';

import { unwrap } from '#/api/workflow/unwrap';

/** 单条映射结果 */
export interface AdmissionDataResolveItem {
  admission_data_id: number;
  admission_major_id: number;
}

/** resolve 响应（{success,count,data} 壳） */
export interface AdmissionDataResolveResponse {
  success: boolean;
  count: number;
  data: AdmissionDataResolveItem[];
}

/**
 * admission_data_id → admission_major_id 批量映射
 * 只返回数据库里真实存在的；查不到的 id 不出现在 data 里，由调用方按缺失处理。
 * 🔴 显式 timeout 30_000
 */
export async function resolveAdmissionMajors(
  admissionDataIds: number[],
): Promise<AdmissionDataResolveItem[]> {
  const response = await requestClient.post<any>(
    '/core_data/api/admission-data/resolve/',
    { admission_data_ids: admissionDataIds },
    { timeout: 30_000 },
  );
  // 🔴 unwrap 已提取 response.data（即 {admission_data_id, admission_major_id} 数组）
  return unwrap<AdmissionDataResolveItem[]>(response) ?? [];
}