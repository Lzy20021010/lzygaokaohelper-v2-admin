/**
 * AI Analysis 模块 API - 需求量化分析接口
 */
import { requestClient } from '#/api/request';

export interface DemandAnalysisRequest {
  student_id: number;
  text: string;
  admission_year?: number;
}

export interface PreferenceResult {
  major_preference?: string[];
  region_preference?: string[];
  school_type_preference?: string[];
  cost_sensitivity?: 'high' | 'low' | 'medium';
}

export interface DemandAnalysisResponse {
  preferences: PreferenceResult;
  metadata: {
    duration: number;
    src: 'bert' | 'qwen' | 'rule';
  };
}

export interface DemandAnalysisHistory {
  id: number;
  student: number;
  request_text: string;
  result?: DemandAnalysisResponse;
  strategy?: 'bert' | 'qwen' | 'rule';
  duration?: number;
  created_at?: string;
}

/**
 * 执行需求分析
 */
export async function demandAnalysis(data: DemandAnalysisRequest) {
  return requestClient.post<DemandAnalysisResponse>(
    '/ai_analysis/api/demand-analysis/',
    data,
  );
}

/**
 * 获取历史分析结果
 */
export async function getDemandAnalysisHistory(studentId: number) {
  return requestClient.get<DemandAnalysisHistory[]>(
    `/ai_analysis/api/demand-analysis/${studentId}/`,
  );
}
