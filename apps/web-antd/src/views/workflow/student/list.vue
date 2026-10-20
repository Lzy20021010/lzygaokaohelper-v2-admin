<script setup lang="ts">
import type { VxeTableGridOptions } from '#/adapter/vxe-table';
import type { Student, UserInfo } from '#/api/workflow/student';

import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';

import {
  Button as AButton,
  Popconfirm as APopconfirm,
  message,
} from 'ant-design-vue';

import { useVbenForm } from '#/adapter/form';
import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  deleteStudent,
  EXAM_TYPE_OPTIONS,
  getCounselorList,
  getStudentListPage,
} from '#/api/workflow/student';

// 路由和消息提示
const router = useRouter();

// B3-b：page/page_size 由 vxe 分页器持有，这里只存筛选条件
const filterParams = ref<Record<string, any>>({});

// 当前选中的考试类型和招生年份
const currentExamType = ref<'GK' | 'VE' | undefined>();
const currentAdmissionYear = ref<number>();

// 咨询师列表缓存（用于显示咨询师姓名）
const counselorMap = ref<Map<number, string>>(new Map());
const counselorLoaded = ref(false);

// 当前年份（用于招生年份选项）
const CURRENT_YEAR = new Date().getFullYear();

// 生成招生年份选项（2022 年至当前年份）
const ENROLLMENT_YEAR_OPTIONS = Array.from(
  { length: CURRENT_YEAR - 2022 + 1 },
  (_, i) => ({
    label: `${CURRENT_YEAR - i}`,
    value: CURRENT_YEAR - i,
  }),
);

/**
 * 获取考生类别选项（根据 Django 模型 get_candidate_type_choices 函数硬编码）
 * @param examType 考试类型
 * @param admissionYear 招生年份
 */
function getCandidateTypeOptions(
  examType?: 'GK' | 'VE',
  admissionYear?: number,
) {
  if (!examType) return [];

  // 普通高考（GK）- 所有年份通用
  if (examType === 'GK') {
    return [
      { label: '物理组', value: 'WL' },
      { label: '历史组', value: 'LS' },
    ];
  }

  // 高职分类考试（VE）- 根据招生年份区分
  if (examType === 'VE') {
    return (admissionYear ?? CURRENT_YEAR) <= 2026
      ? [
          { label: '面向高中生类', value: 'GS' },
          { label: '农林类', value: 'NL' },
          { label: '畜牧类', value: 'XM' },
          { label: '渔业类', value: 'FY' },
          { label: '土木工程类', value: 'TM' },
          { label: '制造类', value: 'ZZ' },
          { label: '电工类', value: 'DG' },
          { label: '电子类', value: 'DZ' },
          { label: '化工类', value: 'HG' },
          { label: '纺织类', value: 'MZ' },
          { label: '服装类', value: 'FZ' },
          { label: '食品类', value: 'SP' },
          { label: '汽车类', value: 'QC' },
          { label: '城市轨道交通类', value: 'GD' },
          { label: '铁道运输类', value: 'TD' },
          { label: '航运技术管理类', value: 'HY' },
          { label: '计算机类', value: 'CP' },
          { label: '医药卫生类', value: 'YW' },
          { label: '形象设计类', value: 'XS' },
          { label: '财经管理类', value: 'CJ' },
          { label: '商贸管理类', value: 'SM' },
          { label: '物流管理类', value: 'WG' },
          { label: '旅游服务类', value: 'LY' },
          { label: '餐饮类', value: 'CY' },
          { label: '美术与设计类', value: 'MS' },
          { label: '音乐与表演类', value: 'YY' },
          { label: '广播影视类', value: 'GB' },
          { label: '体育类', value: 'TY' },
          { label: '教育类', value: 'JY' },
          { label: '办公事务类', value: 'BG' },
          { label: '公共管理与服务类', value: 'GG' },
        ]
      : [
          { label: '面向高中生类', value: 'GS' },
          { label: '生物类', value: 'SW' },
          { label: '土建类', value: 'TJ' },
          { label: '化学类', value: 'HX' },
          { label: '机械类', value: 'JX' },
          { label: '电工类', value: 'DG' },
          { label: '美术类', value: 'MS' },
          { label: '信息类', value: 'XX' },
          { label: '医卫类', value: 'YW' },
          { label: '经管类', value: 'JG' },
          { label: '教育类', value: 'JY' },
          { label: '旅游类', value: 'LY' },
          { label: '表演类', value: 'BY' },
        ];
  }

  return [];
}

