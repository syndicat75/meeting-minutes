/**
 * @file src/config/tableLayoutConfig.ts
 * @description 표형 회의록(UniversalMeetingContent)의 컬럼별 권장 너비 비율, 최소 너비(min-width),
 * 너비 프리셋(좁게/보통/넓게), 및 동적 colgroup/테이블 전체 최소 너비 계산을 중앙 관리하는 설정 모듈.
 * "회의 내용" 컬럼이 한 글자씩 세로로 압축되는 현상을 원천 방지하고
 * 회의록 가독성 우선순위(회의 내용 > 결정/조치사항 > 구분/화자 > 담당자/기한 > 번호/관리)를 보장합니다.
 */

import { ColumnDefinition, ColumnWidthPreset } from '../types/meetingUniversal';
import { logger } from '../utils/logger';

/**
 * 단일 컬럼의 테이블 레이아웃 명세
 */
export interface TableColumnLayoutSpec {
  key: string;
  defaultPreset: ColumnWidthPreset;
  baseWeight: number;
  minWidthPx: number;
  align: 'left' | 'center';
}

/**
 * 계산된 colgroup 및 테이블 레이아웃 결과
 */
export interface ComputedTableColumnLayout {
  key: string;
  percentWidth: number;
  minWidthPx: number;
  preset: ColumnWidthPreset;
  align: 'left' | 'center';
}

export interface ComputedMeetingTableLayout {
  tableMinWidthPx: number;
  numberColumn: ComputedTableColumnLayout;
  dynamicColumns: Record<string, ComputedTableColumnLayout>;
  managementColumn: ComputedTableColumnLayout;
}

/**
 * 고정 시스템 컬럼(번호, 관리) 및 기본 표준 컬럼 너비/최소폭 중앙 정의
 * PC 표준 9컬럼 기준 비율:
 * - 번호: ~4% (min 50px)
 * - 구분: ~10% (min 115px)
 * - 화자: ~11% (min 135px)
 * - 회의 내용: ~28~32% (min 400px)
 * - 결정사항: ~13~15% (min 190px)
 * - 조치사항: ~13~15% (min 190px)
 * - 담당자: ~7~8% (min 100px)
 * - 기한: ~7~8% (min 110px)
 * - 관리: ~8~9% (min 120px)
 */
export const COLUMN_WIDTHS: Record<string, TableColumnLayoutSpec> = {
  number: {
    key: 'number',
    defaultPreset: 'narrow',
    baseWeight: 4,
    minWidthPx: 50,
    align: 'center',
  },
  category: {
    key: 'category',
    defaultPreset: 'normal',
    baseWeight: 10,
    minWidthPx: 115,
    align: 'left',
  },
  speakerName: {
    key: 'speakerName',
    defaultPreset: 'normal',
    baseWeight: 11,
    minWidthPx: 135,
    align: 'left',
  },
  content: {
    key: 'content',
    defaultPreset: 'wide',
    baseWeight: 31,
    minWidthPx: 400,
    align: 'left',
  },
  agendaTitle: {
    key: 'agendaTitle',
    defaultPreset: 'normal',
    baseWeight: 12,
    minWidthPx: 160,
    align: 'left',
  },
  subAgenda: {
    key: 'subAgenda',
    defaultPreset: 'normal',
    baseWeight: 10,
    minWidthPx: 140,
    align: 'left',
  },
  timeDisplay: {
    key: 'timeDisplay',
    defaultPreset: 'narrow',
    baseWeight: 6,
    minWidthPx: 85,
    align: 'center',
  },
  decision: {
    key: 'decision',
    defaultPreset: 'wide',
    baseWeight: 14,
    minWidthPx: 190,
    align: 'left',
  },
  actionItemTask: {
    key: 'actionItemTask',
    defaultPreset: 'wide',
    baseWeight: 14,
    minWidthPx: 190,
    align: 'left',
  },
  assignee: {
    key: 'assignee',
    defaultPreset: 'narrow',
    baseWeight: 7.5,
    minWidthPx: 100,
    align: 'left',
  },
  dueDate: {
    key: 'dueDate',
    defaultPreset: 'narrow',
    baseWeight: 7.5,
    minWidthPx: 110,
    align: 'left',
  },
  status: {
    key: 'status',
    defaultPreset: 'narrow',
    baseWeight: 7,
    minWidthPx: 100,
    align: 'center',
  },
  department: {
    key: 'department',
    defaultPreset: 'normal',
    baseWeight: 9,
    minWidthPx: 120,
    align: 'left',
  },
  referenceMaterial: {
    key: 'referenceMaterial',
    defaultPreset: 'normal',
    baseWeight: 10,
    minWidthPx: 140,
    align: 'left',
  },
  importance: {
    key: 'importance',
    defaultPreset: 'narrow',
    baseWeight: 6.5,
    minWidthPx: 90,
    align: 'center',
  },
  notes: {
    key: 'notes',
    defaultPreset: 'normal',
    baseWeight: 11,
    minWidthPx: 150,
    align: 'left',
  },
  management: {
    key: 'management',
    defaultPreset: 'narrow',
    baseWeight: 8.5,
    minWidthPx: 120,
    align: 'center',
  },
};

