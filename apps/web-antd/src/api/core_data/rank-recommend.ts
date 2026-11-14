/**
 * core_data 模块 API - 位次/分数推荐（API-R1 / API-R1-FIX / API-R1-FIX2 / API-R2）
 * POST /core_data/api/rank-recommend/
 * 🔴 请求不携带任何年份参数——由后端自动取考生届次（传了反而把在招数据过滤空）。
 * 认证需带 Token；鉴权失败一律 403（SessionAuthentication 在首位，本项目不存在 401）。
 * 响应顶层扁平、无 { success, data } 包裹 ⇒ 禁止 unwrap。
 */
import { requestClient } from '#/api/request';

/** 六项筛选条件，全部可缺省 */
export interface RankRecommendFilters {
  /** 省份（多选，university.region 精确值） */
  region?: string[];
  /** 办学层次（多选，university.education_level 精确值；BE-W17-5 起后端支持 __in 多值） */
  education_level?: string[];
  /** 办学性质（多选，university.school_nature 精确值） */
  school_nature?: string[];
  /** 学费上限（后端 Python 侧转数值比较） */
  tuition_max?: number;
  /** 计划数下限 */
  planned_min?: number;
  /** 专业关键词 */
  major_keyword?: string;
  /** W14-3：区域类型（多选，University.region_type：EA/CE/WE/FC/FI） */
  region_type?: string[];
  /** W14-3：城市类别（多选，University.city_type：FT/NF/ST/TT/FO/FI） */
  city_type?: string[];
  /** W14-3：所在城市（多选，University.city 原值，如「厦门」不带「市」） */
  city?: string[];
  /** W14-3：专业大类（多选，MajorCatalog.major_category；BE-W20-9 起后端 __in 多值） */
  major_category?: string[];
  /** W14-3：专业小类（多选，MajorCatalog.sub_category；BE-W20-9 起后端 __in 多值） */
  sub_category?: string[];
  /** W14-3：招生类别（多选，6 类派生值，取值见 filter-options.candidate_categories） */
  candidate_category?: string[];
  /** W14-3：综合关键词（院校名 / 专业名 / 招生项目名，区别于只搜专业名的 major_keyword） */
  keyword?: string;
  /** T42：前一年录取分区间（闭区间，键名与文本检索条件一致） */
  lowest_score_min?: number;
  lowest_score_max?: number;
  /** T42：当年参考分区间（仅普通高考可用） */
  ref_score_min?: number;
  ref_score_max?: number;
}

export interface RankRecommendRequest {
  student_id: number;
  /** 缺省 100，上限 300（301 ⇒ 400） */
  limit?: number;
  filters?: RankRecommendFilters;
  /** T42：关闭推荐 ⇒ 不受梯度窗口与配额限制，档位照常显示 */
  unrestricted?: boolean;
}

/**
 * latest / prev_year 内七个值字段在数据库全是 CharField ⇒ JSON 恒为 string | null；
 * 缺值恒为 null（不是空串、不是 0）。用宽松行类型，年份类键由组件侧窄化消费。
 */
export type RankScoreRow = Record<string, null | string>;

export interface RankUniversityLite {
  id?: number;
  name?: string;
  education_level?: null | string;
  school_nature?: null | string;
  region?: null | string;
  city?: null | string;
  /** W14-3：区域类型码（EA/CE/WE/FC/FI） */
  region_type?: null | string;
  /** W14-3：城市类别码（FT/NF/ST/TT/FO/FI） */
  city_type?: null | string;
}

export interface RankMajorLite {
  name?: string;
  direction?: null | string;
  target_region?: null | string;
  candidate_type_display?: string;
  /** W14-3：专业大类名 */
  major_category?: null | string;
  /** W14-3：专业小类名 */
  sub_category?: null | string;
}

/** 档位值域：rush / stable / safe / pillow */
export type RankBand = 'pillow' | 'rush' | 'safe' | 'stable';

export interface RankRecommendItem {
  admission_major_id: number;
  admission_data_id: number;
  university?: RankUniversityLite;
  major?: RankMajorLite;
  latest?: RankScoreRow;
  history?: RankScoreRow[];
  rank_ratio?: null | number;
  score_gap?: null | number;
  suggest_band?: string;
  // ---- API-R2 五键 ----
  project_code?: null | string;
  project_name?: null | string;
  major_code?: null | string;
  /** prev_year === null 时后端保证 ref_rank 亦为 null（禁止前端再组合判空） */
  prev_year?: null | RankScoreRow;
  /** 🔴 number | null（唯一非字符串值字段：由前一年投档位次折算而来） */
  ref_rank?: null | number;
  /** {Y} 参考最低分（报考当年）：后端把 ref_rank 按报考当年一分一段表反查；ref_rank 为 null 时后端保证同为 null */
  ref_score?: null | number;
}

export interface RankRecommendStudentContext {
  rank?: null | number;
  score?: null | number;
  exam_type?: string;
  candidate_type?: string;
  mode?: string;
  rank_source?: string;
}

export interface RankRecommendResponse {
  success?: boolean;
  student_context?: RankRecommendStudentContext;
  data_years_used?: number[];
  data_year?: number;
  fallback?: boolean;
  count?: number;
  /** 截断前四档总数（不是本页条数） */
  band_counts?: { pillow?: number; rush?: number; safe?: number; stable?: number };
  excluded?: { no_metric?: number; out_of_window?: number };
  items?: RankRecommendItem[];
}

/**
 * 位次推荐（重计算接口，显式 timeout 120s；禁止改全局默认）
 */
export async function rankRecommend(
  data: RankRecommendRequest,
): Promise<RankRecommendResponse> {
  const response = await requestClient.post<any>(
    '/core_data/api/rank-recommend/',
    { limit: 100, ...data },
    { timeout: 120_000 },
  );
  return response as RankRecommendResponse;
}