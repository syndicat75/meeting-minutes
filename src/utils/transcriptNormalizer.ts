/**
 * @file src/utils/transcriptNormalizer.ts
 * @description AI 전사 세그먼트(TranscriptSegment), 직접 작성 발언(ManualEntry), 범용 회의록 행(MeetingRow)을
 * 화자별 대화록에서 일관되게 읽고 편집·동기화하기 위한 공통 정규화 및 양방향 동기화 유틸리티.
 * - 기존 manualEntries[].text 저장 구조와 신규 meetingRows[].content 저장 구조를 모두 완벽 호환합니다.
 * - 중복 표시를 방지하면서 실시간 수정/추가 사항이 즉시 반영되도록 지원합니다.
 */

import {
  Meeting,
  ManualEntry,
  TranscriptSegment,
  MeetingContentRow,
} from '../types/meeting';
import { MeetingRow } from '../types/meetingUniversal';
import { logger } from './logger';

/**
 * 원본 데이터 컬렉션 출처 타입
 */
export type TranscriptOriginCollection = 'transcripts' | 'manualEntries' | 'meetingRows';

/**
 * 화자별 대화록 통합 표준 모델
 */
export interface NormalizedTranscriptEntry {
  id: string;
  source: 'ai' | 'manual';
  rawSource: string;
  speakerId: string;
  speakerName: string;
  text: string;
  isEmptyText: boolean;
  timestampSeconds: number;
  endSeconds: number;
  hasExplicitTimestamp: boolean;
  category?: string;
  agendaId?: string;
  agendaTitle?: string;
  originalAiText?: string;
  originalText?: string;
  editedText?: string;
  correctionStatus?: string;
  editedBy?: 'user' | 'ai_context' | 'none';
  correctionReason?: string;
  isUserEdited?: boolean;
  needsReview?: boolean;
  isOfficial?: boolean;
  isImportant?: boolean;
  order?: number;
  createdAt?: string;
  updatedAt?: string;
  originCollection: TranscriptOriginCollection;
  linkedRowId?: string;
  linkedManualEntryId?: string;
  originalData: TranscriptSegment | ManualEntry | MeetingRow | Record<string, any>;
}

/**
 * normalizeTranscriptEntry 옵션 인터페이스
 */
export interface NormalizeTranscriptOptions {
  originCollection?: TranscriptOriginCollection;
  meeting?: Meeting;
  linkedRow?: MeetingRow;
}

/**
 * AI 화자 ID를 참석자 매핑 정보 기반 표시명으로 변환합니다.
 * @param {Meeting | undefined} meeting 회의 객체
 * @param {string} speakerId 화자 ID (예: speaker_1)
 * @param {string} [fallbackName] 매핑이 없을 때 사용할 대체 화자명
 * @returns {string} 화면에 표시할 화자명
 */
export function resolveTranscriptSpeakerDisplayName(
  meeting: Meeting | undefined,
  speakerId: string,
  fallbackName?: string
): string {
  logger.debug('resolveTranscriptSpeakerDisplayName called', { speakerId });

  if (meeting?.speakerMapping && speakerId) {
    const mappedAttendeeId = meeting.speakerMapping[speakerId];
    if (mappedAttendeeId) {
      const attendee = (meeting.attendees || []).find((a) => a.id === mappedAttendeeId);
      if (attendee) {
        return `${attendee.name} (${attendee.role || attendee.position || '참석자'})`;
      }
    }
  }

  if (fallbackName && fallbackName.trim()) {
    return fallbackName.trim();
  }

  const match = (speakerId || '').match(/speaker_?(\d+)/i);
  if (match) {
    return `화자 ${match[1]}`;
  }

  return speakerId || '참석자 미지정';
}

/**
 * 기본 템플릿 생성 시 자동 삽입되는 플레이스홀더 행(row_1~row_3, row_legacy_*) 여부를 판별합니다.
 * 실제 회의 발언과 무관한 템플릿 기본 행이 화자별 대화록에 잘못 노출되는 것을 방지합니다.
 * @param {MeetingRow} row 검사할 MeetingRow 객체
 * @returns {boolean} 기본 템플릿 행 여부
 */
export function isTemplateDefaultMeetingRow(row: MeetingRow): boolean {
  logger.debug('isTemplateDefaultMeetingRow called', { rowId: row?.id });
  if (!row || !row.id) return false;
  const isDefaultId = /^row_[123]$/.test(row.id) || /^row_legacy_\d+$/.test(row.id);
  const hasTimestamp = typeof row.timestampSeconds === 'number';
  const hasCreatedAt = Boolean(row.createdAt);
  return isDefaultId && !hasTimestamp && !hasCreatedAt;
}

