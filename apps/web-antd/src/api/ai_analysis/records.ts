/**
 * AI Analysis 模块 API - 分析记录查询接口（M4-FE-1 契约对齐）
 * 后端 AnalysisRecordView.py:113-139 构造单条字段：
 *   id / student_id / student_name / raw_demand / analysis_time / strategy / model / summary
 * 真实响应为三层分页壳：{ count, next, previous, results: { success: true, data: [...] } }
 *   ⇒ getAnalysisRecords 用 unwrapPage 取 { total, rows }。
 */
import { requestClient } from '#/api/request';

import { unwrapPage } from './unwrap';

export interface AnalysisRecordSummary {
  major_count: number;
  region_count: number;
  /** v3：办学性质（来自 dim_pref.school_nature） */
  school_nature?: null | string[];
  /** v3：办学层次（来自 dim_pref.school_level；BE-W17-5 起为数组） */
  school_level?: string[];
  /** v3：职业目标（来自 dim_pref.career_goal，可多选） */
  career_goal?: null | string[];
}

export interface AnalysisRecord {
  id: number;
  student_id: number;
  student_name: string;
  raw_demand: unknown; // 后端可为 null
  analysis_time: string | null;
  strategy: string | null;
  model: string | null;
  summary: AnalysisRecordSummary;
}

export interface AnalysisRecordsParams {
  student_id?: number;
  request_type?: string;
  page?: number;
  page_size?: number;
}

/**
 * 查询分析记录（三层分页壳解包为 { total, rows }）
 */
export async function getAnalysisRecords(
  params?: AnalysisRecordsParams,
): Promise<{ total: number; rows: AnalysisRecord[] }> {
  const response = await requestClient.get<any>(
    '/ai_analysis/api/analysis-records/',
    { params },
  );
  // 🔴 total 取自 response.count，rows 取自 response.results.data（三层）
  return unwrapPage<AnalysisRecord>(response);
}