/**
 * 너비 프리셋 한국어 라벨
 */
export const COLUMN_WIDTH_PRESET_LABELS: Record<ColumnWidthPreset, string> = {
  narrow: '좁게',
  normal: '보통',
  wide: '넓게',
};

/**
 * 프리셋 변경 시 가중치 및 최소폭 배율
 */
const PRESET_MULTIPLIERS: Record<ColumnWidthPreset, number> = {
  narrow: 0.78,
  normal: 1.0,
  wide: 1.32,
};

/**
 * 사용자 정의 컬럼의 데이터 타입별 기본 너비 프리셋을 반환합니다.
 * @param {ColumnDefinition} col 컬럼 정의
 * @returns {ColumnWidthPreset} 기본 너비 프리셋
 */
export function getDefaultWidthPresetForColumn(col: ColumnDefinition): ColumnWidthPreset {
  logger.debug('getDefaultWidthPresetForColumn called', { key: col.key, type: col.type });
  if (col.widthPreset) return col.widthPreset;
  const spec = COLUMN_WIDTHS[col.key];
  if (spec) return spec.defaultPreset;
  if (col.type === 'longtext') return 'wide';
  if (col.type === 'number' || col.type === 'checkbox' || col.type === 'date' || col.type === 'status') {
    return 'narrow';
  }
  return 'normal';
}

/**
 * 단일 컬럼의 기준 가중치와 최소 너비(px)를 계산합니다.
 * @param {ColumnDefinition} col 컬럼 정의
 * @returns {{ weight: number; minWidthPx: number; preset: ColumnWidthPreset; align: 'left' | 'center' }}
 */
export function resolveColumnBaseMetrics(col: ColumnDefinition): {
  weight: number;
  minWidthPx: number;
  preset: ColumnWidthPreset;
  align: 'left' | 'center';
} {
  logger.debug('resolveColumnBaseMetrics called', { key: col.key, widthPreset: col.widthPreset });
  const spec = COLUMN_WIDTHS[col.key];
  const preset = getDefaultWidthPresetForColumn(col);

  if (spec) {
    const basePreset = spec.defaultPreset;
    // 사용자가 명시적으로 프리셋을 변경한 경우에만 기본값 대비 배율 적용
    const multiplier =
      col.widthPreset && col.widthPreset !== basePreset
        ? PRESET_MULTIPLIERS[col.widthPreset] / PRESET_MULTIPLIERS[basePreset]
        : 1;

    // 핵심 '회의 내용' 컬럼의 최소 너비는 어떤 프리셋에서도 320px 미만으로 내려가지 않도록 보호
    const rawMin = Math.round(spec.minWidthPx * multiplier);
    const protectedMin =
      col.key === 'content' ? Math.max(320, rawMin) : Math.max(80, rawMin);

    return {
      weight: Math.max(4, Number((spec.baseWeight * multiplier).toFixed(2))),
      minWidthPx: protectedMin,
      preset,
      align: spec.align,
    };
  }

  // 사용자 정의 컬럼 기본 스펙
  const customMinByPreset: Record<ColumnWidthPreset, number> = {
    narrow: 110,
    normal: 150,
    wide: 230,
  };
  const customWeightByPreset: Record<ColumnWidthPreset, number> = {
    narrow: 8,
    normal: 11,
    wide: 16,
  };

  return {
    weight: customWeightByPreset[preset],
    minWidthPx: customMinByPreset[preset],
    preset,
    align: col.type === 'checkbox' || col.type === 'number' ? 'center' : 'left',
  };
}

