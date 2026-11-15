/**
 * AI Analysis 模块 API - AIGC 报告生成接口（M4-FE-1 契约对齐）
 * GET/POST /report-generation/<pid>/
 *   后端实测返回 9 键：title / content / plan_id / plan_name / plan_type /
 *   highlights / report_type / suggestions / generated_at。
 *   🔴 旧注释称 generated_at 恒为 undefined，已被 PM 实测推翻，勿再引用。
 */
import { useAppConfig } from '@vben/hooks';
import { useAccessStore } from '@vben/stores';

import { requestClient } from '#/api/request';

import { unwrap } from './unwrap';

export type ReportType = 'CO' | 'IN' | 'OP'; // IN:解读，OP:建议，CO:话术

export interface ReportGenerationResponse {
  /** 🆕 后端 GET/POST 均返回，PM 实测确认 */
  title?: string;
  content: string;
  highlights?: string[];
  /** 生成时间，Python isoformat（如 `2026-10-27T16:51:48.502884`），无时区标记 */
  generated_at?: string;
}

/**
 * 获取报告（GET 优先读缓存）
 */
export async function getReport(planId: number, reportType?: ReportType) {
  const response = await requestClient.get<any>(
    `/ai_analysis/api/report-generation/${planId}/`,
    {
      params: { report_type: reportType },
      timeout: 120_000,
    },
  );
  return unwrap<ReportGenerationResponse>(response);
}

/**
 * 重新生成报告（POST 强制刷新）
 */
export async function regenerateReport(
  planId: number,
  data: { report_type?: ReportType },
) {
  const response = await requestClient.post<any>(
    `/ai_analysis/api/report-generation/${planId}/`,
    data,
    { timeout: 120_000 },
  );
  return unwrap<ReportGenerationResponse>(response);
}

export interface StreamReportHandlers {
  onDone: (data: ReportGenerationResponse) => void;
  onError: (message: string) => void;
  onStatus?: (message: string) => void;
}

/** 单个 SSE 帧 → { event, data }；心跳注释帧返回 null */
function parseFrame(block: string): null | { data: any; event: string } {
  let event = 'message';
  const lines: string[] = [];
  for (const line of block.split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) lines.push(line.slice(5).trim());
  }
  if (lines.length === 0) return null;
  try {
    return { data: JSON.parse(lines.join('\n')), event };
  } catch {
    return null;
  }
}

/**
 * 报告流式生成：fetch + ReadableStream 手动解析 SSE 帧。
 * 鉴权头由 accessStore 提供，不走「token 放 query」的旁路。
 */
export async function streamReport(
  planId: number,
  reportType: ReportType | undefined,
  force: boolean,
  handlers: StreamReportHandlers,
): Promise<void> {
  const { apiURL } = useAppConfig(import.meta.env, import.meta.env.PROD);
  const token = useAccessStore().accessToken;
  const params = new URLSearchParams();
  if (reportType) params.set('report_type', reportType);
  if (force) params.set('force', '1');
  const url = `${apiURL.replace(/\/$/, '')}/ai_analysis/api/report-stream/${planId}/?${params.toString()}`;
  const response = await fetch(url, {
    headers: {
      Accept: 'text/event-stream, */*',
      Authorization: token ? `Bearer ${token}` : '',
    },
  });
  if (!response.ok || !response.body) {
    handlers.onError('报告生成失败，请重试');
    return;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx = buffer.indexOf('\n\n');
    while (idx >= 0) {
      const block = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const frame = parseFrame(block);
      if (frame) {
        if (frame.event === 'status') {
          handlers.onStatus?.(frame.data.message ?? '');
        } else if (frame.event === 'done') {
          handlers.onDone(frame.data as ReportGenerationResponse);
          return;
        } else if (frame.event === 'error') {
          handlers.onError(frame.data.message ?? '报告生成失败，请重试');
          return;
        }
      }
      idx = buffer.indexOf('\n\n');
    }
  }
  handlers.onError('报告生成中断，请重试');
}
