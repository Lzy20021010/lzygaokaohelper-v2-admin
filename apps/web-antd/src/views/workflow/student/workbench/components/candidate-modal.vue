<script setup lang="ts">
/**
 * FE-W3 · 候选池弹窗（四档 Tab）
 * 🔴 四档计数 N 直接取响应 band_counts（截断前总数，API-R1-FIX 新增），不是本页条数。
 * 🔴 关键词搜索走 ragSearch，criteria 只传 exam_type / candidate_type，
 *    禁传任何年份键（P0-R1 根因：2026 届会被全过滤成空）。
 * 🔴 「加入」后弹窗不关（连续挑），右上角显示已加入条数，关闭时统一提交给志愿表。
 */
import type { RagSearchItem } from '#/api/rag/search';
import type { RankRecommendItem } from '#/api/core_data/rank-recommend';

import { computed, ref } from 'vue';

import {
  Button as AButton,
  Input as AInput,
  Modal as AModal,
  TabPane as ATabPane,
  Tabs as ATabs,
  Tag as ATag,
} from 'ant-design-vue';

import { ragSearch } from '#/api/rag/search';

const props = defineProps<{
  bandCounts?: { pillow?: number; rush?: number; safe?: number; stable?: number };
  candidateType?: string;
  examType?: string;
  items: RankRecommendItem[];
  open: boolean;
}>();

const emit = defineEmits<{
  (e: 'commit', picked: RankRecommendItem[]): void;
  (e: 'update:open', v: boolean): void;
}>();

const BAND_META: Record<string, { color: string; text: string }> = {
  pillow: { color: '#8B8B94', text: '垫' },
  rush: { color: '#FF4D4F', text: '冲' },
  safe: { color: '#2BA471', text: '保' },
  stable: { color: '#006BE6', text: '稳' },
};

const activeBand = ref('all');
const keyword = ref('');
const searching = ref(false);
const searchError = ref('');
const ragExtra = ref<RagSearchItem[]>([]);
const picked = ref<Map<number, RankRecommendItem>>(new Map());

interface CandRow {
  band: string;
  key: number;
  major: string;
  plan: null | string;
  prevLow: null | string;
  prevRank: null | string;
  raw: RankRecommendItem;
  tuition: null | string;
  uni: string;
}

/** rag 关键词通道结果归一为候选行（通道降级：无 R2 五键/无折算，相应列显示「—」） */
function fromRagItem(r: RagSearchItem): RankRecommendItem {
  return {
    admission_data_id: r.admission_data_id,
    admission_major_id: -r.admission_data_id,
    latest: {
      planned_enrollment: r.raw?.planned_enrollment ?? null,
      tuition_fee: r.raw?.tuition_fee ?? null,
    },
    major: { name: r.major_name },
    prev_year: {
      admission_rank: r.raw?.admission_rank ?? null,
      lowest_score: r.raw?.lowest_score ?? null,
    },
    suggest_band: '',
    university: { name: r.university_name },
  } as RankRecommendItem;
}

const allCands = computed<CandRow[]>(() => {
  const rows: CandRow[] = [];
  const seen = new Set<number>();
  for (const it of [...props.items, ...ragExtra.value.map(fromRagItem)]) {
    const k = it.admission_data_id ?? it.admission_major_id;
    if (seen.has(k)) continue; // 按 admission_data_id 与位次通道去重后并入
    seen.add(k);
    rows.push({
      key: k,
      uni: it.university?.name ?? '—',
      major: it.major?.name ?? '—',
      plan: it.latest?.planned_enrollment ?? null,
      tuition: it.latest?.tuition_fee ?? null,
      prevLow: it.prev_year?.lowest_score ?? null,
      prevRank: it.prev_year?.admission_rank ?? null,
      band: it.suggest_band ?? '',
      raw: it,
    });
  }
  return rows;
});

const filtered = computed(() =>
  activeBand.value === 'all'
    ? allCands.value
    : allCands.value.filter((c) => c.band === activeBand.value),
);

function bandTotal() {
  const b = props.bandCounts;
  if (!b) return '—';
  return (b.rush ?? 0) + (b.stable ?? 0) + (b.safe ?? 0) + (b.pillow ?? 0);
}

function bandLabel(key: 'all' | 'pillow' | 'rush' | 'safe' | 'stable') {
  if (key === 'all') return `全部 ${bandTotal()}`;
  return `${BAND_META[key].text} ${props.bandCounts?.[key] ?? '—'}`;
}

function isPicked(key: number) {
  return picked.value.has(key);
}

function togglePick(row: CandRow) {
  const map = new Map(picked.value);
  if (map.has(row.key)) map.delete(row.key);
  else map.set(row.key, row.raw);
  picked.value = map;
}

