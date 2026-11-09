// Workflow 模块 API - 考生管理相关接口
import { requestClient } from '#/api/request';

export interface Student {
  id: number;
  name?: string; // 允许为空（根据后端返回数据）
  gender: 'F' | 'M';
  mobile?: string; // 允许为空
  wechat?: string;
  origin_area?: string; // 考生来源地（可选）
  admission_year: number; // 招生年份（后端实际字段名）
  exam_type: 'GK' | 'VE'; // GK: 普通高考，VE: 高职分类
  candidate_type: string;
  optional_subjects?: string; // 如："CH,GE"
  score?: number;
  rank?: number;
  health_restrictions?: string; // 体检受限情况（允许为空）
  consultant?: number;
  /** 咨询师用户名（后端 serializer 已返回；consultant 无值时为 null） */
  consultant_name?: null | string;
  order_date?: string; // 接单时间，格式：YYYY-MM-DD（允许为空）
  // CR-005（后端 11c2cf3）：三字段均 null=True、非必填，存量数据为 NULL
  source_platform?: null | string; // 来源平台
  exam_province?: null | string; // 高考省份
  high_school?: null | string; // 毕业学校
  // M4-3-OC-4：VE 人工等位分（后端 CharField，🔴 前端一律用 string，不要写 number）
  //   🔴 仅 VE-GS 可录入；与 score/rank 完全独立（VE 的 score 是技能测试口径）
  manual_eq_score?: null | string;
  // 来源留痕：advisor=顾问录入 / import=批量导入（后端 choices 只此两值）
  manual_eq_source?: 'advisor' | 'import' | null;
  // 🔴 前端本地派生字段（不参与提交）：`candidate_type` 在 detail.vue:98 已被映射成中文，
  //    判 GS 必须靠这个原始代码。
  candidate_type_code?: string;
  created_at?: string;
  updated_at?: string;
}

export interface StudentListParams {
  admission_year?: number; // 招生年份搜索参数（统一使用 admission_year）
  exam_type?: 'GK' | 'VE';
  candidate_type?: string;
  consultant_id?: number;
  search?: string;
  page_size?: number;
  page?: number;
  ordering?: string; // 排序字段，如：'id', '-created_at' 等
}

export interface StudentProfile {
  raw_demand?: string;
  notes?: string; // 咨询备注
  preferences?: {
    career_goal?: null | string; // 职业目标
    constraint_req?: {
      target_region_only: boolean;
      tuition_max?: null | number;
      tuition_pref: string;
    };
    // 兼容旧字段（手动填写的偏好）
    cost_sensitivity?: 'high' | 'low' | 'medium';
    exam_category?: null | {
      admission_year: number;
      category: string;
      conf: number;
      lvl: string;
      map_version: string;
      type: string;
    };
    // AI分析返回的完整字段
    major_preference?: Array<{
      cat: string;
      conf: number;
      lvl: string;
      name: string;
      pri: number;
    }>;
    metadata?: {
      admission_year: number;
      len: number;
      map_version: string;
      model: string;
      src: string;
      time: string;
    };
    region_preference?: Array<{
      cty?: null | string;
      lvl: string;
      pri: number;
      prv: string;
      rsn: string;
    }>;
    risk_tol?: string; // 风险承受能力
    sch_type?: null | string; // 学校类型
    school_type_preference?: string[];
    score_req?: null | {
      exp_rank?: null | number;
      exp_score?: null | number;
      score_range?: null | Record<string, number>;
    };
    special_req?: string[]; // 特殊要求列表
    /** W14-1：候选维度偏好（供候选池「按条件筛选」自动预选；不参与方案正文生成） */
    dim_pref?: {
      school_nature?: string[];
      education_level?: string;
      candidate_categories?: string[];
      tuition_max?: null | number;
      planned_min?: null | number;
      other?: string[];
    };  };
  geo_recommendations?: {
    cities?: string[];
    reason?: string;
  };
}