/**
 * 서로 다른 데이터 구조(text / content / editedText)에서 본문 텍스트를 안전하게 추출합니다.
 * @param {Record<string, any>} entry 원본 항목 객체
 * @param {TranscriptOriginCollection} [originCollection] 원본 컬렉션 구분
 * @returns {string} 정규화된 본문 문자열
 */
export function extractNormalizedTranscriptText(
  entry: Record<string, any>,
  originCollection?: TranscriptOriginCollection
): string {
  logger.debug('extractNormalizedTranscriptText called', {
    id: entry?.id,
    originCollection,
  });

  if (!entry || typeof entry !== 'object') {
    return '';
  }

  if (originCollection === 'meetingRows') {
    const raw = entry.content ?? entry.text ?? '';
    return typeof raw === 'string' ? raw : String(raw ?? '');
  }

  if (originCollection === 'manualEntries') {
    // ManualEntry 표준 필드는 text이며, 이전 버그로 content만 기록된 경우까지 안전 호환
    if (typeof entry.text === 'string' && entry.text.trim().length > 0) {
      return entry.text;
    }
    if (typeof entry.content === 'string' && entry.content.trim().length > 0) {
      return entry.content;
    }
    const fallback = entry.text ?? entry.content ?? '';
    return typeof fallback === 'string' ? fallback : String(fallback ?? '');
  }

  if (originCollection === 'transcripts') {
    const raw = entry.text ?? entry.editedText ?? entry.content ?? '';
    return typeof raw === 'string' ? raw : String(raw ?? '');
  }

  // 컬렉션이 명시되지 않은 범용 호출인 경우: content ?? text ?? '' 규칙 적용
  const genericRaw =
    typeof entry.content === 'string' && entry.content.length > 0
      ? entry.content
      : entry.text ?? entry.content ?? entry.editedText ?? '';
  return typeof genericRaw === 'string' ? genericRaw : String(genericRaw ?? '');
}

/**
 * AI 전사 세그먼트, 직접 작성 항목(ManualEntry), 또는 범용 회의록 행(MeetingRow)을
 * 화자별 대화록 표준 구조(NormalizedTranscriptEntry)로 변환합니다.
 * @param {TranscriptSegment | ManualEntry | MeetingRow | Record<string, any>} entry 원본 발언 객체
 * @param {NormalizeTranscriptOptions} [options] 정규화 옵션 (원본 컬렉션, 회의 컨텍스트, 연동 행)
 * @returns {NormalizedTranscriptEntry} 표준화된 대화록 항목
 */
