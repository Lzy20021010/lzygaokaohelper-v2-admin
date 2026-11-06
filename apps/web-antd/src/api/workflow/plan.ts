/**
 * Workflow 模块 API - 志愿方案管理相关接口
 *
 * 字段契约与后端 workflow/serializers/PlanSerializers.py（PlanSerializer）
 * 及 workflow/models/PlanModel.py 对齐。
 * 后端响应为 { success, data } 包装，统一经 unwrap 解包为裸数据。
 */
import { requestClient } from '#/api/request';

import { unwrap } from './unwrap';

/** 方案类型：AI=AI生成方案，CS=高考咨询师方案，SD=考生最终方案 */
export type PlanType = 'AI' | 'CS' | 'SD';

/** 导出格式（后端 PlanExportView 支持 pdf|word|excel） */
export type ExportFormat = 'excel' | 'pdf' | 'word';

/** 代表分差明细（旧数据形态：score_gap 可能是对象而非标量） */
export interface ScoreGapDetail {
  band?: null | string;
  gaps?: Record<string, number>;
  /** 代表分差（标量，前端应只展示此字段） */
  gap_rep?: null | number;
  n_used?: null | number;
  student_rank?: null | number;
  [key: string]: any;
}

/** 单个志愿条目（content.optimal_plan 中的元素，AI 方案） */
export interface PlanVolunteerItem {
  volunteer_index?: number;
  university_code?: string;
  university_name?: string;
  major_code?: string;
  major_name?: string;
  /** 梯度标签（冲/稳/保） */
  gradient_label?: string;
  /** 代表分差：新数据为标量，旧数据可能是 ScoreGapDetail 对象 */
  score_gap?: null | number | ScoreGapDetail | string;
  [key: string]: any;
}

/** 方案内容 JSONField 结构（AI 方案含以下关键信息） */
export interface PlanContent {
  optimal_plan?: PlanVolunteerItem[];
  /** 梯度分布统计 */
  gradient_distribution?: Record<string, any>;
  /** 总志愿数 */
  total_slots?: number;
  /** 生成时间 */
  generated_at?: null | string;
  [key: string]: any;
}

/** 最优方案摘要条目（序列化器从 content.optimal_plan 提取前 5 个志愿） */
export interface OptimalPlanSummaryItem {
  volunteer_index?: number;
  university_name?: string;
  major_name?: string;
  gradient_label?: string;
}

/** 当年/上年录取数据行（后端 W-8 admission_detail.current / .previous） */
export interface PlanAdmissionRecord {
  year: number;
  planned_enrollment: null | string;
  highest_score: null | string;
  lowest_score: null | string;
  average_score: null | string;
  admission_rank: null | string;
  tuition_fee: null | string;
  remarks: null | string;
}

/** 单条志愿的录取数据明细（W-8 只读字段；按 volunteer_index 与 optimal_plan 对齐） */
export interface PlanAdmissionDetail {
  volunteer_index: number;
  matched: boolean;
  major_code_only: null | string;
  admission_code: null | string;
  admission_year: null | number;
  prev_year: null | number;
  exam_type: null | string;
  project_name: null | string;
  candidate_type: null | string;
  target_region: null | string;
  major_direction: null | string;
  university: null | {
    city: null | string;
    city_type: null | string;
    education_level: null | string;
    governing_body: null | string;
    name: null | string;
    region: null | string;
    school_code: null | string;
    school_nature: null | string;
  };
  current: null | PlanAdmissionRecord;
  previous: null | PlanAdmissionRecord;
}

/** 志愿方案接口（对应后端 PlanSerializer） */
export interface Plan {
  id: number;
  /** 学生 ID（外键 pk，只读） */
  student: number;
  /** 学生姓名 */
  student_name?: string;
  name: string;
  type: PlanType;
  /** 方案类型中文名 */
  type_display?: string;
  content: PlanContent;
  is_final: boolean;
  created_at?: string;
  updated_at?: string;

  // ===== AI 方案解析字段（只读，动态提取自 content）=====
  /** 最优方案摘要（前 5 个志愿） */
  optimal_plan_summary?: null | OptimalPlanSummaryItem[];
  /** 梯度分布统计 */
  gradient_distribution?: null | Record<string, any>;
  /** 总志愿数 */
  total_slots?: null | number;
  /** 生成时间 */
  generated_at?: null | string;

  /** 录取数据明细（W-8 只读字段，PlanDetailSerializer 才有；与 optimal_plan 按 volunteer_index 对齐） */
  admission_detail?: PlanAdmissionDetail[];
}

