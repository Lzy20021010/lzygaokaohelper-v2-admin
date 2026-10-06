/**
 * AI Analysis 模块 API - 录取概率预测接口
 */
import { requestClient } from '#/api/request';

export type GradientType = 'rush' | 'safe' | 'stable'; // 冲/稳/保

export interface SinglePredictionRequest {
  student_id: number;
  admission_major_id: number;
  use_student_score?: boolean;
  score?: number;
  rank?: number;
  admission_year?: number;
}

export interface PredictionResult {
  probability: number;
  gradient: GradientType;
  gradient_label: string; // "冲刺" | "稳妥" | "保底"
  confidence: number;
  scenario?: number;
  model_version?: number;
}

export interface BatchPredictionRequest {
  student_id: number;
  admission_major_ids: number[];
}

export interface BatchPredictionResponse {
  predictions: PredictionResult[];
  gradient_distribution: {
    rush: number;
    safe: number;
    stable: number;
  };
}

/**
 * 单专业预测
 */
export async function singlePrediction(data: SinglePredictionRequest) {
  return requestClient.post<PredictionResult>(
    '/ai_analysis/api/admission-prediction/',
    data,
  );
}

/**
 * 批量预测
 */
export async function batchPrediction(data: BatchPredictionRequest) {
  return requestClient.post<BatchPredictionResponse>(
    '/ai_analysis/api/batch-prediction/',
    data,
  );
}
