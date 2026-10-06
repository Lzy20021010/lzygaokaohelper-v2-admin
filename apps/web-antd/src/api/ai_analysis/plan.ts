/**
 * AI Analysis 模块 API - 志愿方案生成接口
 */
import { requestClient } from '#/api/request';

export type RiskPreference = 'aggressive' | 'balanced' | 'conservative'; // 激进/稳健/保守

export interface PlanGenerationRequest {
  student_id: number;
  risk_preference: RiskPreference;
  plan_name?: string;
}

export interface PlanGenerationData {
  optimal_plan: Array<{
    gradient: 'rush' | 'safe' | 'stable';
    major: string;
    probability: number;
    university: string;
  }>;
  success_rate: number;
  gradient_distribution: {
    rush: number;
    safe: number;
    stable: number;
  };
}

export interface PlanGenerationResponse {
  message: string;
  data: PlanGenerationData;
  plan_id: number;
}

/**
 * 生成最优方案
 */
export async function generatePlan(data: PlanGenerationRequest) {
  return requestClient.post<PlanGenerationResponse>(
    '/ai_analysis/api/plan-generation/',
    data,
  );
}

/**
 * 获取已生成方案
 */
export async function getGeneratedPlans(studentId: number) {
  return requestClient.get<PlanGenerationResponse[]>(
    `/ai_analysis/api/plan-generation/${studentId}/`,
  );
}

/**
 * 获取参考数据
 */
export async function getPlanReferenceData(studentId: number) {
  return requestClient.get(
    `/ai_analysis/api/plan-generation/${studentId}/reference/`,
  );
}
