/**
 * AI Analysis 模块 API - 需求量化分析接口（BE-W16-1 契约 v3 对齐）
 * POST /demand-analysis/ 的 data = DemandAnalysisResponseSerializer 平铺字段
 *   （major_preference / region_preference / dim_pref / metadata）
 *   另有 dropped、catalog_unverified、strategy、duration 在**顶层**（不在 data 内）
 *   ⇒ demandAnalysis 用 unwrap 取 data 后，把顶层四个键合并进返回值。
 * GET /demand-analysis/<sid>/ 返回 data = { raw_demand, preferences, last_analysis? }。
 */
import { requestClient } from '#/api/request';

import { unwrap } from './unwrap';

export interface DemandAnalysisRequest {
  student_id: number;
  text: string;
  admission_year?: number;
  /** 报考批次：当前仅开放专科批（传 UG 后端返 400「本科批暂未开放」） */
  batch?: 'JC';
  /** 用户主动重跑时绕过需求分析结果缓存（POST body 透传给后端） */
  force?: boolean;
}

export interface MajorPreference {
  name: string;
  /** 专业大类名称（如「电子与信息大类」） */
  cat: string;
  /** 专业小类名称（大类级条目为空串） */
  sub: string;
  /** 粒度：EX 专业 / SC 小类 / CA 大类（v3 已无 KY） */
  lvl: string;
  pri: number;
  conf: number;
}

export interface RegionPreference {
  prv: string | null;
  cty: string | null;
  lvl: string;
  pri: number;
  rsn: string;
}

/** v3 候选维度偏好：8 键，与后端 DimPrefSerializer 一一对应 */
export interface DimPref {
  /** 办学性质 PU/PR/SF/HM/OB（进候选池） */
  school_nature: string[];
  /** 办学层次 UG/JC（进候选池；当前恒 JC） */
  school_level: string[];
  /** 院校类别 98/21/DF（仅参考，不进候选池） */
  school_category: string[];
  /** 招生类别（进候选池） */
  candidate_categories: string[];
  /** 收费标准上限（元/年，进候选池） */
  tuition_max: number | null;
  /** 职业目标（报告口径参考，可多选） */
  career_goal: string[];
  /** 特殊要求（仅参考，不进候选池） */
  special_req: string[];
  /** 其他（仅参考，不进候选池） */
  other: string[];
}

export interface Metadata {
  time: string;
  model: string;
  len: number;
  src: string;
  admission_year: number;
  map_version: string;
  /** v3：本次分析所用批次 */
  batch?: string;
}

/** 未入专科目录被剔除的条目（reason 目前恒为 not_in_catalog） */
export interface DroppedMajor {
  name: string;
  reason: string;
}

export interface DemandAnalysisResponse {
  major_preference: MajorPreference[];
  region_preference: RegionPreference[];
  dim_pref: DimPref;
  metadata: Metadata;
  dropped?: DroppedMajor[];
  /** 仅本科批会出现；当前恒 false */
  catalog_unverified?: boolean;
  /** Q-12：语义矛盾提示（只提示不阻断） */
  conflicts?: Array<{ code?: string; level?: string; message?: string }>;
}

/** 合并顶层 strategy / duration / dropped / catalog_unverified 后的返回形状 */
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
 * 执行需求分析（data 平铺字段 + 顶层四键合并）
 */
export async function demandAnalysis(
  data: DemandAnalysisRequest,
): Promise<DemandAnalysisResult> {
  const response = await requestClient.post<any>(
    '/ai_analysis/api/demand-analysis/',
    data,
    { timeout: 120_000 },
  );
  // 🔴 顶层 dropped / catalog_unverified / strategy / duration 不在 data 里，需手动合并
  const body = unwrap<DemandAnalysisResponse>(response);
  return {
    ...body,
    catalog_unverified: response?.catalog_unverified ?? body.catalog_unverified ?? false,
    dropped: response?.dropped ?? body.dropped ?? [],
    duration: response?.duration,
    strategy: response?.strategy,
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