// 动态计算考生类别选项
const candidateTypeOptions = computed(() => {
  return getCandidateTypeOptions(
    currentExamType.value,
    currentAdmissionYear.value,
  );
});

/**
 * 加载咨询师列表并建立 ID 到姓名的映射
 */
async function loadCounselorMap() {
  if (counselorLoaded.value) {
    console.warn('咨询师列表已加载过，跳过');
    return;
  }

  try {
    console.warn('开始调用 getCounselorList API...');
    const counselors = await getCounselorList();
    console.warn('getCounselorList API 返回结果:', counselors);
    console.warn(
      '返回数据类型:',
      typeof counselors,
      '是否为数组:',
      Array.isArray(counselors),
    );

    const map = new Map<number, string>();
    if (Array.isArray(counselors) && counselors.length > 0) {
      counselors.forEach((counselor: UserInfo) => {
        // 显示格式：姓名 (用户名)，与 form.vue 保持一致
        const name = counselor.name
          ? `${counselor.name} (${counselor.username})`
          : counselor.username || `ID:${counselor.id}`;
        console.warn(`添加咨询师缓存 - ID: ${counselor.id}, name: ${name}`);
        map.set(counselor.id, name);
      });
    } else {
      console.warn('咨询师列表为空或非数组:', counselors);
    }

    counselorMap.value = map;
    counselorLoaded.value = true;
    console.warn('咨询师缓存 Map:', Object.fromEntries(map));
    console.warn('咨询师列表已加载:', map.size, '人');
  } catch (error) {
    console.error('加载咨询师列表失败，异常信息:', error);
    if (error instanceof Error) {
      console.error('错误堆栈:', error.stack);
    }
    // 不阻断页面加载，继续执行
  }
}

// ===== 表格（B3-b：框架 useVbenVxeGrid + 数据代理；本页是全项目唯一有服务端分页语义的列表）=====
const gridOptions: VxeTableGridOptions<Student> = {
  border: true,
  columns: [
    { field: 'id', fixed: 'left', title: 'ID', width: 60 },
    { field: 'name', minWidth: 110, title: '姓名' },
    {
      field: 'gender',
      formatter: ({ cellValue }) => (cellValue === 'M' ? '男' : '女'),
      title: '性别',
      width: 80,
    },
    {
      field: 'admission_year',
      formatter: ({ cellValue }) => cellValue ?? '-',
      title: '招生年份',
      width: 100,
    },
    {
      field: 'exam_type',
      formatter: ({ cellValue }) =>
        cellValue === 'GK' ? '普通高考' : '高职分类考试',
      title: '考试类型',
      width: 120,
    },
    {
      field: 'candidate_type',
      showOverflow: 'tooltip',
      slots: { default: 'candidateType' },
      title: '考生类别',
      width: 120,
    },
    {
      field: 'optional_subjects',
      slots: { default: 'optionalSubjects' },
      title: '再选科目',
      width: 110,
    },
    {
      field: 'score',
      formatter: ({ cellValue }) => cellValue ?? '-',
      title: '分数',
      width: 80,
    },
    {
      field: 'rank',
      formatter: ({ cellValue }) => cellValue ?? '-',
      title: '位次',
      width: 80,
    },
    { field: 'mobile', title: '手机号', width: 120 },
    {
      field: 'wechat',
      formatter: ({ cellValue }) => cellValue || '-',
      title: '微信',
      width: 120,
    },
    {
      field: 'consultant',
      slots: { default: 'consultant' },
      title: '咨询师',
      width: 110,
    },
    {
      field: 'action',
      fixed: 'right',
      slots: { default: 'action' },
      title: '操作',
      width: 300,
    },
  ],
  emptyText: '暂无考生数据',
  // 🔴 本页有服务端分页：分页器必须显式声明启用（B3-a-OC-4；不写则依赖全局默认，
  // 一旦全局 config 变化就会静默漂移，且审阅时无法 grep 到本意）
  pagerConfig: { enabled: true, pageSize: 20 },
  proxyConfig: {
    // 后端返回 { success, data, count, has_more }，与全局默认映射（items/total）不同，必须覆盖
    response: { result: 'data', list: 'data', total: 'count' },
    ajax: {
      // params = { page: { currentPage, pageSize }, sort, filters, form, ... }
      query: async (params: any) => {
        const { currentPage, pageSize } = params.page;
        try {
          return await getStudentListPage({
            ...filterParams.value,
            ordering: 'id', // 稳定排序，翻页不重不漏
            page: currentPage,
            page_size: pageSize,
          });
        } catch {
          // 错误文案由全局拦截器弹出（见 api/request.ts），此处只保证 grid 不卡在 loading
          return { count: 0, data: [] };
        }
      },
    },
  },
  rowConfig: { keyField: 'id' },
};

