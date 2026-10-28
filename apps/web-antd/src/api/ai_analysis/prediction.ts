/**
 * AI Analysis 模块 API - 梯度预测接口（不计算概率）
 * POST /admission-prediction/ data = { gradient, confidence, model_version, scenario }（另有顶层 admission_major_id）
 * POST /batch-prediction/ data = { total, rush_count, stable_count, safe_count, predictions[] }
 *   ⇒ batchPrediction 保留前端更易用的 gradient_distribution 形状，在 api 内做显式映射（rush←rush_count…）。
 */
import { requestClient } from '#/api/request';

import { unwrap } from './unwrap';

// 🔴 四档：rush=冲 stable=稳 safe=保 pillow=垫。GradientCalculator 只出前三档，PlanGenerator 会出 pillow，前端必须认第四档。
export type GradientType = 'pillow' | 'rush' | 'safe' | 'stable'; // 冲/稳/保/垫

export interface SinglePredictionRequest {
  student_id: number;
  admission_major_id: number;
  use_student_score?: boolean;
  score?: number;
  rank?: number;
  admission_year?: number;
}

export interface PredictionResult {
  gradient: GradientType | null; // 科类不匹配时后端返 null（实测）
  gradient_label: string; // "冲刺" | "稳妥" | "保底" | "垫"
  confidence: number;
  scenario?: number;
  model_version?: string; // 后端实为 "score-gap-rule-v1"（docstring 实证）
  score_gap?: null | number; // 后端返回，页面要展示
  hist_years_used?: number[]; // 后端返回，页面可展示「参考年份」
  rank_anchors?: any[]; // 后端返回，页面不展示，仅类型对齐
}

export interface BatchPredictionRequest {
  student_id: number;
  admission_major_ids: number[];
}

export interface BatchPredictionItem {
  admission_major_id: number;
  gradient: GradientType;
  gradient_label?: string;
  confidence?: number;
  score_gap?: number | null;
  scenario?: number;
  error?: string;
}

export interface BatchPredictionResponse {
  total: number; // 后端有，前端此前漏了
  predictions: BatchPredictionItem[];
  gradient_distribution: {
    rush: number;
    safe: number;
    stable: number;
  };
}

/** 后端 batch-prediction 原始 data 形状（仅本函数使用） */
interface BatchPredictionRaw {
  total: number;
  rush_count: number;
  stable_count: number;
  safe_count: number;
  predictions: BatchPredictionItem[];
}

/**
 * 单专业预测（data = PredictionResult）
 */
export async function singlePrediction(data: SinglePredictionRequest) {
  const response = await requestClient.post<any>(
    '/ai_analysis/api/admission-prediction/',
    data,
  );
  return unwrap<PredictionResult>(response);
}

/**
 * 批量预测（后端给 rush_count/stable_count/safe_count，显式映射回 gradient_distribution）
 */
export async function batchPrediction(
  data: BatchPredictionRequest,
): Promise<BatchPredictionResponse> {
  const response = await requestClient.post<any>(
    '/ai_analysis/api/batch-prediction/',
    data,
  );
  // 🔴 保留前端更易用的形状，不改类型去迁就后端
  const raw = unwrap<BatchPredictionRaw>(response);
  return {
    total: raw.total,
    predictions: raw.predictions ?? [],
    gradient_distribution: {
      rush: raw.rush_count,
      safe: raw.safe_count,
      stable: raw.stable_count,
    },
  };
}