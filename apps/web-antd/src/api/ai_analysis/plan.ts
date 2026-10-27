/**
 * AI Analysis 模块 API - 志愿方案生成接口（M4-FE-1 契约对齐）
 * POST /plan-generation/ data = 方案内容，plan_id 在顶层（不在 data 内）
 * GET  /plan-generation/<sid>/ 返回【单个】latest_plan.content，source 在顶层（'database'/'cache'）
 *   ⇒ 原数组语义函数已更名 getLatestPlan（返回单方案，非数组）
 * GET  /plan-generation/<sid>/reference/ data = { student_id, student_name, exam_type,
 *        exam_type_display, total_count, reference_list[] }
 */
import { requestClient } from '#/api/request';

import { unwrap } from './unwrap';

export type RiskPreference = 'aggressive' | 'balanced' | 'conservative'; // 激进/稳健/保守

export interface PlanGenerationRequest {
  student_id: number;
  risk_preference: RiskPreference;
  plan_name?: string;
}

export interface PlanContent {
  student_id: number;
  student_name: string;
  exam_type: string;
  risk_preference: string;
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
  planId: number; // 🔴 顶层 plan_id
  data: PlanContent;
}

export interface LatestPlanResult {
  content: PlanContent;
  source: 'cache' | 'database'; // 🔴 顶层 source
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
 * 获取最近一个方案（GET 返回单个 latest_plan.content，非数组；source 在顶层）
 */
export async function getLatestPlan(
  studentId: number,
): Promise<LatestPlanResult> {
  const response = await requestClient.get<any>(
    `/ai_analysis/api/plan-generation/${studentId}/`,
  );
  const content = unwrap<PlanContent>(response);
  return { content, source: response?.source ?? 'database' };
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