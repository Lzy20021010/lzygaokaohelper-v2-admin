<script setup lang="ts">
import { ArrowDown, ArrowLeft } from '@vben/icons';
/**
 * FE-7 · 志愿方案导出页（考生中心化，QA-1 方案 B；提示词 v2 · 2026-10-21）
 * 路由：/workflow/students/:studentId/plans/:planId/export（FE-A1 建，本页不改路由）
 * 数据：GET /workflow/api/plans/{planId}/（摘要）＋ GET /students/{studentId}/plans/（批量候选）
 * 下载：POST /plans/{id}/export/?export_format=… ｜ POST /plans/batch-export/（body 亦用 export_format）
 *
 * 口径要点（FE-7 v2）：
 *  - M4-6-OC-7：后端 Content-Disposition 被 Django 整串 RFC2047 编码、当前不可用，
 *    且 api 层只回 Blob 不回响应头 ⇒ 本批文件名一律走第 4 层「本地兜底」
 *    （同名规则与后端 PlanExportService.export_filename 一致，用户无感）；
 *    第 1–3 层解析函数（RFC5987 / RFC2047 / 普通 filename=）已备于本页，
 *    待 M4-6-OC-7 修好响应头后再接线启用。
 *  - M4-6-OC-8：PlanSerializer.student_name 无兜底（可能是 null）⇒ 本地文件名必须自兜「考生」。
 *  - 错误体在 responseType:'blob' 下是 Blob：状态码由 W-6 末端拦截器盖章在 blob.__httpStatus；
 *    全局拦截器已弹过通用文案，本页 AAlert 只做「补充详情」，禁止再调 message.error（避免双弹）。
 *  - 批量空选不发请求（按钮 disabled）；plan_ids 必须为数字数组。
 *  - 返回走显式 router.push（禁 router.back()，刷新/直接打开本页会失效）。
 */
import type { ExportFormat, Plan } from '#/api/workflow/plan';

import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';

import {
  Alert as AAlert,
  Button as AButton,
  Card as ACard,
  Checkbox as ACheckbox,
  Descriptions as ADescriptions,
  DescriptionsItem as ADescriptionsItem,
  Radio as ARadio,
  Spin as ASpin,
  message,
} from 'ant-design-vue';

import {
  batchExportPlans,
  exportPlan,
  getPlanDetail,
  getStudentPlans,
} from '#/api/workflow/plan';

const route = useRoute();
const router = useRouter();

// planId 取数据；studentId 用于「批量候选列表 + 返回方案列表」（路由必含两参）
const { planId, studentId } = route.params as {
  planId: string;
  studentId?: string;
};
const PLAN_ID = Number(planId);

// ===== 格式选项（ARadio.Group 的 v-model 载荷类型较宽，状态用 string 承接、调用 api 时收窄）=====
const FORMAT_OPTIONS = [
  { label: 'PDF', value: 'pdf' },
  { label: 'Word', value: 'word' },
  { label: 'Excel', value: 'excel' },
];
/** 本地兜底名后缀：与后端 export_filename 的三格式扩展名一致 */
const EXT: Record<string, string> = { excel: 'xlsx', pdf: 'pdf', word: 'docx' };

// ===== 状态 =====
const plan = ref<null | Plan>(null);
const peerPlans = ref<Plan[]>([]);
const pageLoading = ref(false);
const exporting = ref(false);
const batchExporting = ref(false);
const singleFormat = ref<string>('pdf');
const batchFormat = ref<string>('excel');
const selectedIds = ref<Array<number | string>>([]);
const errorText = ref('');

// ===== 派生（摘要口径：student_name 无兜底，一律自兜「考生」）=====
function displayName(p?: null | Plan) {
  return (p?.student_name ?? '').trim() || '考生';
}
function volunteerCount(p?: null | Plan) {
  const list = p?.content?.optimal_plan;
  return Array.isArray(list) ? list.length : 0;
}
const who = computed(() => displayName(plan.value));

