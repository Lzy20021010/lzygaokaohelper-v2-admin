/**
 * AI Analysis 模块 API - AIGC 报告生成接口（M4-FE-1 契约对齐）
 * GET/POST /report-generation/<pid>/
 *   后端实测返回 9 键：title / content / plan_id / plan_name / plan_type /
 *   highlights / report_type / suggestions / generated_at。
 *   🔴 旧注释称 generated_at 恒为 undefined，已被 PM 实测推翻，勿再引用。
 */
import { requestClient } from '#/api/request';

import { unwrap } from './unwrap';

export type ReportType = 'CO' | 'IN' | 'OP'; // IN:解读，OP:建议，CO:话术

export interface ReportGenerationResponse {
  /** 🆕 后端 GET/POST 均返回，PM 实测确认 */
  title?: string;
  content: string;
  highlights?: string[];
  /** 生成时间，Python isoformat（如 `2026-10-27T16:51:48.502884`），无时区标记 */
  generated_at?: string;
}

/**
 * 获取报告（GET 优先读缓存）
 */
export async function getReport(planId: number, reportType?: ReportType) {
  const response = await requestClient.get<any>(
    `/ai_analysis/api/report-generation/${planId}/`,
    {
      params: { report_type: reportType },
      timeout: 120_000,
    },
  );
  return unwrap<ReportGenerationResponse>(response);
}

/**
 * 重新生成报告（POST 强制刷新）
 */
export async function regenerateReport(
  planId: number,
  data: { report_type?: ReportType },
) {
  const response = await requestClient.post<any>(
    `/ai_analysis/api/report-generation/${planId}/`,
    data,
    { timeout: 120_000 },
  );
  return unwrap<ReportGenerationResponse>(response);
}