const [Grid, gridApi] = useVbenVxeGrid({ gridOptions });

// ===== 单元格渲染：逻辑逐字沿用改造前 customRender，仅入参 record → row =====
function candidateTypeLabel(record: Student) {
  const examType = record.exam_type;
  const admissionYear = record.admission_year;
  const candidateType = record.candidate_type;

  if (!examType || !candidateType) return candidateType || '-';

  // 传入招生年份以获取正确的选项
  const options = getCandidateTypeOptions(examType, admissionYear);
  const option = options.find((opt) => opt.value === candidateType);
  return option?.label || candidateType;
}

function optionalSubjectsLabel(record: Student) {
  const value = record.optional_subjects;

  if (!value || value.trim() === '') return '-';
  // 将科目代码转换为中文显示 (严格遵循后端模型定义)
  const subjectMap: Record<string, string> = {
    CH: '化学',
    BI: '生物',
    PO: '政治',
    GE: '地理',
  };
  // 使用正则分割，自动处理逗号后的空格，避免产生多余空格
  return value
    .split(/,\s*/)
    .filter((code) => code.trim())
    .map((code) => {
      const trimmedCode = code.trim();
      return subjectMap[trimmedCode] || trimmedCode;
    })
    .join(', ');
}

function consultantLabel(record: Student) {
  const value = record.consultant;
  if (!value) return '未分配';
  return counselorMap.value.get(value) || `ID:${value}`;
}

// 使用 Vben Form 创建查询表单
const [QueryForm, formApi] = useVbenForm({
  // 默认展开
  collapsed: false,
  // 提交函数
  handleSubmit: onSubmit,
  // 布局方式
  layout: 'horizontal',
  schema: [
    {
      component: 'Input',
      componentProps: {
        placeholder: '请输入姓名、手机号或微信号', // 更新提示文本，包含微信号
      },
      fieldName: 'search',
      label: '搜索',
    },
    {
      component: 'Select',
      componentProps: {
        options: ENROLLMENT_YEAR_OPTIONS,
        placeholder: '请选择招生年份',
        allowClear: true,
      },
      fieldName: 'admission_year', // 统一使用 admission_year
      label: '招生年份',
    },
    {
      component: 'Select',
      componentProps: {
        options: EXAM_TYPE_OPTIONS,
        placeholder: '请选择考试类型',
        allowClear: true,
      },
      dependencies: {
        triggerFields: ['admission_year', 'exam_type'], // 更新依赖字段
        async trigger(values: any, actions: any) {
          // 当考试类型或招生年份变化时，清空考生类别
          const examType = values.exam_type;
          const admissionYear = values.admission_year; // 统一使用 admissionYear

          if (!examType || !admissionYear) {
            await actions.setFieldValue('candidate_type', undefined);
          }
        },
      },
      fieldName: 'exam_type',
      label: '考试类型',
    },
    {
      component: 'Select',
      componentProps: {
        options: candidateTypeOptions.value,
        placeholder: '请选择考生类别',
        allowClear: true,
        disabled: true,
      },
      dependencies: {
        triggerFields: ['admission_year', 'exam_type'], // 更新依赖字段
        async componentProps(values: any) {
          const examType = values.exam_type as 'GK' | 'VE' | undefined;
          const admissionYear = values.admission_year as number | undefined; // 统一使用 admissionYear

          const newOptions = getCandidateTypeOptions(examType, admissionYear);

          return {
            options: newOptions,
            placeholder: (() => {
              if (!examType || !admissionYear) {
                return '请先选择考试类型和招生年份';
              }
              if (newOptions.length > 0) {
                return '请选择考生类别';
              }
              return '暂无可选类别';
            })(),
            disabled: !examType || !admissionYear || newOptions.length === 0,
          };
        },
      },
      fieldName: 'candidate_type',
      label: '考生类别',
    },
  ],
  // 表单项排列方式
  wrapperClass: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-4',
});