// ===== 文件名解析：四层兜底（M4-6-OC-7 修好后接线第 1–3 层；当前恒走第 4 层）=====
/** 解 RFC2047：=?utf-8?b?...?= / =?utf-8?q?...?= */
function decodeMimeHeader(v: string): string {
  return v.replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (_m, cs, enc, text) => {
    try {
      if (String(enc).toLowerCase() === 'b') {
        const bin = atob(text);
        return new TextDecoder(cs).decode(
          Uint8Array.from(bin, (c) => c.charCodeAt(0)),
        );
      }
      return decodeURIComponent(text.replace(/_/g, ' '));
    } catch {
      return '';
    }
  });
}

function resolveFilename(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  let h = raw;
  // 1) RFC5987 filename*=UTF-8''…（后端目前不发，留着，M4-6-OC-7 修好自动生效）
  const m1 = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(h);
  if (m1?.[1]) {
    try {
      return decodeURIComponent(m1[1].trim());
    } catch {
      /* fallthrough */
    }
  }
  // 2) RFC2047 整串编码（后端当前实际形态，需先解码）
  if (/=\?[^?]+\?[bBqQ]\?/.test(h)) h = decodeMimeHeader(h);
  // 3) 普通 filename=
  const m2 = /filename\s*=\s*"?([^";]+)"?/i.exec(h);
  if (m2?.[1]) {
    const name = m2[1].trim();
    if (name && !name.startsWith('=?')) {
      try {
        return decodeURIComponent(name);
      } catch {
        return name;
      }
    }
  }
  // 4) 本地兜底（口径与后端 export_filename 一致）
  return fallback;
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ===== 错误详情（状态码按 PM 实测清单映射，前端不“纠正”后端语义）=====
async function describeExportError(e: any): Promise<string> {
  const status: number | undefined = e?.__httpStatus; // W-6 已盖章进 Blob
  let detail = '';
  if (e instanceof Blob) {
    try {
      detail = JSON.parse(await e.text())?.error ?? '';
    } catch {
      /* 非 JSON 错误体（如导出中途异常截断）忽略详情 */
    }
  }
  const base =
    status === 400
      ? '不支持的导出格式'
      : status === 403
        ? '无权导出该方案（仅可导出本人负责的考生）'
        : status === 404
          ? '方案不存在或已删除'
          : status === 503
            ? '导出功能未就绪：服务器缺少导出依赖'
            : status === 500
              ? '导出失败，请稍后重试'
              : '导出失败';
  return detail ? `${base}：${detail}` : base;
}

// ===== 载入：方案摘要 + 同考生全部方案（批量候选）=====
async function loadPageData() {
  pageLoading.value = true;
  errorText.value = '';
  try {
    const [detail, plans] = await Promise.all([
      getPlanDetail(PLAN_ID),
      studentId ? getStudentPlans(Number(studentId)) : Promise.resolve([]),
    ]);
    plan.value = detail;
    peerPlans.value = plans;
    // 默认全选
    selectedIds.value = plans.map((p) => p.id);
  } catch (error: any) {
    const detailMsg = typeof error?.error === 'string' ? error.error : '';
    errorText.value = detailMsg
      ? `加载方案数据失败：${detailMsg}`
      : '加载方案数据失败';
  } finally {
    pageLoading.value = false;
  }
}

// ===== 单方案导出 =====
async function runExport() {
  exporting.value = true;
  errorText.value = '';
  // 本地兜底名：志愿方案_{planId}_{display_name}.{ext}（与后端同名规则一致）
  const localName = `志愿方案_${PLAN_ID}_${who.value}.${
    EXT[singleFormat.value] ?? 'dat'
  }`;
  try {
    const blob = await exportPlan(PLAN_ID, {
      format: singleFormat.value as ExportFormat,
    });
    // api 层不回响应头（M4-6-OC-7 后端 header 亦不可用）⇒ raw 传 undefined，恒走第 4 层兜底
    saveBlob(blob, resolveFilename(undefined, localName));
    message.success('导出成功');
  } catch (error: any) {
    errorText.value = await describeExportError(error);
  } finally {
    exporting.value = false;
  }
}