export function normalizeTranscriptEntry(
  entry: TranscriptSegment | ManualEntry | MeetingRow | Record<string, any>,
  options: NormalizeTranscriptOptions = {}
): NormalizedTranscriptEntry {
  const rawEntry = (entry || {}) as Record<string, any>;
  const inferredCollection: TranscriptOriginCollection =
    options.originCollection ||
    ('startSeconds' in rawEntry
      ? 'transcripts'
      : 'content' in rawEntry && !('text' in rawEntry)
      ? 'meetingRows'
      : 'manualEntries');

  logger.debug('normalizeTranscriptEntry called', {
    id: rawEntry.id,
    inferredCollection,
  });

  const isAi =
    inferredCollection === 'transcripts' &&
    rawEntry.source !== 'manual';

  if (isAi) {
    const speakerId = String(rawEntry.speakerId || 'speaker_1');
    const text = extractNormalizedTranscriptText(rawEntry, 'transcripts');
    const startSeconds = typeof rawEntry.startSeconds === 'number' ? rawEntry.startSeconds : 0;
    const endSeconds =
      typeof rawEntry.endSeconds === 'number' ? rawEntry.endSeconds : startSeconds + 5;

    return {
      id: String(rawEntry.id || `seg_${Date.now()}`),
      source: 'ai',
      rawSource: String(rawEntry.source || 'ai_transcription'),
      speakerId,
      speakerName: resolveTranscriptSpeakerDisplayName(
        options.meeting,
        speakerId,
        rawEntry.speakerName
      ),
      text,
      isEmptyText: text.trim().length === 0,
      timestampSeconds: startSeconds,
      endSeconds,
      hasExplicitTimestamp: typeof rawEntry.startSeconds === 'number',
      category: rawEntry.category || rawEntry.suggestedCategory,
      agendaId: rawEntry.agendaId,
      agendaTitle: rawEntry.agendaTitle,
      originalAiText: rawEntry.originalAiText,
      originalText: rawEntry.originalText,
      editedText: rawEntry.editedText,
      correctionStatus: rawEntry.correctionStatus,
      editedBy: rawEntry.editedBy,
      correctionReason: rawEntry.correctionReason,
      isUserEdited: Boolean(rawEntry.isUserEdited),
      needsReview: Boolean(rawEntry.needsReview),
      isOfficial: true,
      isImportant: false,
      createdAt: rawEntry.createdAt,
      updatedAt: rawEntry.editedAt || rawEntry.updatedAt,
      originCollection: 'transcripts',
      originalData: entry,
    };
  }

  // 직접 작성(ManualEntry 또는 source === 'manual' MeetingRow) 정규화
  const linkedRow = options.linkedRow;
  const useLinkedRowOverrides =
    Boolean(linkedRow) &&
    Boolean(linkedRow?.updatedAt) &&
    (!rawEntry.updatedAt ||
      new Date(linkedRow!.updatedAt!).getTime() > new Date(rawEntry.updatedAt).getTime());

  const resolvedText = useLinkedRowOverrides && linkedRow?.content
    ? linkedRow.content
    : extractNormalizedTranscriptText(rawEntry, inferredCollection);

  const resolvedSpeakerName = (
    (useLinkedRowOverrides ? linkedRow?.speakerName : undefined) ||
    rawEntry.speakerName ||
    '참석자 미지정'
  ).trim() || '참석자 미지정';

  const resolvedCategory =
    (useLinkedRowOverrides ? linkedRow?.category : undefined) || rawEntry.category;
  const resolvedAgendaId =
    (useLinkedRowOverrides ? linkedRow?.agendaId : undefined) || rawEntry.agendaId;
  const resolvedAgendaTitle =
    (useLinkedRowOverrides ? linkedRow?.agendaTitle : undefined) || rawEntry.agendaTitle;

  const hasExplicitTimestamp = typeof rawEntry.timestampSeconds === 'number';
  const timestampSeconds = hasExplicitTimestamp ? rawEntry.timestampSeconds : 0;

  const entryId = String(rawEntry.id || `manual_${Date.now()}`);
  const linkedManualEntryId =
    inferredCollection === 'meetingRows' && entryId.startsWith('row_manual_')
      ? entryId.slice('row_manual_'.length)
      : inferredCollection === 'manualEntries'
      ? entryId
      : undefined;

  return {
    id: entryId,
    source: 'manual',
    rawSource: String(rawEntry.source || 'manual'),
    speakerId: `manual_${resolvedSpeakerName}`,
    speakerName: resolvedSpeakerName,
    text: resolvedText,
    isEmptyText: resolvedText.trim().length === 0,
    timestampSeconds,
    endSeconds: timestampSeconds + 10,
    hasExplicitTimestamp,
    category: resolvedCategory,
    agendaId: resolvedAgendaId,
    agendaTitle: resolvedAgendaTitle,
    isUserEdited: Boolean(rawEntry.isUserEdited),
    needsReview: false,
    isOfficial: rawEntry.isOfficial !== undefined ? Boolean(rawEntry.isOfficial) : true,
    isImportant: Boolean(rawEntry.isImportant || rawEntry.importance === 'high' || rawEntry.importance === 'urgent'),
    order: typeof rawEntry.order === 'number' ? rawEntry.order : undefined,
    createdAt: rawEntry.createdAt,
    updatedAt: (useLinkedRowOverrides ? linkedRow?.updatedAt : rawEntry.updatedAt) || rawEntry.createdAt,
    originCollection: inferredCollection,
    linkedRowId:
      inferredCollection === 'manualEntries'
        ? `row_manual_${entryId}`
        : inferredCollection === 'meetingRows'
        ? entryId
        : undefined,
    linkedManualEntryId,
    originalData: entry,
  };
}

/**
 * 회의 객체의 transcripts, manualEntries, 그리고 직접 작성된 meetingRows를
 * 중복 없이 통합하여 시간/작성 순으로 정렬된 표준 대화록 배열을 생성합니다.
 * @param {Meeting} meeting 회의 객체
 * @returns {NormalizedTranscriptEntry[]} 통합 정렬된 대화록 항목 배열
 */
