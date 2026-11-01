<script setup lang="ts">
import type { Student } from '#/api/workflow/student';

import { computed } from 'vue';

import { Tag as ATag } from 'ant-design-vue';

import { EXAM_TYPE_OPTIONS, getEnumLabel } from '#/api/workflow/student';

const props = defineProps<{ student: null | Student }>();

const examTypeLabel = computed(() =>
  props.student ? getEnumLabel(EXAM_TYPE_OPTIONS, props.student.exam_type) : '-',
);

// M4-3-OC-4：VE-GS 判定用原始代码（detail 接口返回的 candidate_type 即原始码）
const isVeGs = computed(
  () => props.student?.exam_type === 'VE' && props.student?.candidate_type === 'GS',
);
</script>

<template>
  <div class="profile-card">
    <div class="pc-name">
      <span class="pc-name-text">{{ props.student?.name ?? '-' }}</span>
      <ATag v-if="props.student" color="blue">{{ examTypeLabel }}</ATag>
    </div>
    <div class="pc-line">
      <template v-if="props.student">
        <span>{{ props.student.admission_year }} 届</span>
        <span class="pc-sep">·</span>
        <span>科类 {{ props.student.candidate_type || '-' }}</span>
        <template v-if="props.student.optional_subjects">
          <span class="pc-sep">·</span>
          <span>科目 {{ props.student.optional_subjects }}</span>
        </template>
      </template>
      <span v-else>-</span>
    </div>
    <div class="pc-line pc-figures">
      <template v-if="props.student">
        <span v-if="props.student.score != null">
          分 {{ props.student.score }}
        </span>
        <span v-if="props.student.rank != null">位 {{ props.student.rank }}</span>
        <span v-if="isVeGs && props.student.manual_eq_score">
          等位分 {{ props.student.manual_eq_score }}
        </span>
        <span>咨询师 {{ props.student.consultant ?? '-' }}</span>
      </template>
      <span v-else>-</span>
    </div>
  </div>
</template>

<style scoped>
.profile-card {
  display: flex;
  flex-direction: column;
  min-width: 180px;
  gap: 2px;
}

.pc-name {
  display: flex;
  gap: 8px;
  align-items: center;
}

.pc-name-text {
  font-size: 16px;
  font-weight: 600;
}

.pc-line {
  display: flex;
  gap: 6px;
  font-size: 12px;
  color: var(--muted-foreground, #666);
}

.pc-figures {
  font-weight: 500;
}

.pc-sep {
  color: var(--border, #d9d9d9);
}
</style>