/**
 * W14-4：全局指令（POST /agent/api/command/）。
 * 🔴 响应为裸对象（无 {success,data} 壳）⇒ 不 unwrap。
 * 🔴 后端只解析不写库，本接口可安全重复调用（幂等，无副作用）。
 */
import { requestClient } from '#/api/request';

export type AgentOp =
  | 'filter_tuition'
  | 'import_plan'
  | 'keep_band'
  | 'move_top'
  | 'sort_by_band';

export interface AgentAction {
  op: AgentOp;
  /** import_plan */
  plan_id?: number;
  plan_name?: string;
  row_count?: number;
  /** import_plan：原始扁平行（前端用 savedRowToItem 映射，勿在此层转结构） */
  rows?: Record<string, unknown>[];
  /** move_top */
  field?: 'major_name' | 'project_name' | 'university_name';
  keywords?: string[];
  limit?: number;
  /** keep_band */
  band?: string;
  count?: number;
  /** filter_tuition */
  max?: number;
}

export interface AgentCommandResponse {
  actions: AgentAction[];
  confirm_text: string;
  need_confirm: boolean;
  reply: string;
  source: string;
  success: boolean;
}

export async function runAgentCommand(data: {
  current_count: number;
  student_id: number;
  text: string;
}): Promise<AgentCommandResponse> {
  const res = await requestClient.post<any>('/agent/api/command/', data, {
    timeout: 30_000,
  });
  return res as AgentCommandResponse;
}
