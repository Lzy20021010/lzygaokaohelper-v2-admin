/**
 * AI Analysis 模块 API - AIGC 报告生成接口（M4-FE-1 契约对齐）
 * GET/POST /report-generation/<pid>/ data = { content, highlights[] }
 *   🔴 后端 generate_report() 只产 content / highlights 两键，generated_at 恒 undefined ⇒ 类型中删除。
 */
import { requestClient } from '#/api/request';

import { unwrap } from './unwrap';

export type ReportType = 'CO' | 'IN' | 'OP'; // IN:解读，OP:建议，CO:话术

export interface ReportGenerationResponse {
  /** 🆕 后端 GET/POST 均返回，PM 实测确认 */
  title?: string;
  content: string;
  highlights?: string[];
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