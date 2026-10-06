/**
 * Workflow 模块 API - 志愿方案管理相关接口
 */
import { requestClient } from '#/api/request';

export type PlanType = 'CS' | 'SD'; // CS:咨询师，SD:考生

export interface PlanContent {
  optimal_plan?: Array<{
    gradient?: 'rush' | 'safe' | 'stable';
    major: string;
    probability?: number;
    university: string;
  }>;
  success_rate?: number;
  gradient_distribution?: {
    rush: number;
    safe: number;
    stable: number;
  };
}

export interface Plan {
  id: number;
  student: number;
  name: string;
  type: PlanType;
  content: PlanContent;
  is_final: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface ExportParams {
  format: 'excel' | 'pdf' | 'word';
  template?: 'custom' | 'standard';
}

export interface BatchExportParams {
  plan_ids: number[];
  format: 'excel' | 'pdf' | 'word';
  is_final_only?: boolean;
}

/**
 * 获取学生方案列表
 */
export async function getStudentPlans(studentId: number) {
  return requestClient.get<Plan[]>(
    `/workflow/api/students/${studentId}/plans/`,
  );
}

/**
 * 获取方案详情
 */
export async function getPlanDetail(planId: number) {
  return requestClient.get<Plan>(`/workflow/api/plans/${planId}/`);
}

/**
 * 创建方案
 */
export async function createPlan(studentId: number, data: Partial<Plan>) {
  return requestClient.post<Plan>(
    `/workflow/api/students/${studentId}/plans/`,
    data,
  );
}

/**
 * 更新方案
 */
export async function updatePlan(planId: number, data: Partial<Plan>) {
  return requestClient.put<Plan>(`/workflow/api/plans/${planId}/`, data);
}

/**
 * 删除方案
 */
export async function deletePlan(planId: number) {
  return requestClient.delete(`/workflow/api/plans/${planId}/`);
}

/**
 * 导出单个方案
 */
export async function exportPlan(planId: number, params: ExportParams) {
  return requestClient.post<Blob>(
    `/workflow/api/plans/${planId}/export/`,
    params,
    {
      responseType: 'blob',
    },
  );
}

/**
 * 批量导出方案
 */
export async function batchExportPlans(params: BatchExportParams) {
  return requestClient.post<Blob>('/workflow/api/plans/batch-export/', params, {
    responseType: 'blob',
  });
}