// 选项常量
export const EXAM_TYPE_OPTIONS = [
  { label: '普通高考', value: 'GK' },
  { label: '高职分类考试', value: 'VE' },
];

export const GENDER_OPTIONS = [
  { label: '男', value: 'M' },
  { label: '女', value: 'F' },
];

// AI分析结果枚举映射（参照后端QwenAnalyzer.py定义）
export const RISK_TOLERANCE_OPTIONS = [
  { label: '激进型', value: 'AG' },
  { label: '稳健型', value: 'BA' },
  { label: '保守型', value: 'CO' },
];

export const SCHOOL_TYPE_OPTIONS = [
  { label: '本科', value: 'UG' },
  { label: '专科', value: 'JC' },
  { label: '985', value: '98' },
  { label: '211', value: '21' },
  { label: '双一流', value: 'DF' },
  { label: '公办', value: 'GA' },
  { label: '民办', value: 'PR' },
  { label: '中外合作', value: 'ZF' },
];

export const CAREER_GOAL_OPTIONS = [
  { label: '就业', value: 'EM' },
  { label: '考研', value: 'PG' },
  { label: '考公', value: 'CS' },
  { label: '创业', value: 'EN' },
  { label: '留学', value: 'SA' },
  { label: '专升本', value: 'UB' },
];

/**
 * 获取枚举标签
 */
export function getEnumLabel(
  options: Array<{ label: string; value: string }>,
  value: string,
): string {
  const option = options.find((opt) => opt.value === value);
  return option ? option.label : value;
}

/**
 * 获取考生列表（支持搜索、过滤）
 * ⚠️ 本函数丢弃 count，服务端分页请用 getStudentListPage（B3-b）
 */
export async function getStudentList(params?: StudentListParams) {
  const response = await requestClient.get<any>('/workflow/api/students/', {
    params,
  });

  // 处理后端返回的分页数据格式
  // 后端可能返回：{success: true, data: [], count: 8} 或 {count, results}
  if (response && typeof response === 'object') {
    if ('data' in response && Array.isArray(response.data)) {
      return response.data;
    }
    if ('results' in response && Array.isArray(response.results)) {
      return response.results;
    }
  }

  // 如果已经是数组，直接返回
  return response || [];
}

/**
 * 获取考生详情
 */
export async function getStudentDetail(id: number) {
  const response = await requestClient.get<any>(
    `/workflow/api/students/${id}/`,
  );
  console.warn('[API] getStudentDetail 返回结果:', response);

  // 后端可能返回分页格式 { success: true, data: {...} }
  // 直接返回整个响应对象，让调用方决定如何提取
  return response;
}

/**
 * 创建考生
 */
export async function createStudent(data: Partial<Student>) {
  return requestClient.post<Student>('/workflow/api/students/', data);
}

/**
 * 更新考生
 */
export async function updateStudent(id: number, data: Partial<Student>) {
  return requestClient.put<Student>(`/workflow/api/students/${id}/`, data);
}

/**
 * 部分更新考生（M4-3-OC-4）
 * 🔴 必须用 PATCH：上方 updateStudent 是 PUT 全量替换，
 *    只传 manual_eq_score 会把 exam_type/admission_year/candidate_type 等必填字段清空 ⇒ 400
 */
export async function patchStudent(id: number, data: Partial<Student>) {
  return requestClient.patch<Student>(`/workflow/api/students/${id}/`, data);
}

/**
 * 删除考生
 */
export async function deleteStudent(id: number) {
  return requestClient.delete(`/workflow/api/students/${id}/`);
}

/**
 * 获取考生档案
 */