/**
 * 현재 화면에 표시 중인 컬럼 목록을 기반으로 테이블 전체 최소 너비와
 * colgroup 각 열의 정규화된 백분율(%) 너비를 일괄 계산합니다.
 * 사용자 정의 컬럼이 추가되더라도 기본 핵심 컬럼(특히 '회의 내용')의 최소폭이 축소되지 않고
 * 테이블 전체 최소폭이 확장되어 가로 스크롤로 가독성을 보호합니다.
 * @param {ColumnDefinition[]} visibleCols 표시 중인 동적 컬럼 목록
 * @returns {ComputedMeetingTableLayout} 계산된 테이블 및 컬럼 레이아웃
 */
export function computeMeetingTableLayout(
  visibleCols: ColumnDefinition[]
): ComputedMeetingTableLayout {
  logger.debug('computeMeetingTableLayout called', { visibleColCount: visibleCols.length });

  const numberSpec = COLUMN_WIDTHS.number;
  const managementSpec = COLUMN_WIDTHS.management;

  const colMetrics = visibleCols.map((col) => ({
    col,
    ...resolveColumnBaseMetrics(col),
  }));

  const totalWeight =
    numberSpec.baseWeight +
    colMetrics.reduce((acc, m) => acc + m.weight, 0) +
    managementSpec.baseWeight;

  const sumMinWidths =
    numberSpec.minWidthPx +
    colMetrics.reduce((acc, m) => acc + m.minWidthPx, 0) +
    managementSpec.minWidthPx;

  // 각 컬럼이 percentage 배분 하에서도 자신의 minWidthPx 이상을 확보하도록 최소 테이블 폭 산출
  const minRequiredForPercentages = Math.max(
    Math.ceil((numberSpec.minWidthPx * totalWeight) / numberSpec.baseWeight),
    Math.ceil((managementSpec.minWidthPx * totalWeight) / managementSpec.baseWeight),
    ...colMetrics.map((m) => Math.ceil((m.minWidthPx * totalWeight) / m.weight))
  );

  // PC 표형 기본 최소 너비는 1360px ~ sumMinWidths 이상 보장 (핵심 컬럼 압축 방지)
  const tableMinWidthPx = Math.max(1360, sumMinWidths, minRequiredForPercentages);

  const dynamicColumns: Record<string, ComputedTableColumnLayout> = {};
  colMetrics.forEach((m) => {
    dynamicColumns[m.col.key] = {
      key: m.col.key,
      percentWidth: Number(((m.weight / totalWeight) * 100).toFixed(2)),
      minWidthPx: m.minWidthPx,
      preset: m.preset,
      align: m.align,
    };
  });

  return {
    tableMinWidthPx,
    numberColumn: {
      key: 'number',
      percentWidth: Number(((numberSpec.baseWeight / totalWeight) * 100).toFixed(2)),
      minWidthPx: numberSpec.minWidthPx,
      preset: 'narrow',
      align: 'center',
    },
    dynamicColumns,
    managementColumn: {
      key: 'management',
      percentWidth: Number(((managementSpec.baseWeight / totalWeight) * 100).toFixed(2)),
      minWidthPx: managementSpec.minWidthPx,
      preset: 'narrow',
      align: 'center',
    },
  };
}
