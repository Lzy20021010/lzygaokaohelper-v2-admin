/**
 * 用户信息解包（M4-C1）
 *
 * 🔴 后端 GET /user_role/api/auth/profile/ 返回的是外壳：
 *      { success: true, data: { ...业务字段... }, from_cache: true }
 *    而 store/auth.ts 的 setUserInfo() 直接存这个外壳。
 *    ⇒ 读任何业务字段前必须先取 .data，否则恒为 undefined。
 *
 * 实测 data 字段（fe_tester）：
 *    id=6, username='fe_tester', email='fe_tester@lzygaokaohelper.com',
 *    first_name='前端', last_name='测试', role='IA',
 *    is_superuser=false, is_staff=true, is_active=true,
 *    gender='M', mobile=null, birthday=null, hire_date=null
 *
 * 🔴 不存在这些字段（历史代码曾误读）：groups / roles / isSuper / realName / roleDisplay
 */

export interface UserProfileLike {
  [key: string]: any;
  email?: string;
  first_name?: string;
  id?: number;
  is_superuser?: boolean;
  last_name?: string;
  role?: string;
  username?: string;
}

/** 兼容两种入参：传 userStore，或直接传 userInfo */
export function getProfile(source: any): UserProfileLike {
  const raw = source?.userInfo ?? source;
  return (raw?.data ?? raw ?? {}) as UserProfileLike;
}

/** 角色码：CS | AS | IA | SA，缺失返回空串 */
export function getUserRole(source: any): string {
  return String(getProfile(source)?.role ?? '');
}

/**
 * 角色码数组。保持返回数组形态，是为了让存量调用点的
 * .some(...) / .includes(...) 一行不用改。
 */
export function getUserRoles(source: any): string[] {
  const role = getUserRole(source);
  return role ? [role] : [];
}

export function isSuperUser(source: any): boolean {
  return getProfile(source)?.is_superuser === true;
}

/** 页头/水印用显示名：优先「姓+名」，回落 username */
export function getDisplayName(source: any): string {
  const p = getProfile(source);
  const full = [p.last_name, p.first_name].filter(Boolean).join('');
  return full || String(p.username ?? '') || '用户';
}