/**
 * AI Analysis 模块 API - 分析记录查询接口
 */
import { requestClient } from '#/api/request';

export type RequestType = 'DM' | 'PA' | 'PD' | 'RG' | 'RP'; // DM:需求，RG:预测，PD:批量，PA:方案，RP:报告
export type RecordStatus = 'CL' | 'FA' | 'PE' | 'PR'; // 待处理/处理中/已完成/失败

export interface AnalysisRecord {
  id: number;
  student?: number;
  request_type: RequestType;
  status: RecordStatus;
  created_at: string;
  duration?: number;
  strategy?: string;
}

export interface AnalysisRecordsParams {
  student_id?: number;
  request_type?: RequestType;
}

/**
 * 查询分析记录
 */
export async function getAnalysisRecords(params?: AnalysisRecordsParams) {
  return requestClient.get<AnalysisRecord[]>(
    '/ai_analysis/api/analysis-records/',
    { params },
  );
}