// 监听考试类型和招生年份变化，更新考生类别选项
watch(
  [currentExamType, currentAdmissionYear],
  ([newExamType, newAdmissionYear]) => {
    // 清空考生类别选择
    if (!newExamType || !newAdmissionYear) {
      formApi.setFieldValue('candidate_type', undefined);
    }

    // 动态更新考生类别字段的选项
    const newOptions = getCandidateTypeOptions(newExamType, newAdmissionYear);

    formApi.updateSchema([
      {
        fieldName: 'candidate_type',
        componentProps: {
          options: newOptions,
          placeholder: (() => {
            if (!newExamType || !newAdmissionYear) {
              return '请先选择考试类型和招生年份';
            }
            if (newOptions.length > 0) {
              return '请选择考生类别';
            }
            return '暂无可选类别';
          })(),
          disabled:
            !newExamType || !newAdmissionYear || newOptions.length === 0,
        },
      },
    ]);
  },
  { immediate: true },
);

// 处理查询表单提交
// 搜索：更新筛选条件 → reload（reload 会把页码重置到第 1 页，query 不会）
async function onSubmit(values: Record<string, any>) {
  filterParams.value = { ...values };
  await gridApi.reload();
}

// 查看详情
function handleView(record: Student) {
  router.push(`/workflow/students/${record.id}/detail`);
}

// 编辑
function handleEdit(record: Student) {
  router.push(`/workflow/students/${record.id}/edit`);
}

// 查看档案
function handleProfile(record: Student) {
  router.push(`/workflow/students/${record.id}/profile`);
}

// 删除
async function handleDelete(record: Student) {
  try {
    await deleteStudent(record.id);
    message.success('删除成功');
  } catch (error) {
    console.error('删除失败:', error);
    message.error('删除失败');
    return;
  }
  // 删除后刷新当前页（页码越界时 vxe 会自动回退到最后一页）
  await gridApi.reload();
}

// 创建考生
function handleCreate() {
  router.push('/workflow/students/create');
}

// onMounted - 仅预热咨询师映射（表格数据由 proxyConfig 自动加载，见 use-vxe-grid.vue 的 autoLoad 分支）
onMounted(async () => {
  await loadCounselorMap();
});
</script>

<template>
  <Page
    content-class="p-6"
    description="管理名下考生档案，支持条件筛选与详情跳转"
    title="考生管理"
  >
    <!-- 搜索过滤 -->
    <div class="mb-6 rounded-lg bg-white shadow">
      <div class="border-b px-6 py-4">
        <h2 class="flex items-center text-lg font-semibold">
          <i class="lucide-search mr-2"></i>
          搜索过滤
        </h2>
      </div>
      <div class="p-6">
        <QueryForm />
      </div>
    </div>

    <!-- 考生列表 -->
    <div class="rounded-lg bg-white shadow">
      <div class="border-b px-6 py-4">
        <div class="flex items-center justify-between">
          <h2 class="flex items-center text-lg font-semibold">
            <i class="lucide-users mr-2"></i>
            考生列表
          </h2>
          <AButton type="primary" @click="handleCreate">
            <i class="lucide-plus"></i>
            创建考生
          </AButton>
        </div>
      </div>
      <div class="p-6">
        <Grid>
          <template #candidateType="{ row }">
            {{ candidateTypeLabel(row as Student) }}
          </template>
          <template #optionalSubjects="{ row }">
            {{ optionalSubjectsLabel(row as Student) }}
          </template>
          <template #consultant="{ row }">
            {{ consultantLabel(row as Student) }}
          </template>
          <template #action="{ row }">
            <div class="flex flex-wrap items-center gap-2">
              <AButton
                type="default"
                size="small"
                @click="handleView(row as Student)"
              >
                <i class="lucide-eye"></i>
                查看
              </AButton>
              <AButton
                type="primary"
                size="small"
                @click="handleEdit(row as Student)"
              >
                <i class="lucide-edit"></i>
                编辑
              </AButton>
              <AButton
                type="default"
                size="small"
                @click="handleProfile(row as Student)"
              >
                <i class="lucide-file-text"></i>
                档案
              </AButton>
              <APopconfirm
                title="确认删除该考生吗？"
                ok-text="确定"
                cancel-text="取消"
                @confirm="handleDelete(row as Student)"
              >
                <AButton danger type="primary" size="small">
                  <i class="lucide-trash-2"></i>
                  删除
                </AButton>
              </APopconfirm>
            </div>
          </template>
        </Grid>
      </div>
    </div>
  </Page>
</template>
