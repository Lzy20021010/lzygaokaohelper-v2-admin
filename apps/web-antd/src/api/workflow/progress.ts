/**
 * Workflow 模块 API - 服务进度相关接口
 *
 * 字段契约与后端 workflow/serializers/ProgressSerializers.py
 * （ServiceProgressSerializer）及 workflow/models/ServiceProgressModel.py 对齐。
 * 后端响应为 { success, data } 包装，统一经 unwrap 解包为裸数据。
 */
import { requestClient } from '#/api/request';

import { unwrap } from './unwrap';

/**
 * 服务进度状态（文案与后端 ServiceProgress.status choices 一致）
 */
export type ProgressStatus =
  | 'AN' // 分析中
  | 'AR' // 已归档
  | 'CO' // 已完成
  | 'DR' // 方案初稿
  | 'FI' // 方案终稿
  | 'IN' // 待咨询
  | 'PA'; // 已付费

/** 状态变更历史记录（history JSONField 中的元素） */
export interface ProgressHistory {
  timestamp: string;
  action: string;
  from_status?: null | ProgressStatus | string;
  to_status?: null | ProgressStatus | string;
  status_display?: string;
}

/** 学生服务进度（对应后端 ServiceProgressSerializer / 缓存结构） */
export interface StudentProgress {
  id?: number;
  /** 学生 ID（序列化器外键 pk 字段） */
  student?: number;
  /** 学生 ID（缓存结构字段） */
  student_id?: number;
  /** 学生姓名 */
  student_name?: string;
  /** 咨询师用户名 */
  consultant_name?: string;
  status: ProgressStatus;
  /** 状态中文名 */
  status_display?: string;
  /** 最后联系时间 */
  last_contact?: null | string;
  /** 下一步计划 */
  next_step?: null | string;
  /** 状态变更历史 */
  history?: ProgressHistory[];
  /** 最终录取院校专业 ID */
  final_admission_major_id?: null | number;
  /** 最终录取院校专业名称 */
  final_admission_major_name?: null | string;
}

/**
 * 获取学生服务进度
 */
export async function getStudentProgress(studentId: number) {
  const response = await requestClient.get<any>(
    `/workflow/api/students/${studentId}/progress/`,
  );
  return unwrap<StudentProgress>(response);
}

/**
 * 创建学生服务进度（POST，仅首次创建；后端默认初始状态 IN 待咨询）
 */
export async function saveStudentProgress(
  studentId: number,
  data: Partial<StudentProgress>,
) {
  const response = await requestClient.post<any>(
    `/workflow/api/students/${studentId}/progress/`,
    data,
  );
  return unwrap<StudentProgress>(response);
}

/**
 * 更新学生服务进度（PUT；状态变更会由后端自动追加 history）
 */
export async function updateStudentProgress(
  studentId: number,
  data: Partial<StudentProgress>,
) {
  const response = await requestClient.put<any>(
    `/workflow/api/students/${studentId}/progress/`,
    data,
  );
  return unwrap<StudentProgress>(response);
}