/** 单方案导出参数（export_format 以 query 参数传递） */
export interface ExportParams {
  format: ExportFormat;
}

/** 批量导出参数（对应后端 BatchExportView request.data 字段） */
export interface BatchExportParams {
  /** 方案 ID 列表（推荐，精确控制） */
  plan_ids?: number[];
  /** 学生 ID 列表（与 plan_ids 二选一，导出其名下方案） */
  student_ids?: number[];
  /** 导出格式，默认 excel（参数名 export_format，与单方案导出一致；后端保留 format 兼容） */
  export_format?: ExportFormat;
  /** 是否仅导出最终方案（使用 student_ids 时生效），默认 true */
  is_final_only?: boolean;
}

/**
 * 获取学生方案列表
 */
export async function getStudentPlans(studentId: number) {
  const response = await requestClient.get<any>(
    `/workflow/api/students/${studentId}/plans/`,
  );
  return unwrap<Plan[]>(response);
}

/**
 * 获取方案详情
 */
export async function getPlanDetail(planId: number) {
  const response = await requestClient.get<any>(
    `/workflow/api/plans/${planId}/`,
  );
  return unwrap<Plan>(response);
}

/**
 * 创建方案
 */
export async function createPlan(studentId: number, data: Partial<Plan>) {
  const response = await requestClient.post<any>(
    `/workflow/api/students/${studentId}/plans/`,
    data,
  );
  return unwrap<Plan>(response);
}

/**
 * 更新方案
 */
export async function updatePlan(planId: number, data: Partial<Plan>) {
  const response = await requestClient.put<any>(
    `/workflow/api/plans/${planId}/`,
    data,
  );
  return unwrap<Plan>(response);
}

// 当前无调用方：供「手动志愿填报工作台」设计态暂存复用（W-7 已从考生详情页移除入口）
/**
 * 部分更新方案（PATCH）
 * FE-6 授权的唯一 api 层新增：收藏需只改 content 的一个键并整体回写，
 * 而既有 updatePlan 是 PUT（需带全 name/type/content，会扩大写面）。
 * 后端 PlanDetailView = RetrieveUpdateDestroyAPIView，支持 PATCH（实测 200）。
 */
export async function patchPlan(planId: number, data: Partial<Plan>) {
  const response = await requestClient.patch<any>(
    `/workflow/api/plans/${planId}/`,
    data,
  );
  return unwrap<Plan>(response);
}

/**
 * 删除方案
 */
export async function deletePlan(planId: number) {
  return requestClient.delete(`/workflow/api/plans/${planId}/`);
}

/**
 * 导出单个方案
 * 后端契约：POST /workflow/api/plans/{id}/export/?export_format=pdf|word|excel
 * export_format 走 query 参数，响应为文件二进制流。
 */
export async function exportPlan(planId: number, params: ExportParams) {
  return requestClient.post<Blob>(
    `/workflow/api/plans/${planId}/export/`,
    undefined,
    {
      params: { export_format: params.format },
      responseType: 'blob',
    },
  );
}

/**
 * 批量导出方案（请求体含 plan_ids/student_ids/format/is_final_only）
 */
export async function batchExportPlans(params: BatchExportParams) {
  return requestClient.post<Blob>('/workflow/api/plans/batch-export/', params, {
    responseType: 'blob',
  });
}

/** 方案历史快照（A7-IMPL：原地改＋快照表） */
export interface PlanSnapshot {
  content: PlanContent;
  created_at: string;
  id: number;
  plan: number;
  reason: 'edit' | 'rollback';
}

/** 获取方案快照列表 */
export async function getPlanSnapshots(planId: number) {
  const response = await requestClient.get<any>(
    `/workflow/api/plans/${planId}/snapshots/`,
  );
  return unwrap<PlanSnapshot[]>(response);
}

/** 回滚到指定快照（后端先把当前内容存档为 rollback 快照，再写回所选快照内容） */
export async function rollbackPlan(planId: number, snapshotId: number) {
  const response = await requestClient.post<any>(
    `/workflow/api/plans/${planId}/rollback/`,
    { snapshot_id: snapshotId },
  );
  return unwrap<Plan>(response);
}

/** AI 方案复制为 CS 方案（AI 方案只读，修改前先复制） */
export async function copyPlanAsCs(planId: number) {
  const response = await requestClient.post<any>(
    `/workflow/api/plans/${planId}/copy/`,
  );
  return unwrap<Plan>(response);
}
