/**
 * RAG 检索 API
 * POST /rag/api/search/
 * 响应：{ query, count, truncated, degraded, message, results: [...] }
 * 🔴 顶层是裸对象（非 {success,data} 壳）⇒ 禁再 unwrap()
 * 🔴 请求体只准传 query/criteria/top_k/strategy/structured_mode/include_raw/include_numeric/student_id；
 *    传 query_vector 或 output_fields 会 400。
 */
import { requestClient } from '#/api/request';

/** RAG 检索项 raw 六键（全是字符串或 null，如 "524"），显示数字时自行 Number() 并处理 null */
export interface RagRawData {
  planned_enrollment?: null | string;
  highest_score?: null | string;
  lowest_score?: null | string;
  average_score?: null | string;
  admission_rank?: null | string;
  tuition_fee?: null | string;
}

/** RAG 检索结果项 */
export interface RagSearchItem {
  /** 🔴 主键，不是 admission_major_id */
  admission_data_id: number;
  university_name: string;
  major_name: string;
  admission_year: number;
  exam_type: string;
  candidate_type_display: string;
  /** 检索相关度，不是录取分 */
  score: number;
  citation: string;
  citation_incomplete?: boolean;
  missing_fields?: string[];
  /** BE-W15-2：展示补充键（候选池列表用；缺失时后端给 null） */
  admission_major_id?: null | number;
  project_code?: null | string;
  project_name?: null | string;
  admission_major_code?: null | string;
  /** BE-W15-2：参考折算键（后端按候选池同口径计算；算不出为 null） */
  ref_rank?: null | number;
  ref_score?: null | number;
  /** 档位建议（后端按候选池同口径算；算不出为 null） */
  suggest_band?: null | string;
  /** 实际后端把展示补充键放在 source 子对象（与顶层并存时以顶层为准） */
  source?: null | {
    admission_major_id?: null | number;
    project_code?: null | string;
    project_name?: null | string;
    admission_major_code?: null | string;
  };
  /** include_raw:true 时存在 */
  raw?: null | RagRawData;
}

/** RAG 检索请求体 */
export interface RagSearchPayload {
  query: string;
  criteria?: Record<string, string | number>;
  top_k?: number;
  strategy?: string;
  structured_mode?: string;
  include_raw?: boolean;
  include_numeric?: boolean;
  /** 传考生 ID 时后端补 ref_rank / ref_score */
  student_id?: number;
}

/** RAG 检索响应（裸对象） */
export interface RagSearchResponse {
  query: string;
  count: number;
  truncated: boolean;
  degraded: boolean;
  message: string;
  results: RagSearchItem[];
}

/**
 * RAG 检索
 * 🔴 显式 timeout 60_000（实测一次检索 4.4s，默认 10s 太贴边）
 */
export async function ragSearch(
  payload: RagSearchPayload,
): Promise<RagSearchResponse> {
  const response = await requestClient.post<any>('/rag/api/search/', payload, {
    timeout: 60_000,
  });
  return response as RagSearchResponse;
}