export function buildUnifiedTranscriptEntries(meeting: Meeting): NormalizedTranscriptEntry[] {
  logger.debug('buildUnifiedTranscriptEntries called', {
    meetingId: meeting?.id,
    transcriptCount: meeting?.transcripts?.length || 0,
    manualCount: meeting?.manualEntries?.length || 0,
    meetingRowCount: meeting?.meetingRows?.length || 0,
  });

  if (!meeting) return [];

  const unified: NormalizedTranscriptEntry[] = [];
  const consumedRowIds = new Set<string>();

  // 1. AI 전사 세그먼트 정규화
  (meeting.transcripts || []).forEach((seg) => {
    unified.push(
      normalizeTranscriptEntry(seg, {
        originCollection: 'transcripts',
        meeting,
      })
    );
  });

  // 2. meetingRows 인덱싱 (manualEntries와 연동된 행 중복 방지 및 최신 수정본 반영)
  const rowById = new Map<string, MeetingRow>();
  (meeting.meetingRows || []).forEach((row) => {
    if (row && row.id) {
      rowById.set(row.id, row);
    }
  });

  // 3. 직접 작성 항목(manualEntries) 정규화
  const manualEntryIds = new Set<string>();
  (meeting.manualEntries || []).forEach((entry) => {
    if (!entry) return;
    if (entry.id) {
      manualEntryIds.add(entry.id);
    }
    const linkedRowId = `row_manual_${entry.id}`;
    const linkedRow = rowById.get(linkedRowId);
    if (linkedRow) {
      consumedRowIds.add(linkedRowId);
    }

    unified.push(
      normalizeTranscriptEntry(entry, {
        originCollection: 'manualEntries',
        meeting,
        linkedRow,
      })
    );
  });

  // 4. meetingRows에 직접 추가되었거나(manualEntries에 없는) source === 'manual' 항목 연동
  (meeting.meetingRows || []).forEach((row) => {
    if (!row || !row.id) return;
    if (consumedRowIds.has(row.id)) return;
    if (row.source !== 'manual') return;
    if (isTemplateDefaultMeetingRow(row)) return;

    // row_manual_{id} 형태이고 이미 manualEntries에 있으면 중복 제외
    if (row.id.startsWith('row_manual_')) {
      const originId = row.id.slice('row_manual_'.length);
      if (manualEntryIds.has(originId)) return;
    }

    // 화자가 지정되었거나 타임스탬프가 있거나 row_manual_ 출처인 행만 대화록에 통합
    const hasSpeaker = Boolean(row.speakerName && row.speakerName.trim().length > 0);
    const hasTime = typeof row.timestampSeconds === 'number';
    const isLinkedManualRow = row.id.startsWith('row_manual_');
    if (!hasSpeaker && !hasTime && !isLinkedManualRow) return;

    unified.push(
      normalizeTranscriptEntry(row, {
        originCollection: 'meetingRows',
        meeting,
      })
    );
  });

  // 5. 시간순 -> 순서(order) -> 생성시각 순 정렬
  unified.sort((a, b) => {
    if (a.timestampSeconds !== b.timestampSeconds) {
      return a.timestampSeconds - b.timestampSeconds;
    }
    if (typeof a.order === 'number' && typeof b.order === 'number' && a.order !== b.order) {
      return a.order - b.order;
    }
    return (a.createdAt || '').localeCompare(b.createdAt || '');
  });

  return unified;
}

/**
 * ManualEntry 객체를 대응하는 MeetingRow(id: `row_manual_${entry.id}`)로 변환합니다.
 * @param {ManualEntry} entry 직접 작성 발언 객체
 * @param {number} order 행 순서
 * @param {MeetingRow} [existingRow] 기존 연동 행 (추가 컬럼/결정사항 보존용)
 * @returns {MeetingRow} 변환된 MeetingRow 객체
 */