// ===== 批量导出 =====
async function runBatchExport() {
  // 空选不发请求（硬约束 9：否则会命中后端 plan_ids:[] → 404 的反直觉分支）
  if (selectedIds.value.length === 0) return;
  batchExporting.value = true;
  errorText.value = '';
  const count = selectedIds.value.length;
  const localName =
    batchFormat.value === 'excel'
      ? '批量志愿方案.xlsx'
      : `批量志愿方案_${batchFormat.value.toUpperCase()}.zip`;
  try {
    const blob = await batchExportPlans({
      plan_ids: selectedIds.value.map((id) => Number(id)),
      export_format: batchFormat.value as ExportFormat,
    });
    saveBlob(blob, resolveFilename(undefined, localName));
    message.success(`已导出 ${count} 个方案`);
  } catch (error: any) {
    errorText.value = await describeExportError(error);
  } finally {
    batchExporting.value = false;
  }
}

// ===== 返回方案列表（显式 push，禁 router.back()）=====
function handleBackToList() {
  router.push(
    studentId ? `/workflow/students/${studentId}/plans` : '/workflow/students',
  );
}

onMounted(loadPageData);
</script>

<template>
  <Page title="方案导出" content-class="p-6">
    <ASpin :spinning="pageLoading">
      <div class="flex flex-col gap-4">
        <!-- ① 方案摘要 -->
        <ACard size="small" title="方案摘要">
          <ADescriptions :column="4" size="small">
            <ADescriptionsItem label="方案名称">
              {{ plan?.name ?? '—' }}
            </ADescriptionsItem>
            <ADescriptionsItem label="考生">
              {{ plan ? displayName(plan) : '—' }}
            </ADescriptionsItem>
            <ADescriptionsItem label="方案类型">
              {{ plan?.type_display ?? plan?.type ?? '—' }}
            </ADescriptionsItem>
            <ADescriptionsItem label="志愿数">
              {{ plan ? volunteerCount(plan) : '—' }}
            </ADescriptionsItem>
          </ADescriptions>
        </ACard>

        <!-- ② 单方案导出 -->
        <ACard size="small" title="单方案导出">
          <div class="flex items-center gap-4">
            <ARadio.Group
              v-model:value="singleFormat"
              :options="FORMAT_OPTIONS"
              button-style="solid"
              option-type="button"
            />
            <AButton :loading="exporting" type="primary" @click="runExport">
              <ArrowDown />
              导出
            </AButton>
          </div>
        </ACard>

        <!-- ③ 批量导出 -->
        <ACard size="small" title="批量导出">
          <p class="mb-3 text-sm text-muted-foreground">
            导出该考生名下方案；PDF/Word 将打包为 ZIP
          </p>
          <ACheckbox.Group
            v-model:value="selectedIds"
            class="mb-4 flex flex-col gap-1"
          >
            <ACheckbox v-for="p in peerPlans" :key="p.id" :value="p.id">
              {{ p.name }}（{{ displayName(p) }} ·
              {{ p.type_display ?? p.type }} · {{ volunteerCount(p) }} 志愿）
            </ACheckbox>
          </ACheckbox.Group>
          <div v-if="peerPlans.length === 0" class="mb-4 text-muted-foreground">
            该考生名下暂无方案
          </div>
          <div class="flex items-center gap-4">
            <ARadio.Group
              v-model:value="batchFormat"
              :options="FORMAT_OPTIONS"
              button-style="solid"
              option-type="button"
            />
            <AButton
              :disabled="selectedIds.length === 0"
              :loading="batchExporting"
              type="primary"
              @click="runBatchExport"
            >
              <ArrowDown />
              批量导出（已选 {{ selectedIds.length }}）
            </AButton>
          </div>
        </ACard>

        <!-- ④ 最近一次错误详情（全局拦截器已弹通用文案，这里只补充详情，不再弹窗） -->
        <AAlert
          v-if="errorText"
          :message="errorText"
          closable
          show-icon
          type="error"
        />

        <!-- ⑤ 返回方案列表 -->
        <div>
          <AButton @click="handleBackToList">
            <ArrowLeft />
            返回方案列表
          </AButton>
        </div>
      </div>
    </ASpin>
  </Page>
</template>