export async function getStudentProfile(studentId: number) {
  try {
    const response = await requestClient.get<any>(
      `/workflow/api/students/${studentId}/profile/`,
    );

    // 后端返回格式：{ success: true, data: {...}, from_cache: false }
    if (
      response &&
      typeof response === 'object' && // 成功的情况
      'data' in response
    ) {
      return response.data as StudentProfile;
    }

    // 如果直接返回数据对象
    return response as StudentProfile;
  } catch (error: any) {
    // 检查是否是"档案不存在"的业务错误
    const errorMessage = error?.message || '';
    const isProfileNotFound =
      errorMessage === '档案记录不存在' ||
      errorMessage.includes('档案记录不存在');

    if (isProfileNotFound) {
      // 静默处理，返回null
      console.warn('考生档案不存在');
      return null;
    }

    // 其他错误继续抛出（如网络错误、服务器错误等）
    throw error;
  }
}

/**
 * 创建/更新考生档案
 * @param studentId 考生ID
 * @param data 档案数据
 * @param isUpdate 是否为更新操作（true=PUT更新，false=POST创建）
 */
export async function saveStudentProfile(
  studentId: number,
  data: StudentProfile,
  isUpdate: boolean = false,
) {
  // 根据isUpdate参数选择HTTP方法
  const response = await (isUpdate
    ? requestClient.put<any>(
        `/workflow/api/students/${studentId}/profile/`,
        data,
      )
    : requestClient.post<any>(
        `/workflow/api/students/${studentId}/profile/`,
        data,
      ));

  // 后端返回格式：{ success: true, message: '...', data: {...} }
  if (response && typeof response === 'object') {
    // 如果返回了success字段且为false，说明请求失败
    if ('success' in response && response.success === false) {
      const error: any = new Error(response.message || '保存档案失败');
      throw error;
    }

    // 成功的情况
    if ('data' in response) {
      return response.data as StudentProfile;
    }
  }

  // 如果直接返回数据对象
  return response as StudentProfile;
}

/**
 * 获取咨询师列表（仅限高考咨询师角色）
 */
export async function getCounselorList() {
  const response = await requestClient.get<any>(
    '/user_role/api/counselors/', // 使用后端提供的咨询师列表 API
  );

  // 处理后端返回的分页数据格式 {success: true, data: [...]}
  if (response && typeof response === 'object') {
    // 如果有 data 字段，返回 data 数组
    if ('data' in response && Array.isArray(response.data)) {
      return response.data as UserInfo[];
    }
    // 如果有 results 字段（DRF 标准格式），返回 results 数组
    if ('results' in response && Array.isArray(response.results)) {
      return response.results as UserInfo[];
    }
  }

  // 如果直接是数组，直接返回
  return Array.isArray(response) ? response : [];
}

/**
 * 获取当前用户信息
 */
export async function getUserInfoApi() {
  return requestClient.get<UserInfo>('/user_role/api/auth/profile/');
}

/**
 * User 信息接口（与后端 CounselorSerializer 对应）
 */
export interface UserInfo {
  id: number;
  username: string;
  name?: string; // 姓名（可能是 first_name + last_name 的组合）
  first_name?: string; // 名
  last_name?: string; // 姓
  title?: string; // 角色显示名称
  mobile?: string;
  email?: string;
  role?: string;
  role_display?: string;
}

/**
 * B3-b：考生列表分页接口（返回后端整包，保留 count）
 * ⚠️ 与 getStudentList 的区别：本函数不丢弃 count，服务端分页场景必须用这个。
 */
export interface StudentListPagePayload {
  data: Student[];
  count: number;
  has_more?: boolean;
}

export async function getStudentListPage(
  params?: StudentListParams,
): Promise<StudentListPagePayload> {
  const response = await requestClient.get<any>('/workflow/api/students/', {
    params,
  });
  if (
    response &&
    typeof response === 'object' &&
    Array.isArray(response.data)
  ) {
    return {
      data: response.data as Student[],
      count: Number(response.count ?? response.data.length),
      has_more: response.has_more,
    };
  }
  // 兜底：后端退回全量数组（或 page_size 未生效）时，count 取数组长度
  const list = Array.isArray(response) ? (response as Student[]) : [];
  return { data: list, count: list.length };
}
