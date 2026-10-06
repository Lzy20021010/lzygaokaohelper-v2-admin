/**
 * AI Analysis 模块 API - AIGC 报告生成接口
 */
import { requestClient } from '#/api/request';

export type ReportType = 'CO' | 'IN' | 'OP'; // IN:解读，OP:建议，CO:话术

export interface ReportGenerationResponse {
  content: string;
  highlights?: string[];
  generated_at: string;
}

/**
 * 获取报告（GET 优先读缓存）
 */
export async function getReport(planId: number, reportType?: ReportType) {
  return requestClient.get<ReportGenerationResponse>(
    `/ai_analysis/api/report-generation/${planId}/`,
    {
      params: { report_type: reportType },
    },
  );
}

/**
 * 重新生成报告（POST 强制刷新）
 */
export async function regenerateReport(
  planId: number,
  data: { report_type?: ReportType },
) {
  return requestClient.post<ReportGenerationResponse>(
    `/ai_analysis/api/report-generation/${planId}/`,
    data,
  );
}
