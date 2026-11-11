/**
 * W14-3：候选池筛选选项（GET /core_data/api/filter-options/）。
 * 响应 {success,data} 壳 ⇒ unwrap()。值域一律来自后端，禁前端硬编码。
 */
import { requestClient } from '#/api/request';

import { unwrap } from '#/api/workflow/unwrap';

export interface FilterOptions {
  /** 6 类招生类别（派生值，直接作为筛选值） */
  candidate_categories: string[];
  /** 城市 → 城市类别码集（地域偏好反推用） */
  city_type_by_city: Record<string, string[]>;
  /** 城市类别码值域 */
  city_types: Array<{ label: string; value: string }>;
  /** 办学层次码值域（BE-W17-5：University.EDUCATION_LEVEL_CHOICES） */
  levels: Array<{ label: string; value: string }>;
  /** 省份 → 区域类型码集（地域偏好反推用） */
  region_type_by_province: Record<string, string[]>;
  /** 区域类型码值域 */
  region_types: Array<{ label: string; value: string }>;
  /** 办学性质码值域（BE-W17-5：University.SCHOOL_NATURE_CHOICES） */
  school_natures: Array<{ label: string; value: string }>;
}

const EMPTY: FilterOptions = {
  candidate_categories: [],
  city_type_by_city: {},
  city_types: [],
  levels: [],
  region_type_by_province: {},
  region_types: [],
  school_natures: [],
};

export async function getFilterOptions(): Promise<FilterOptions> {
  const response = await requestClient.get<any>('/core_data/api/filter-options/');
  return unwrap<FilterOptions>(response) ?? EMPTY;
}
