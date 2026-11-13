/**
 * W14-4：全局指令（POST /agent/api/command/）。
 * W17-3：动作集由 5 个扩到 11 个，op 名与后端 agent/command_actions.py::AGENT_OPS 逐字一致。
 * 🔴 响应为裸对象（无 {success,data} 壳）⇒ 不 unwrap。
 * 🔴 后端只解析不写库，本接口可安全重复调用（幂等，无副作用）。
 * 🔴 LLM 主路径耗时 3–8s，timeout 不得低于 30s。
 */
import { requestClient } from '#/api/request';

export type AgentOp =
  | 'clear_all'
  | 'dedupe'
  | 'filter_tuition'
  | 'import_plan'
  | 'keep_band'
  | 'keep_rows'
  | 'move_to'
  | 'move_top'
  | 'remove_rows'
  | 'sort_by_band'
  | 'truncate';

/** 梯度档（后端已归一，前端只做匹配，不做中文转换） */
export type AgentBand = 'pillow' | 'rush' | 'safe' | 'stable';

export type AgentOrderBy =
  | 'band'
  | 'rank_asc'
  | 'rank_desc'
  | 'tuition_asc'
  | 'tuition_desc';

/**
 * 行筛选条件（BE-W17-3 的 where 闭集，9 键）。
 * 🔴 数值条件遇到该行值缺失（学费文本"待定"、参考位次为 null）⇒ 视为**不满足**。
 *    这是保守口径：`remove_rows` 不会误删待定行，`keep_rows` 会排除待定行。
 */
export interface AgentRowWhere {
  bands?: AgentBand[];
  ids?: number[];
  major_keywords?: string[];
  /** 上一年录取数据有无：missing＝最高/最低/平均/投档位次四列全空 */
  prev_data?: 'missing' | 'present';
  project_keywords?: string[];
  rank_gte?: number;
  rank_lte?: number;
  tuition_gte?: number;
  tuition_lte?: number;
  university_keywords?: string[];
}

/** 上送后端的志愿行摘要（白名单 7 字段，其余不传） */
export interface AgentRowSummary {
  admission_data_id: number;
  admission_rank: null | number;
  band: string;
  has_prev: boolean;
  major_name: string;
  project_name: string;
  tuition_fee: null | string;
  university_name: string;
}

export interface AgentAction {
  op: AgentOp;
  /** import_plan */
  plan_id?: number;
  plan_name?: string;
  row_count?: number;
  /** import_plan：原始扁平行（前端用 savedRowToItem 映射，勿在此层转结构） */
  rows?: Record<string, unknown>[];
  /** remove_rows / keep_rows / move_top / move_to */
  where?: AgentRowWhere;
  /** remove_rows */
  order_by?: AgentOrderBy;
  /** remove_rows / keep_rows / move_top：只处理前 N 条匹配 */
  limit?: number;
  /** move_to：目标位次，1 起 */
  position?: number;
  /** keep_band：后端已归一为英文码 */
  band?: string;
  /** keep_band / truncate */
  count?: number;
  /** filter_tuition */
  max?: number;
}

export interface AgentCommandResponse {
  actions: AgentAction[];
  confirm_text: string;
  need_confirm: boolean;
  reply: string;
  /** 'llm' = LLM 解析；'rule' = LLM 不可用时的规则降级 */
  source: string;
  success: boolean;
}

export async function runAgentCommand(data: {
  current_count: number;
  /** 🔴 表头「{data_year-1} 年录取数据」的年份；供后端校验指令里的年份用语 */
  data_year?: number;
  /** 🔴 志愿表摘要：LLM 判断"删除学费最高三条"之类的唯一依据 */
  rows?: AgentRowSummary[];
  student_id: number;
  text: string;
}): Promise<AgentCommandResponse> {
  const res = await requestClient.post<any>('/agent/api/command/', data, {
    timeout: 30_000,
  });
  return res as AgentCommandResponse;
}
