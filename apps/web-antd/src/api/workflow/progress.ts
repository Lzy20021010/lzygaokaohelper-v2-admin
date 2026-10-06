/**
 * Workflow 模块 API - 服务进度相关接口
 */
import { requestClient } from '#/api/request';

export type ProgressStatus =
  | 'AN' // 分析中
  | 'AR' // 已归档
  | 'CO' // 已完成
  | 'DR' // 方案起草
  | 'FI' // 定稿中
  | 'IN' // 待咨询
  | 'PA'; // 进行中

export interface ProgressHistory {
  status: ProgressStatus;
  timestamp: string;
  notes?: string;
}

export interface StudentProgress {
  id?: number;
  student: number;
  status: ProgressStatus;
  history?: ProgressHistory[];
  final_major?: number; // 最终录取专业 ID
  updated_at?: string;
}

/**
 * 获取学生服务进度
 */
export async function getStudentProgress(studentId: number) {
  return requestClient.get<StudentProgress>(
    `/workflow/api/students/${studentId}/progress/`,
  );
}

/**
 * 创建/更新学生服务进度
 */
export async function saveStudentProgress(
  studentId: number,
  data: Partial<StudentProgress>,
) {
  return requestClient.post<StudentProgress>(
    `/workflow/api/students/${studentId}/progress/`,
    data,
  );
}