async function doSearch() {
  const q = keyword.value.trim();
  searchError.value = '';
  if (!q) {
    ragExtra.value = [];
    return;
  }
  searching.value = true;
  try {
    const criteria: Record<string, string | number> = {};
    if (props.examType) criteria.exam_type = props.examType;
    if (props.candidateType) criteria.candidate_type = props.candidateType;
    const res = await ragSearch({
      criteria,
      include_raw: true,
      query: q,
      top_k: 20,
    });
    ragExtra.value = res.results ?? [];
  } catch (e: any) {
    searchError.value = `关键词通道检索失败：${e?.message ?? ''}（位次通道不受影响）`;
  } finally {
    searching.value = false;
  }
}

function afterOpenChange(v: boolean) {
  emit('update:open', v);
  if (!v) {
    // 关闭时统一提交给志愿表
    emit('commit', [...picked.value.values()]);
    picked.value = new Map();
    ragExtra.value = [];
  }
}
</script>

<template>
  <AModal
    :open="props.open"
    :footer="null"
    :width="1000"
    title="候选池"
    @update:open="afterOpenChange"
  >
    <div class="cm-top">
      <div class="cm-search">
        <AInput
          v-model:value="keyword"
          allow-clear
          placeholder="关键词检索（走 RAG 通道，不加年份过滤）"
          style="width: 320px"
          @press-enter="doSearch"
        />
        <AButton :loading="searching" size="small" @click="doSearch">搜索</AButton>
      </div>
      <span class="cm-picked">已加入 {{ picked.size }} 条</span>
    </div>
    <div v-if="searchError" class="cm-error">{{ searchError }}</div>
    <ATabs v-model:activeKey="activeBand" size="small">
      <ATabPane key="all" :tab="bandLabel('all')" />
      <ATabPane key="rush" :tab="bandLabel('rush')" />
      <ATabPane key="stable" :tab="bandLabel('stable')" />
      <ATabPane key="safe" :tab="bandLabel('safe')" />
      <ATabPane key="pillow" :tab="bandLabel('pillow')" />
    </ATabs>
    <div class="cm-list">
      <div class="cm-row cm-head">
        <span>院校</span><span>专业</span><span>计划数</span><span>学费</span>
        <span>去年最低分</span><span>去年最低位次</span><span>档位</span><span>操作</span>
      </div>
      <div v-for="c in filtered" :key="c.key" class="cm-row">
        <span :title="c.uni">{{ c.uni }}</span>
        <span :title="c.major">{{ c.major }}</span>
        <span>{{ c.plan ?? '—' }}</span>
        <span>{{ c.tuition ?? '—' }}</span>
        <span>{{ c.prevLow ?? '—' }}</span>
        <span>{{ c.prevRank ?? '—' }}</span>
        <span>
          <ATag v-if="BAND_META[c.band]" :color="BAND_META[c.band].color" class="band-tag">
            {{ BAND_META[c.band].text }}
          </ATag>
          <template v-else>—</template>
        </span>
        <span>
          <AButton
            :type="isPicked(c.key) ? 'default' : 'primary'"
            size="small"
            @click="togglePick(c)"
          >
            {{ isPicked(c.key) ? '已加' : '加入' }}
          </AButton>
        </span>
      </div>
      <div v-if="filtered.length === 0" class="cm-empty">
        当前档位暂无候选——调整上方筛选条件后点「打开候选池」重新拉取。
      </div>
    </div>
  </AModal>
</template>

<style scoped>
.cm-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.cm-search {
  display: flex;
  gap: 8px;
  align-items: center;
}

.cm-picked {
  font-size: 12px;
  color: var(--primary, #1677ff);
}

.cm-error {
  margin-bottom: 8px;
  padding: 6px 10px;
  font-size: 12px;
  color: #cf1322;
  background: #fff1f0;
  border: 1px solid #ffa39e;
  border-radius: 6px;
}

.cm-list {
  max-height: 52vh;
  overflow: auto;
  border: 1px solid var(--border, #f0f0f0);
  border-radius: 6px;
}

.cm-row {
  display: grid;
  grid-template-columns: 1.4fr 1.2fr 0.6fr 0.7fr 0.8fr 0.9fr 0.5fr 0.8fr;
  gap: 6px;
  align-items: center;
  padding: 4px 8px;
  font-size: 12px;
  border-bottom: 1px solid var(--border, #f5f5f5);
}

.cm-head {
  font-weight: 600;
  background: var(--muted, #fafafa);
}

.band-tag {
  margin: 0;
  color: #fff;
}

.cm-empty {
  padding: 24px;
  color: var(--muted-foreground, #999);
  text-align: center;
}
</style>