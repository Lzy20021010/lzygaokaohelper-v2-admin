// Workflow 模块 API - 考情参数审定（M4-3-OC-9c 后端半已验收：c092cf4）
import { requestClient } from '#/api/request';

export type ParamStatus = 'auto' | 'needs_mark' | 'reviewed';

export interface ExamYearParam {
  id: number;
  exam_type: 'GK' | 'VE';
  candidate_type: string;
  admission_year: number;
  param_key: string;
  status: ParamStatus;
  suggested_value: null | number;      // 🔴 后端 JSONField，实测仅 int/float/null
  reviewed_value: null | number;
  effective_value: null | number;      // 后端 @property，只读
  source: null | string;
  formula: null | string;
  reason: null | string;
  source_year: null | number;
  fallback: boolean;
  alt: null | Record<string, any>;
  calc_snapshot: null | Record<string, any>;
  reviewed_by: null | number;
  reviewed_by_name: null | string;
  reviewed_at: null | string;
  note: null | string;
  created_at?: string;
  updated_at?: string;
  combo: { exam_type: string; candidate_type: string; admission_year: number };
}

export interface ComboStat {
  exam_type: string;
  candidate_type: string;
  admission_year: number;
  total: number;
  n_auto: number;
  n_needs_mark: number;
  n_reviewed: number;
}

export interface ExamYearParamListResult {
  count: number;
  combos: ComboStat[];
  results: ExamYearParam[];
}

export interface ExamYearParamListParams {
  exam_type?: string;
  candidate_type?: string;
  admission_year?: number | string;
  status?: ParamStatus;
  param_key?: string;
}

// 🔴 不用 unwrap()：本接口无 {success, data} 包装，request 已配 responseReturn:'body'
export async function getExamParamList(
  params: ExamYearParamListParams = {},
): Promise<ExamYearParamListResult> {
  return requestClient.get<ExamYearParamListResult>(
    '/workflow/api/exam-params/',
    { params },
  );
}

// 🔴 body 只允许 {value, note}；传 decisions/items/params/ids 一律 400
export async function reviewExamParam(
  id: number,
  payload: { note?: string; value: null | number },
): Promise<ExamYearParam> {
  return requestClient.post<ExamYearParam>(
    `/workflow/api/exam-params/${id}/review/`,
    payload,
  );
}

export async function recalculateExamParams(
  payload: { candidate_type?: string; exam_type?: string; year?: number } = {},
): Promise<{ summary: string[]; updated: number }> {
  return requestClient.post<{ summary: string[]; updated: number }>(
    '/workflow/api/exam-params/recalculate/',
    payload,
  );
}