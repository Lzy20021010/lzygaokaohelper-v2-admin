/**
 * AI Analysis 模块 API - 志愿方案生成接口（M4-FE-1 契约对齐）
 * POST /plan-generation/ data = 方案内容，plan_id 在顶层（不在 data 内）
 * GET  /plan-generation/<sid>/reference/ data = { student_id, student_name, exam_type,
 *        exam_type_display, total_count, reference_list[] }
 */
import { requestClient } from '#/api/request';

import { unwrap } from './unwrap';

export interface PlanGenerationRequest {
  student_id: number;
}

export interface PlanContent {
  student_id: number;
  student_name: string;
  exam_type: string;
  optimal_plan: Array<Record<string, unknown>>;
  gradient_distribution: {
    rush: number;
    safe: number;
    stable: number;
  };
  total_slots: number;
  generated_at: string;
}

export interface GeneratePlanResult {
  planId?: number; // 🔴 不落库后恒为 undefined（保留字段仅为兼容）
  data: PlanContent;
}

// 参考数据的元素为后端未结构化 dict（本笔只做契约对齐，不细剖结构）
export type PlanReferenceItem = Record<string, unknown>;

export interface PlanReferenceResponse {
  student_id: number;
  student_name: string;
  exam_type: string;
  exam_type_display: string;
  total_count: number;
  reference_list: PlanReferenceItem[];
}

/**
 * 生成最优方案（plan_id 从顶层取，不在 data 里）
 */
export async function generatePlan(
  data: PlanGenerationRequest,
): Promise<GeneratePlanResult> {
  const response = await requestClient.post<any>(
    '/ai_analysis/api/plan-generation/',
    data,
    { timeout: 120_000 },
  );
  const payload = unwrap<PlanContent>(response);
  // 🔴 plan_id 在顶层
  return { planId: response?.plan_id, data: payload };
}

/**
 * 获取参考数据
 */
export async function getPlanReferenceData(studentId: number) {
  const response = await requestClient.get<any>(
    `/ai_analysis/api/plan-generation/${studentId}/reference/`,
  );
  return unwrap<PlanReferenceResponse>(response);
}

/**
 * 志愿上限配置（按考试类型）：后端 settings 可调，前端只读
 * GET /plan-config/ data = { volunteer_slots: { GK: 40, VE: 30 } }
 */
export async function getPlanConfig(): Promise<{
  volunteer_slots: Record<string, number>;
}> {
  const response = await requestClient.get<any>(
    '/ai_analysis/api/plan-config/',
  );
  const payload = unwrap<{ volunteer_slots: Record<string, number> }>(
    response,
  );
  return payload ?? { volunteer_slots: {} };
}