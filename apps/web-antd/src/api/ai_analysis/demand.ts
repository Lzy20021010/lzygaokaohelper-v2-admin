/**
 * AI Analysis 模块 API - 需求量化分析接口（M4-FE-1 契约对齐）
 * POST /demand-analysis/ 的 data = DemandAnalysisResponseSerializer 平铺字段（见
 *   serializers/DemandAnalysisSerializer.py:86 起）；另有 strategy、duration 在顶层（不在 data 内）
 *   ⇒ demandAnalysis 用 unwrap 取 data 后，把顶层 strategy/duration 合并进返回值。
 * GET /demand-analysis/<sid>/ 返回 data = { raw_demand, preferences, last_analysis? }。
 */
import { requestClient } from '#/api/request';

import { unwrap } from './unwrap';

export interface DemandAnalysisRequest {
  student_id: number;
  text: string;
  admission_year?: number;
}

export interface MajorPreference {
  name: string;
  cat: string;
  lvl: string;
  pri: number;
  conf: number;
  sub?: string;
}

export interface RegionPreference {
  prv: string | null;
  cty: string | null;
  lvl: string;
  pri: number;
  rsn: string;
}

export interface ExamCategory {
  type: string;
  category: string;
  lvl: string;
  conf: number;
  admission_year: number;
  map_version: string;
}

export interface ScoreRequirement {
  exp_score: number | null;
  exp_rank: number | null;
  score_range: Record<string, number> | null;
}

export interface ConstraintRequirement {
  tuition_pref: string;
  tuition_max: number | null;
  target_region_only: boolean;
}

export interface Metadata {
  time: string;
  model: string;
  len: number;
  src: string;
  admission_year: number;
  map_version: string;
}

export interface DemandAnalysisResponse {
  major_preference: MajorPreference[];
  region_preference: RegionPreference[];
  sch_type: string | null;
  career_goal: string | null;
  score_req: ScoreRequirement | null;
  special_req: string[];
  risk_tol: string;
  exam_category: ExamCategory | null;
  constraint_req: ConstraintRequirement;
  metadata: Metadata;
}

/** 合并顶层 strategy / duration 后的返回形状 */
export interface DemandAnalysisResult extends DemandAnalysisResponse {
  strategy?: string;
  duration?: number;
}

export interface DemandAnalysisHistory {
  raw_demand: string | null;
  preferences?: Record<string, unknown>;
  last_analysis?: {
    time?: string;
    strategy?: string;
    model?: string;
    admission_year?: number;
  };
}

/**
 * 执行需求分析（data 平铺字段 + 顶层 strategy/duration 合并）
 */
export async function demandAnalysis(
  data: DemandAnalysisRequest,
): Promise<DemandAnalysisResult> {
  const response = await requestClient.post<any>(
    '/ai_analysis/api/demand-analysis/',
    data,
    { timeout: 120_000 },
  );
  // 🔴 顶层 strategy / duration 不在 data 里，需手动合并
  const body = unwrap<DemandAnalysisResponse>(response);
  return {
    ...body,
    strategy: response?.strategy,
    duration: response?.duration,
  };
}

/**
 * 获取历史分析结果（data = { raw_demand, preferences, last_analysis? }，单对象）
 */
export async function getDemandAnalysisHistory(studentId: number) {
  const response = await requestClient.get<any>(
    `/ai_analysis/api/demand-analysis/${studentId}/`,
  );
  return unwrap<DemandAnalysisHistory>(response);
}