export function convertManualEntryToMeetingRow(
  entry: ManualEntry,
  order: number,
  existingRow?: MeetingRow
): MeetingRow {
  logger.debug('convertManualEntryToMeetingRow called', { entryId: entry.id, order });
  const text = extractNormalizedTranscriptText(entry, 'manualEntries');
  const sec = entry.timestampSeconds;
  const timeDisplay =
    typeof sec === 'number'
      ? `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
      : existingRow?.timeDisplay;

  return {
    ...(existingRow || {}),
    id: `row_manual_${entry.id}`,
    order: existingRow?.order ?? order,
    agendaId: entry.agendaId,
    agendaTitle: entry.agendaTitle,
    category: entry.category || existingRow?.category || '논의',
    speakerId: entry.speakerId,
    speakerName: entry.speakerName,
    content: text,
    source: 'manual',
    timestampSeconds: sec,
    timeDisplay,
    importance: entry.isImportant ? 'high' : existingRow?.importance || 'medium',
    isUserEdited: true,
    createdAt: entry.createdAt || existingRow?.createdAt,
    updatedAt: entry.updatedAt || new Date().toISOString(),
  };
}

/**
 * MeetingRow 배열로부터 레거시 contentRows 배열을 동기화 생성합니다.
 * @param {MeetingRow[]} rows 범용 회의록 행 배열
 * @returns {MeetingContentRow[]} 동기화된 레거시 contentRows 배열
 */
export function buildLegacyContentRowsFromMeetingRows(rows: MeetingRow[]): MeetingContentRow[] {
  logger.debug('buildLegacyContentRowsFromMeetingRows called', { count: rows.length });
  return rows.map((r, i) => ({
    id: r.id,
    category: r.category,
    content: r.speakerName ? `[${r.speakerName}] ${r.content}` : r.content,
    order: i,
  }));
}

/**
 * ManualEntry 수정/생성 시 기존 meetingRows에 연동된 행(`row_manual_${entry.id}`)이 있으면 함께 업데이트합니다.
 * @param {MeetingRow[] | undefined} existingRows 현재 meetingRows 배열
 * @param {ManualEntry} entry 수정된 ManualEntry
 * @returns {MeetingRow[] | undefined} 업데이트된 meetingRows (연동 행이 없으면 undefined 반환)
 */
export function syncUpdatedManualEntryToMeetingRows(
  existingRows: MeetingRow[] | undefined,
  entry: ManualEntry
): MeetingRow[] | undefined {
  logger.debug('syncUpdatedManualEntryToMeetingRows called', { entryId: entry.id });
  if (!existingRows || existingRows.length === 0) return undefined;

  const targetRowId = `row_manual_${entry.id}`;
  const hasTarget = existingRows.some((r) => r.id === targetRowId);
  if (!hasTarget) return undefined;

  return existingRows.map((row, idx) =>
    row.id === targetRowId ? convertManualEntryToMeetingRow(entry, idx, row) : row
  );
}

/**
 * ManualEntry 삭제 시 기존 meetingRows에 연동된 행(`row_manual_${entryId}`)이 있으면 함께 제거합니다.
 * @param {MeetingRow[] | undefined} existingRows 현재 meetingRows 배열
 * @param {string} entryId 삭제된 ManualEntry ID
 * @returns {MeetingRow[] | undefined} 정리된 meetingRows (변경이 없으면 undefined 반환)
 */
export function removeManualEntryFromMeetingRows(
  existingRows: MeetingRow[] | undefined,
  entryId: string
): MeetingRow[] | undefined {
  logger.debug('removeManualEntryFromMeetingRows called', { entryId });
  if (!existingRows || existingRows.length === 0) return undefined;

  const targetRowId = `row_manual_${entryId}`;
  if (!existingRows.some((r) => r.id === targetRowId)) return undefined;

  return existingRows
    .filter((r) => r.id !== targetRowId)
    .map((r, idx) => ({ ...r, order: idx }));
}

/**
 * UniversalMeetingContent에서 `row_manual_${entryId}` 행을 수정했을 때 대응하는 ManualEntry도 함께 동기화합니다.
 * @param {ManualEntry[] | undefined} existingEntries 현재 manualEntries 배열
 * @param {MeetingRow} savedRow 저장된 MeetingRow 객체
 * @returns {ManualEntry[] | undefined} 동기화된 manualEntries (대상 항목이 없으면 undefined 반환)
 */
export function syncSavedMeetingRowToManualEntries(
  existingEntries: ManualEntry[] | undefined,
  savedRow: MeetingRow
): ManualEntry[] | undefined {
  logger.debug('syncSavedMeetingRowToManualEntries called', { rowId: savedRow.id });
  if (!existingEntries || existingEntries.length === 0) return undefined;
  if (!savedRow.id.startsWith('row_manual_')) return undefined;

  const entryId = savedRow.id.slice('row_manual_'.length);
  const exists = existingEntries.some((e) => e.id === entryId);
  if (!exists) return undefined;

  const now = new Date().toISOString();
  return existingEntries.map((entry) => {
    if (entry.id !== entryId) return entry;
    // 혹시 이전 버그로 남아있을 수 있는 content 잔여 키 제거 후 text로 정규화 저장
    const cleaned = { ...entry } as Record<string, any>;
    delete cleaned.content;
    return {
      ...(cleaned as ManualEntry),
      text: savedRow.content,
      category: savedRow.category || entry.category,
      speakerId: savedRow.speakerId || entry.speakerId,
      speakerName: savedRow.speakerName?.trim() || entry.speakerName,
      agendaId: savedRow.agendaId,
      agendaTitle: savedRow.agendaTitle,
      updatedAt: savedRow.updatedAt || now,
    };
  });
}
