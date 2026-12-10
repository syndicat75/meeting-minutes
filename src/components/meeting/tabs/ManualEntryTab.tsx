/**
 * @file src/components/meeting/tabs/ManualEntryTab.tsx
 * @description 회의내용 직접 입력(사람이 직접 키보드로 작성) 전용 탭 컴포넌트.
 * 기본 정보에서 사전 입력한 안건과 참석자(화자)를 바탕으로,
 * "1단계: 안건 선택 ➔ 2단계: 안건별 화자 선택 ➔ 3단계: 화자의 발언 입력"의
 * 체계적이고 직관적인 흐름을 지원합니다.
 * 또한 안건별 그룹 모아보기, 시간순 전체보기, 타임스탬프 연동, Action Item 등록,
 * 실시간 자동 저장 및 본문 표(MeetingRows) 연동 기능을 제공합니다.
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Keyboard,
  Mic,
  Clock,
  User,
  Plus,
  Trash2,
  Edit2,
  Check,
  X,
  Star,
  ArrowUp,
  ArrowDown,
  Sparkles,
  Save,
  Search,
  Filter,
  CheckSquare,
  Square,
  FileText,
  AlertCircle,
  Calendar,
  ListOrdered,
  Bold,
  List,
  RotateCcw,
  Layers,
  ChevronRight,
  ListTodo,
  Tag,
  ArrowRight,
  FolderOpen,
  Send,
  Users,
} from 'lucide-react';
import {
  Meeting,
  ManualEntry,
  ManualActionItem,
  Attendee,
  TranscriptSegment,
} from '../../../types/meeting';
import {
  MeetingRow,
  MeetingAgenda,
  DEFAULT_MEETING_CATEGORIES,
} from '../../../types/meetingUniversal';
import {
  createNewManualEntry,
  createNewManualActionItem,
  reorderManualEntries,
  sortManualEntriesByTimestamp,
  saveManualEntryLocalBackup,
  getManualEntryLocalBackup,
} from '../../../services/manualEntryService';
import { requestComprehensiveMeetingSummary } from '../../../services/transcriptionClientService';
import { formatDuration, formatSecondsToTime } from '../../../utils/formatters';
import { logger } from '../../../utils/logger';
import {
  extractNormalizedTranscriptText,
  convertManualEntryToMeetingRow,
  syncUpdatedManualEntryToMeetingRows,
  removeManualEntryFromMeetingRows,
  buildLegacyContentRowsFromMeetingRows,
} from '../../../utils/transcriptNormalizer';

interface ManualEntryTabProps {
  meeting: Meeting;
  isReadOnly: boolean;
  onUpdateMeeting: (partial: Partial<Meeting>) => void;
  onSave: () => Promise<void>;
  isRecording?: boolean;
  currentRecordDurationSeconds?: number;
  onNavigateTab?: (tabKey: string) => void;
}

type SubViewMode = 'speaker_entries' | 'freeform_memo' | 'action_items' | 'merged_timeline';
type EntriesViewGrouping = 'by_agenda' | 'chronological';

/**
 * 구분 배지 색상 스타일 반환 헬퍼
 */
const getCategoryBadgeClass = (category?: string) => {
  switch (category) {
    case '개회':
      return 'bg-blue-100 text-blue-800 border-blue-200';
    case '보고사항':
      return 'bg-sky-100 text-sky-800 border-sky-200';
    case '안건':
      return 'bg-amber-100 text-amber-900 border-amber-300 font-bold';
    case '진행사항':
      return 'bg-teal-100 text-teal-800 border-teal-200';
    case '문제점':
      return 'bg-rose-100 text-rose-800 border-rose-200 font-semibold';
    case '논의':
      return 'bg-purple-100 text-purple-800 border-purple-200';
    case '결정사항':
      return 'bg-emerald-100 text-emerald-900 border-emerald-300 font-bold';
    case 'Action Item':
      return 'bg-indigo-100 text-indigo-800 border-indigo-200 font-semibold';
    case '기타의견':
      return 'bg-slate-100 text-slate-800 border-slate-200';
    case '폐회':
      return 'bg-zinc-200 text-zinc-800 border-zinc-300';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
};

/**
 * 직접 작성 회의록 탭 컴포넌트
 */
export const ManualEntryTab: React.FC<ManualEntryTabProps> = ({
  meeting,
  isReadOnly,
  onUpdateMeeting,
  onSave,
  isRecording = false,
  currentRecordDurationSeconds = 0,
  onNavigateTab,
}) => {
  logger.debug('ManualEntryTab rendered', {
    meetingId: meeting.id,
    entriesCount: meeting.manualEntries?.length || 0,
    isRecording,
    durationSec: currentRecordDurationSeconds,
  });

  // 서브 뷰 모드
  const [activeSubMode, setActiveSubMode] = useState<SubViewMode>('speaker_entries');
  // 발언 목록 그룹핑 모드 (안건별 모아보기 기본)
  const [entriesGrouping, setEntriesGrouping] = useState<EntriesViewGrouping>('by_agenda');

  // 자동 저장 상태
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('saved');
  const [lastSavedTime, setLastSavedTime] = useState<string>(
    new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );

  // 안건 목록 도출 (사전 입력된 meetingAgendas 우선, 없으면 agenda 텍스트 파싱)
  const availableAgendas: MeetingAgenda[] = useMemo(() => {
    if (meeting.meetingAgendas && meeting.meetingAgendas.length > 0) {
      return meeting.meetingAgendas;
    }
    if (meeting.agenda && meeting.agenda.trim()) {
      return meeting.agenda
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((line, idx) => ({
          id: `agenda_${idx + 1}`,
          title: line.replace(/^[\d\.\-\)\*]+\s*/, '') || line,
          order: idx,
        }));
    }
    return [];
  }, [meeting.meetingAgendas, meeting.agenda]);

  const attendees: Attendee[] = meeting.attendees || [];

  // 1단계: 안건 선택 상태
  // '__all__' | '__none__' | specific agendaId | '__custom__'
  const [selectedAgendaId, setSelectedAgendaId] = useState<string>(
    availableAgendas.length > 0 ? availableAgendas[0].id : '__none__'
  );
  const [selectedAgendaTitle, setSelectedAgendaTitle] = useState<string>(
    availableAgendas.length > 0 ? availableAgendas[0].title : ''
  );
  const [customAgendaInput, setCustomAgendaInput] = useState<string>('');

  // 2단계: 화자(참석자) 선택 상태
  const [selectedSpeakerId, setSelectedSpeakerId] = useState<string>(
    attendees.length > 0 ? attendees[0].id : 'unassigned'
  );
  const [customSpeakerName, setCustomSpeakerName] = useState<string>('');

  // 3단계: 발언 구분 및 발언 내용 상태
  const [selectedCategory, setSelectedCategory] = useState<string>('논의');
  const [customCategoryInput, setCustomCategoryInput] = useState<string>('');
  const [timestampInput, setTimestampInput] = useState<string>('');
  const [speechText, setSpeechText] = useState<string>('');
  const [isOfficialSpeech, setIsOfficialSpeech] = useState<boolean>(true);
  const [isImportantSpeech, setIsImportantSpeech] = useState<boolean>(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);

  // 자유 메모 상태
  const [memoText, setMemoText] = useState<string>(meeting.freeformMemo || '');
  const [memoTemplateApplied, setMemoTemplateApplied] = useState<boolean>(false);

  // Action Item 입력 폼 상태
  const [actionTask, setActionTask] = useState<string>('');
  const [actionAssignee, setActionAssignee] = useState<string>('');
  const [actionDueDate, setActionDueDate] = useState<string>('');
  const [actionIsImportant, setActionIsImportant] = useState<boolean>(false);

  // 발언 목록 검색 및 필터 상태
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [speakerFilter, setSpeakerFilter] = useState<string>('all');
  const [agendaFilter, setAgendaFilter] = useState<string>('all');
  const [filterOnlyImportant, setFilterOnlyImportant] = useState<boolean>(false);
  const [filterOfficialOnly, setFilterOfficialOnly] = useState<boolean>(false);

  // AI 회의록 정리(요약 생성) 진행 상태
  const [isAiSummarizing, setIsAiSummarizing] = useState<boolean>(false);
  const [aiSummaryError, setAiSummaryError] = useState<string | null>(null);
  const [showAiSuccessModal, setShowAiSuccessModal] = useState<boolean>(false);

  // 디바운스 자동 저장을 위한 ref
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const speechInputRef = useRef<HTMLTextAreaElement | null>(null);

  // 컴포넌트 마운트 시 로컬스토리지 백업 점검
  useEffect(() => {
    logger.info('Checking local backup on mount', { meetingId: meeting.id });
    const backup = getManualEntryLocalBackup(meeting.id);
    if (backup) {
      const serverEntries = meeting.manualEntries || [];
      if (serverEntries.length === 0 && backup.manualEntries.length > 0) {
        logger.info('Restoring manual entries from local backup');
        onUpdateMeeting({
          manualEntries: backup.manualEntries,
          freeformMemo: backup.freeformMemo || meeting.freeformMemo,
          manualActionItems: backup.manualActionItems || meeting.manualActionItems,
        });
      }
    }
  }, [meeting.id]);

  // 안건 목록이 갱신되었을 때 선택된 안건 타이틀 동기화
  useEffect(() => {
    if (selectedAgendaId && selectedAgendaId !== '__none__' && selectedAgendaId !== '__custom__') {
      const found = availableAgendas.find((ag) => ag.id === selectedAgendaId);
      if (found) {
        setSelectedAgendaTitle(found.title);
      }
    }
  }, [selectedAgendaId, availableAgendas]);

  // 참석자 목록이 갱신되었을 때 기본 화자 설정
  useEffect(() => {
    if (selectedSpeakerId === 'unassigned' && attendees.length > 0) {
      setSelectedSpeakerId(attendees[0].id);
    }
  }, [attendees]);

  // 외부 회의 변경 시 memoText 동기화
  useEffect(() => {
    if (meeting.freeformMemo !== undefined && meeting.freeformMemo !== memoText) {
      setMemoText(meeting.freeformMemo);
    }
  }, [meeting.freeformMemo]);

  /**
   * 자동 저장 및 Firestore 동기화 헬퍼 (디바운스 1.2초)
   */
  const triggerAutoSave = (updatedMeeting: Partial<Meeting>) => {
    logger.info('triggerAutoSave called');
    setSaveStatus('saving');

    onUpdateMeeting(updatedMeeting);

    const finalEntries = updatedMeeting.manualEntries !== undefined ? updatedMeeting.manualEntries : (meeting.manualEntries || []);
    const finalMemo = updatedMeeting.freeformMemo !== undefined ? updatedMeeting.freeformMemo : (meeting.freeformMemo || '');
    const finalActionItems = updatedMeeting.manualActionItems !== undefined ? updatedMeeting.manualActionItems : (meeting.manualActionItems || []);
    saveManualEntryLocalBackup(meeting.id, finalEntries, finalMemo, finalActionItems);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(async () => {
      try {
        await onSave();
        setSaveStatus('saved');
        setLastSavedTime(
          new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        );
        logger.info('Auto-save successfully persisted to server');
      } catch (err) {
        logger.error('Auto-save failed', { error: String(err) });
        setSaveStatus('error');
      }
    }, 1200);
  };

  /**
   * [⏱ 현재시간] 버튼 클릭 핸들러
   */
  const handleInsertCurrentTime = () => {
    logger.info('handleInsertCurrentTime called', { isRecording, currentRecordDurationSeconds });
    if (isRecording && currentRecordDurationSeconds >= 0) {
      const formatted = formatDuration(currentRecordDurationSeconds);
      setTimestampInput(formatted);
    } else {
      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
      setTimestampInput(timeStr);
    }
  };

  /**
   * 타임스탬프 문자열을 초(seconds) 단위 숫자로 변환
   */
  const parseTimeToSeconds = (input: string): number | undefined => {
    if (!input || !input.trim()) return undefined;
    const parts = input.trim().split(':').map((p) => parseInt(p, 10));
    if (parts.some((p) => isNaN(p))) return undefined;

    if (parts.length === 3) {
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    } else if (parts.length === 2) {
      return parts[0] * 60 + parts[1];
    } else if (parts.length === 1) {
      return parts[0];
    }
    return undefined;
  };

  /**
   * 발언자 표시 이름 계산
   */
  const resolveSpeakerName = (): string => {
    if (selectedSpeakerId === 'other') {
      return customSpeakerName.trim() || '기타 발언자';
    }
    if (selectedSpeakerId === 'unassigned') {
      return '참석자 미지정';
    }
    const attendee = attendees.find((a) => a.id === selectedSpeakerId);
    if (attendee) {
      return attendee.name + (attendee.role ? ` (${attendee.role})` : '');
    }
    return '참석자';
  };

  /**
   * 현재 선택된 안건 제목 계산
   */
  const resolveAgendaInfo = (): { agendaId?: string; agendaTitle?: string } => {
    if (selectedAgendaId === '__none__') {
      return { agendaId: undefined, agendaTitle: undefined };
    }
    if (selectedAgendaId === '__custom__') {
      return {
        agendaId: `agenda_custom_${Date.now()}`,
        agendaTitle: customAgendaInput.trim() || '직접 입력 안건',
      };
    }
    const found = availableAgendas.find((ag) => ag.id === selectedAgendaId);
    return {
      agendaId: selectedAgendaId,
      agendaTitle: found ? found.title : selectedAgendaTitle || undefined,
    };
  };

  /**
   * 발언 구분 계산
   */
  const resolveCategory = (): string => {
    if (selectedCategory === '__custom__') {
      return customCategoryInput.trim() || '논의';
    }
    return selectedCategory;
  };

  /**
   * 템플릿 태그 텍스트에어리어에 삽입
   */
  const handleInsertTemplate = (templateTag: string) => {
    logger.info('handleInsertTemplate called', { templateTag });
    setSpeechText((prev) => {
      const separator = prev.length > 0 && !prev.endsWith('\n') ? '\n' : '';
      return `${prev}${separator}${templateTag} `;
    });
    if (speechInputRef.current) {
      speechInputRef.current.focus();
    }
  };

  /**
   * 텍스트 서식 툴바 삽입
   */
  const handleInsertFormatting = (formatType: 'bold' | 'bullet' | 'number') => {
    if (!speechInputRef.current) return;
    const textarea = speechInputRef.current;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = speechText.substring(start, end);

    let replacement = '';
    if (formatType === 'bold') {
      replacement = `**${selected || '강조 텍스트'}**`;
    } else if (formatType === 'bullet') {
      replacement = `\n- ${selected || '항목 내용'}`;
    } else if (formatType === 'number') {
      replacement = `\n1. ${selected || '항목 내용'}`;
    }

    const newText = speechText.substring(0, start) + replacement + speechText.substring(end);
    setSpeechText(newText);
  };

  /**
   * 화자별 발언 추가 또는 수정 저장
   */
  const handleSaveSpeechEntry = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    logger.info('handleSaveSpeechEntry called', { editingEntryId });

    if (!speechText.trim()) {
      alert('발언 내용을 입력해주세요.');
      return;
    }

    const speakerName = resolveSpeakerName();
    const { agendaId, agendaTitle } = resolveAgendaInfo();
    const category = resolveCategory();
    const timestampSeconds = parseTimeToSeconds(timestampInput);
    const currentEntries = [...(meeting.manualEntries || [])];

    if (editingEntryId) {
      // 수정 모드
      let editedEntry: ManualEntry | null = null;
      const updated = currentEntries.map((item) => {
        if (item.id === editingEntryId) {
          const cleaned = { ...item } as Record<string, any>;
          delete cleaned.content;
          editedEntry = {
            ...(cleaned as ManualEntry),
            speakerId: selectedSpeakerId,
            speakerName,
            agendaId,
            agendaTitle,
            category,
            timestampSeconds,
            text: speechText.trim(),
            isOfficial: isOfficialSpeech,
            isImportant: isImportantSpeech,
            updatedAt: new Date().toISOString(),
          };
          return editedEntry;
        }
        return item;
      });

      const partialUpdate: Partial<Meeting> = { manualEntries: updated };
      if (editedEntry) {
        const syncedRows = syncUpdatedManualEntryToMeetingRows(meeting.meetingRows, editedEntry);
        if (syncedRows) {
          partialUpdate.meetingRows = syncedRows;
          partialUpdate.contentRows = buildLegacyContentRowsFromMeetingRows(syncedRows);
        }
      }

      triggerAutoSave(partialUpdate);
      setEditingEntryId(null);
    } else {
      // 신규 추가 모드
      const newEntry = createNewManualEntry({
        speakerId: selectedSpeakerId,
        speakerName,
        agendaId,
        agendaTitle,
        category,
        timestampSeconds,
        text: speechText.trim(),
        isOfficial: isOfficialSpeech,
        isImportant: isImportantSpeech,
        order: currentEntries.length,
      });

      const updated = [...currentEntries, newEntry];
      triggerAutoSave({ manualEntries: updated });
    }

    // 발언 내용 리셋 (안건과 화자는 다음 연속 입력을 위해 유지!)
    setSpeechText('');
    setTimestampInput('');
    setIsImportantSpeech(false);
    if (selectedCategory === '__custom__') {
      setCustomCategoryInput('');
      setSelectedCategory('논의');
    }
    if (selectedSpeakerId === 'other') {
      setCustomSpeakerName('');
    }
    if (speechInputRef.current) {
      speechInputRef.current.focus();
    }
  };

  /**
   * 특정 안건에 바로 발언 추가하도록 폼 세팅
   */
  const handleSelectAgendaForInput = (ag: MeetingAgenda) => {
    setSelectedAgendaId(ag.id);
    setSelectedAgendaTitle(ag.title);
    if (speechInputRef.current) {
      speechInputRef.current.scrollIntoView({ behavior: 'smooth' });
      speechInputRef.current.focus();
    }
  };

  /**
   * 발언 수정 모드 진입
   */
  const handleStartEditEntry = (entry: ManualEntry) => {
    logger.info('handleStartEditEntry called', { entryId: entry.id });
    setEditingEntryId(entry.id);
    setSelectedSpeakerId(entry.speakerId || 'unassigned');
    if (entry.agendaId) {
      setSelectedAgendaId(entry.agendaId);
      setSelectedAgendaTitle(entry.agendaTitle || '');
    } else {
      setSelectedAgendaId('__none__');
    }
    setSelectedCategory(entry.category || '논의');
    setSpeechText(extractNormalizedTranscriptText(entry, 'manualEntries'));
    setIsOfficialSpeech(entry.isOfficial);
    setIsImportantSpeech(Boolean(entry.isImportant));
    setTimestampInput(
      typeof entry.timestampSeconds === 'number' ? formatDuration(entry.timestampSeconds) : ''
    );
    if (speechInputRef.current) {
      speechInputRef.current.scrollIntoView({ behavior: 'smooth' });
      speechInputRef.current.focus();
    }
  };

  /**
   * 발언 수정 취소
   */
  const handleCancelEdit = () => {
    logger.info('handleCancelEdit called');
    setEditingEntryId(null);
    setSpeechText('');
    setTimestampInput('');
    setIsImportantSpeech(false);
  };

  /**
   * 발언 삭제
   */
  const handleDeleteEntry = (entryId: string) => {
    logger.info('handleDeleteEntry called', { entryId });
    const target = (meeting.manualEntries || []).find((e) => e.id === entryId);
    if (!target) return;

    const confirmMsg = target.isImportant
      ? '⭐ 중요 표시된 발언입니다. 정말로 삭제하시겠습니까?'
      : '이 발언을 삭제하시겠습니까?';

    if (!window.confirm(confirmMsg)) return;

    const updated = (meeting.manualEntries || []).filter((e) => e.id !== entryId);
    const reordered = updated.map((item, idx) => ({ ...item, order: idx }));
    const partialUpdate: Partial<Meeting> = { manualEntries: reordered };
    const cleanedRows = removeManualEntryFromMeetingRows(meeting.meetingRows, entryId);
    if (cleanedRows) {
      partialUpdate.meetingRows = cleanedRows;
      partialUpdate.contentRows = buildLegacyContentRowsFromMeetingRows(cleanedRows);
    }
    triggerAutoSave(partialUpdate);

    if (editingEntryId === entryId) {
      handleCancelEdit();
    }
  };

  /**
   * 발언 순서 위/아래 이동
   */
  const handleMoveUp = (index: number) => {
    if (index <= 0) return;
    const updated = reorderManualEntries(meeting.manualEntries || [], index, index - 1);
    triggerAutoSave({ manualEntries: updated });
  };

  const handleMoveDown = (index: number) => {
    const list = meeting.manualEntries || [];
    if (index >= list.length - 1) return;
    const updated = reorderManualEntries(list, index, index + 1);
    triggerAutoSave({ manualEntries: updated });
  };

  /**
   * 중요(⭐) 토글
   */
  const handleToggleImportant = (entryId: string) => {
    const updated = (meeting.manualEntries || []).map((e) => {
      if (e.id === entryId) {
        return { ...e, isImportant: !e.isImportant, updatedAt: new Date().toISOString() };
      }
      return e;
    });
    triggerAutoSave({ manualEntries: updated });
  };

  /**
   * 공식/개인 토글
   */
  const handleToggleOfficial = (entryId: string) => {
    const updated = (meeting.manualEntries || []).map((e) => {
      if (e.id === entryId) {
        return { ...e, isOfficial: !e.isOfficial, updatedAt: new Date().toISOString() };
      }
      return e;
    });
    triggerAutoSave({ manualEntries: updated });
  };

  /**
   * 타임스탬프 기준 정렬
   */
  const handleSortByTimestamp = () => {
    const sorted = sortManualEntriesByTimestamp(meeting.manualEntries || []);
    triggerAutoSave({ manualEntries: sorted });
  };

  /**
   * 직접 작성 발언들을 공식 회의록 본문 표(MeetingRows)로 연동/내보내기
   */
  const handleSyncToMeetingRows = () => {
    const currentEntries = meeting.manualEntries || [];
    if (currentEntries.length === 0) {
      alert('동기화할 직접 작성 발언이 없습니다.');
      return;
    }

    const existingRows = [...(meeting.meetingRows || [])];
    const confirmed = window.confirm(
      `총 ${currentEntries.length}개의 직접 작성 발언을 [요약 및 회의내용] 본문 표(MeetingRows)로 연동하시겠습니까?\n\n- 안건, 화자, 발언 내용 및 구분이 표 행 데이터로 변환되어 저장됩니다.\n- 이미 연동된 행은 중복 생성되지 않고 최신 내용으로 업데이트됩니다.`
    );
    if (!confirmed) return;

    const mergedRows = [...existingRows];
    currentEntries.forEach((entry) => {
      const targetId = `row_manual_${entry.id}`;
      const existingIdx = mergedRows.findIndex((r) => r.id === targetId);
      if (existingIdx >= 0) {
        mergedRows[existingIdx] = convertManualEntryToMeetingRow(
          entry,
          existingIdx,
          mergedRows[existingIdx]
        );
      } else {
        mergedRows.push(convertManualEntryToMeetingRow(entry, mergedRows.length));
      }
    });

    const normalizedOrderRows = mergedRows.map((row, idx) => ({ ...row, order: idx }));
    triggerAutoSave({
      meetingRows: normalizedOrderRows,
      contentRows: buildLegacyContentRowsFromMeetingRows(normalizedOrderRows),
    });

    alert('회의록 본문 표로 성공적으로 연동되었습니다! [요약 및 회의내용] 탭에서 확인하실 수 있습니다.');
  };

  /**
   * 메모 변경 및 템플릿 삽입
   */
  const handleMemoChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const text = e.target.value;
    setMemoText(text);
    triggerAutoSave({ freeformMemo: text });
  };

  const handleApplyMemoTemplate = () => {
    if (memoText.trim() && !memoTemplateApplied) {
      if (!window.confirm('기존 메모 내용 아래에 템플릿을 추가하시겠습니까?')) return;
    }
    const template = `[회의 안건별 핵심 논의 요약]
1. 제1안건: 
   - 주요 발언 요지: 
   - 의결 및 결정사항: 

2. 제2안건: 
   - 주요 발언 요지: 
   - 의결 및 결정사항: 

[공통 결정사항]
- 

[후속 조치 과제(Action Items)]
- [담당: ] (기한: ) `;

    const next = memoText.trim() ? `${memoText}\n\n${template}` : template;
    setMemoText(next);
    setMemoTemplateApplied(true);
    triggerAutoSave({ freeformMemo: next });
  };

  /**
   * Action Item 추가 / 토글 / 삭제
   */
  const handleAddActionItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionTask.trim()) {
      alert('할 일(업무 내용)을 입력해주세요.');
      return;
    }

    const newItem = createNewManualActionItem({
      task: actionTask.trim(),
      assignee: actionAssignee.trim() || '미지정',
      dueDate: actionDueDate.trim() || '미지정',
      isImportant: actionIsImportant,
    });

    const currentList = meeting.manualActionItems || [];
    const updated = [...currentList, newItem];
    triggerAutoSave({ manualActionItems: updated });

    setActionTask('');
    setActionAssignee('');
    setActionDueDate('');
    setActionIsImportant(false);
  };

  const handleToggleActionStatus = (itemId: string) => {
    const currentList = meeting.manualActionItems || [];
    const updated = currentList.map((item) => {
      if (item.id === itemId) {
        const nextStatus = item.status === 'completed' ? 'pending' : 'completed';
        return { ...item, status: nextStatus, updatedAt: new Date().toISOString() };
      }
      return item;
    });
    triggerAutoSave({ manualActionItems: updated });
  };

  const handleDeleteActionItem = (itemId: string) => {
    if (!window.confirm('이 과제 항목을 삭제하시겠습니까?')) return;
    const currentList = meeting.manualActionItems || [];
    const updated = currentList.filter((item) => item.id !== itemId);
    triggerAutoSave({ manualActionItems: updated });
  };

  /**
   * [AI로 회의록 정리] 핸들러
   */
  const handleAiSummarizeManualNotes = async () => {
    const hasEntries = (meeting.manualEntries || []).length > 0;
    const hasMemo = Boolean(memoText && memoText.trim());
    const hasActionItems = (meeting.manualActionItems || []).length > 0;
    const hasTranscripts = (meeting.transcripts || []).length > 0;

    if (!hasEntries && !hasMemo && !hasActionItems && !hasTranscripts) {
      alert('AI 요약을 생성할 내용이 없습니다. 발언이나 메모를 먼저 작성해주세요.');
      return;
    }

    setIsAiSummarizing(true);
    setAiSummaryError(null);

    try {
      const summaryResult = await requestComprehensiveMeetingSummary(
        meeting.id,
        {
          title: meeting.title,
          agenda: meeting.agenda,
          department: meeting.department,
          date: meeting.date,
          attendees: meeting.attendees,
        },
        meeting.transcripts || [],
        {
          manualEntries: meeting.manualEntries || [],
          freeformMemo: memoText,
          manualActionItems: meeting.manualActionItems || [],
        }
      );

      triggerAutoSave({
        summary: summaryResult,
        userEditedSummary: summaryResult,
      });

      setShowAiSuccessModal(true);
    } catch (err: any) {
      logger.error('handleAiSummarizeManualNotes failed', { error: String(err) });
      setAiSummaryError(err.message || 'AI 회의록 정리 중 오류가 발생했습니다.');
    } finally {
      setIsAiSummarizing(false);
    }
  };

  // 필터링된 발언 목록 계산
  const filteredEntries = useMemo(() => {
    return (meeting.manualEntries || []).filter((item) => {
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const resolvedBody = extractNormalizedTranscriptText(item, 'manualEntries');
        const matchText = resolvedBody.toLowerCase().includes(term);
        const matchSpeaker = (item.speakerName || '').toLowerCase().includes(term);
        const matchAgenda = (item.agendaTitle || '').toLowerCase().includes(term);
        if (!matchText && !matchSpeaker && !matchAgenda) return false;
      }
      if (speakerFilter !== 'all') {
        if (item.speakerId !== speakerFilter && item.speakerName !== speakerFilter) {
          return false;
        }
      }
      if (agendaFilter !== 'all') {
        if (agendaFilter === '__none__' && item.agendaId) return false;
        if (agendaFilter !== '__none__' && item.agendaId !== agendaFilter && item.agendaTitle !== agendaFilter) {
          return false;
        }
      }
      if (filterOnlyImportant && !item.isImportant) {
        return false;
      }
      if (filterOfficialOnly && !item.isOfficial) {
        return false;
      }
      return true;
    });
  }, [meeting.manualEntries, searchTerm, speakerFilter, agendaFilter, filterOnlyImportant, filterOfficialOnly]);

  // 안건별 그룹화된 발언 계산
  const entriesByAgendaGroup = useMemo(() => {
    const groups: Array<{
      agendaId: string;
      agendaTitle: string;
      isUnassigned: boolean;
      entries: ManualEntry[];
    }> = [];

    // 1. 등록된 각 안건 그룹
    availableAgendas.forEach((ag) => {
      const matched = filteredEntries.filter(
        (e) => e.agendaId === ag.id || (e.agendaTitle && e.agendaTitle.trim() === ag.title.trim())
      );
      groups.push({
        agendaId: ag.id,
        agendaTitle: ag.title,
        isUnassigned: false,
        entries: matched,
      });
    });

    // 2. 안건 미지정 또는 공통 발언 그룹
    const unassignedEntries = filteredEntries.filter(
      (e) => !e.agendaId && (!e.agendaTitle || !availableAgendas.some((ag) => ag.title.trim() === e.agendaTitle?.trim()))
    );

    if (unassignedEntries.length > 0 || availableAgendas.length === 0) {
      groups.unshift({
        agendaId: '__none__',
        agendaTitle: '공통 및 일반 발언 (개회, 폐회, 공지 등)',
        isUnassigned: true,
        entries: unassignedEntries,
      });
    }

    return groups;
  }, [availableAgendas, filteredEntries]);

  // 통합 타임라인 목록
  const mergedTimelineList = useMemo(() => {
    interface MergedItem {
      id: string;
      sourceType: 'ai' | 'manual';
      startSeconds: number;
      timeLabel: string;
      speakerName: string;
      text: string;
      agendaTitle?: string;
      isImportant?: boolean;
      isOfficial?: boolean;
    }

    const list: MergedItem[] = [];

    (meeting.transcripts || []).forEach((t) => {
      list.push({
        id: `ai_${t.id}`,
        sourceType: 'ai',
        startSeconds: t.startSeconds,
        timeLabel: `[${formatDuration(t.startSeconds)} ~ ${formatDuration(t.endSeconds)}]`,
        speakerName: t.speakerName || t.speakerId,
        text: t.text,
        isOfficial: true,
      });
    });

    (meeting.manualEntries || []).forEach((m) => {
      const timeSec = typeof m.timestampSeconds === 'number' ? m.timestampSeconds : 999999;
      list.push({
        id: `man_${m.id}`,
        sourceType: 'manual',
        startSeconds: timeSec,
        timeLabel: typeof m.timestampSeconds === 'number' ? `[${formatDuration(m.timestampSeconds)}]` : '[시간 미지정]',
        speakerName: m.speakerName,
        text: extractNormalizedTranscriptText(m, 'manualEntries'),
        agendaTitle: m.agendaTitle,
        isImportant: m.isImportant,
        isOfficial: m.isOfficial,
      });
    });

    list.sort((a, b) => a.startSeconds - b.startSeconds);
    return list;
  }, [meeting.transcripts, meeting.manualEntries]);

  return (
    <div className="space-y-6">
      {/* 1. 상단 안내 및 실시간 연동 배너 */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="p-1.5 bg-blue-50 text-blue-700 rounded-lg">
                <Keyboard className="w-5 h-5" />
              </span>
              <h2 className="text-lg font-bold text-slate-900">회의내용 직접 입력 (직접 작성)</h2>
              <span className="text-xs bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full font-medium">
                사전 입력 안건 & 화자 연동
              </span>
            </div>
            <p className="text-xs text-slate-500">
              기본 정보에서 사전 등록한 <strong>안건</strong>과 <strong>참석자(화자)</strong>를 선택한 후,
              화자의 발언을 즉시 키보드로 기록할 수 있습니다.
            </p>
          </div>

          <div className="flex items-center gap-3 self-start md:self-auto">
            {/* 실시간 녹음 연동 배지 */}
            {isRecording ? (
              <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 px-3 py-1.5 rounded-lg text-xs font-semibold animate-pulse">
                <span className="w-2 h-2 rounded-full bg-red-600 animate-ping" />
                <span>녹음 진행 중 ({formatDuration(currentRecordDurationSeconds)})</span>
                {onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('recording')}
                    className="ml-1 underline hover:text-red-900 text-[11px]"
                  >
                    녹음 화면
                  </button>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-1.5 bg-slate-100 text-slate-600 px-3 py-1.5 rounded-lg text-xs font-medium">
                <Mic className="w-3.5 h-3.5 text-slate-400" />
                <span>녹음 미진행 (단독 작성 모드)</span>
              </div>
            )}

            {/* 자동 저장 상태 인디케이터 */}
            <div className="flex items-center gap-1.5 text-xs">
              {saveStatus === 'saving' && (
                <span className="flex items-center gap-1 text-blue-600 font-medium">
                  <RotateCcw className="w-3.5 h-3.5 animate-spin" /> 저장 중...
                </span>
              )}
              {saveStatus === 'saved' && (
                <span className="flex items-center gap-1 text-emerald-600 font-medium">
                  <Check className="w-3.5 h-3.5" /> 저장됨 ({lastSavedTime})
                </span>
              )}
              {saveStatus === 'error' && (
                <span className="flex items-center gap-1 text-rose-600 font-medium">
                  <AlertCircle className="w-3.5 h-3.5" /> 저장 오류
                </span>
              )}
            </div>
          </div>
        </div>

        {/* 서브 모드 전환 탭 */}
        <div className="flex flex-wrap items-center justify-between border-t border-slate-100 pt-4 mt-4 gap-2">
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveSubMode('speaker_entries')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 ${
                activeSubMode === 'speaker_entries'
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>화자별 발언 입력</span>
              <span className="ml-1 px-1.5 py-0.2 bg-blue-100 text-blue-800 rounded-full text-[10px]">
                {meeting.manualEntries?.length || 0}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubMode('freeform_memo')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 ${
                activeSubMode === 'freeform_memo'
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>자유 메모</span>
              {memoText.trim() && (
                <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveSubMode('action_items')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 ${
                activeSubMode === 'action_items'
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>Action Item 등록</span>
              <span className="ml-1 px-1.5 py-0.2 bg-slate-200 text-slate-800 rounded-full text-[10px]">
                {meeting.manualActionItems?.length || 0}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSubMode('merged_timeline')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1.5 ${
                activeSubMode === 'merged_timeline'
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>통합 타임라인 보기</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {/* 본문 표로 연동 버튼 */}
            <button
              type="button"
              onClick={handleSyncToMeetingRows}
              disabled={isReadOnly || (meeting.manualEntries || []).length === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors disabled:opacity-40"
              title="직접 작성한 발언들을 회의록 본문 표(MeetingRows)로 연동합니다."
            >
              <FileText className="w-3.5 h-3.5 text-blue-300" />
              <span>본문 표(MeetingRows)로 연동</span>
            </button>

            {/* AI로 회의록 정리(요약 생성) 버튼 */}
            <button
              type="button"
              onClick={handleAiSummarizeManualNotes}
              disabled={isAiSummarizing || isReadOnly}
              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-lg text-xs font-semibold shadow-sm transition-all disabled:opacity-50"
            >
              <Sparkles className={`w-3.5 h-3.5 ${isAiSummarizing ? 'animate-spin' : ''}`} />
              <span>{isAiSummarizing ? 'AI 회의록 정리 중...' : 'AI로 회의록 정리'}</span>
            </button>
          </div>
        </div>

        {aiSummaryError && (
          <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{aiSummaryError}</span>
          </div>
        )}
      </div>

      {/* 2-A. 화자별 발언 입력 모드 (안건 선택 ➔ 안건별 화자 선택 ➔ 화자의 발언 입력 구조) */}
      {activeSubMode === 'speaker_entries' && (
        <div className="space-y-6">
          {/* 발언 입력 폼 카드 */}
          <div className="bg-white rounded-xl border border-blue-200/80 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center space-x-2">
                <span className="p-1 bg-blue-100 text-blue-700 rounded-md">
                  <Edit2 className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {editingEntryId ? '발언 내용 수정' : '안건별 화자 발언 입력'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    사전 등록된 안건과 화자를 선택한 후 발언 내용을 신속하게 입력할 수 있습니다.
                  </p>
                </div>
              </div>

              {editingEntryId && (
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="text-xs text-slate-500 hover:text-slate-800 flex items-center gap-1 px-2.5 py-1 bg-slate-100 rounded-lg"
                >
                  <X className="w-3.5 h-3.5" /> 수정 취소
                </button>
              )}
            </div>

            <form onSubmit={handleSaveSpeechEntry} className="space-y-4">
              {/* [1단계] 안건(Agenda) 선택 섹션 */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center">
                      1
                    </span>
                    <span>안건 (Agenda) 선택</span>
                    <span className="text-[11px] text-slate-500 font-normal">
                      (현재 발언이 속한 안건을 선택하세요)
                    </span>
                  </label>

                  {/* 기본 정보 탭 바로가기 안내 */}
                  {availableAgendas.length === 0 && onNavigateTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('basic')}
                      className="text-[11px] text-blue-600 hover:underline flex items-center gap-0.5"
                    >
                      <span>기본 정보 탭에서 안건 사전 등록하기</span>
                      <ChevronRight className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {/* 안건 빠른 선택 칩 버튼들 */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAgendaId('__none__');
                      setSelectedAgendaTitle('');
                    }}
                    className={`text-xs px-3 py-1.5 rounded-lg border font-semibold transition-all flex items-center gap-1 ${
                      selectedAgendaId === '__none__'
                        ? 'bg-slate-800 text-white border-slate-800 shadow-xs'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <span>공통 / 안건 미지정 (개회·폐회)</span>
                  </button>

                  {availableAgendas.map((ag, idx) => {
                    const isSelected = selectedAgendaId === ag.id;
                    const count = (meeting.manualEntries || []).filter(
                      (e) => e.agendaId === ag.id || e.agendaTitle === ag.title
                    ).length;

                    return (
                      <button
                        key={ag.id}
                        type="button"
                        onClick={() => {
                          setSelectedAgendaId(ag.id);
                          setSelectedAgendaTitle(ag.title);
                        }}
                        className={`text-xs px-3 py-1.5 rounded-lg border font-semibold transition-all flex items-center gap-1.5 ${
                          isSelected
                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-blue-300 hover:bg-blue-50/50'
                        }`}
                      >
                        <span className={`w-4 h-4 rounded-full text-[10px] flex items-center justify-center font-bold ${
                          isSelected ? 'bg-white text-blue-700' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {idx + 1}
                        </span>
                        <span className="truncate max-w-[200px]">{ag.title}</span>
                        {count > 0 && (
                          <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                            isSelected ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-600'
                          }`}>
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setSelectedAgendaId('__custom__')}
                    className={`text-xs px-2.5 py-1.5 rounded-lg border font-medium transition-all ${
                      selectedAgendaId === '__custom__'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white border-dashed border-slate-300 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    + 안건 직접 입력...
                  </button>
                </div>

                {selectedAgendaId === '__custom__' && (
                  <div className="pt-1">
                    <input
                      type="text"
                      value={customAgendaInput}
                      onChange={(e) => setCustomAgendaInput(e.target.value)}
                      placeholder="안건 제목을 직접 입력하세요 (예: 기타 임시안건 심의)"
                      className="w-full text-xs p-2 bg-white border border-blue-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                )}
              </div>

              {/* [2단계] 안건별 화자(참석자) 선택 섹션 */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center">
                      2
                    </span>
                    <span>발언자 (화자) 선택</span>
                    <span className="text-[11px] text-slate-500 font-normal">
                      (클릭 한 번으로 발언 화자를 지정할 수 있습니다)
                    </span>
                  </label>

                  {attendees.length === 0 && onNavigateTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('basic')}
                      className="text-[11px] text-blue-600 hover:underline flex items-center gap-0.5"
                    >
                      <span>기본 정보 탭에서 참석자 사전 등록하기</span>
                      <ChevronRight className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {/* 참석자 빠른 선택 칩 버튼들 */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {attendees.map((att) => {
                    const isSelected = selectedSpeakerId === att.id;
                    return (
                      <button
                        key={att.id}
                        type="button"
                        onClick={() => setSelectedSpeakerId(att.id)}
                        className={`text-xs px-3 py-1.5 rounded-lg border font-semibold transition-all flex items-center gap-1.5 ${
                          isSelected
                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-blue-300 hover:bg-blue-50/50'
                        }`}
                      >
                        <User className="w-3.5 h-3.5" />
                        <span>{att.name}</span>
                        {att.role && (
                          <span className={`text-[10px] px-1.5 py-0.2 rounded ${
                            isSelected ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-600'
                          }`}>
                            {att.role}
                          </span>
                        )}
                        {isSelected && <Check className="w-3 h-3 text-emerald-300 ml-0.5" />}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setSelectedSpeakerId('unassigned')}
                    className={`text-xs px-2.5 py-1.5 rounded-lg border font-medium transition-all ${
                      selectedSpeakerId === 'unassigned'
                        ? 'bg-slate-700 text-white border-slate-700'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    참석자 미지정
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedSpeakerId('other')}
                    className={`text-xs px-2.5 py-1.5 rounded-lg border font-medium transition-all ${
                      selectedSpeakerId === 'other'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white border-dashed border-slate-300 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    + 직접 입력(기타)
                  </button>
                </div>

                {selectedSpeakerId === 'other' && (
                  <div className="pt-1">
                    <input
                      type="text"
                      placeholder="발언자 성명 및 직함 직접 입력 (예: 외부전문가 홍박사)"
                      value={customSpeakerName}
                      onChange={(e) => setCustomSpeakerName(e.target.value)}
                      className="w-full sm:w-80 text-xs p-2 bg-white border border-blue-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                )}
              </div>

              {/* [3단계] 발언 구분 & 발언 내용 입력 섹션 */}
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center">
                      3
                    </span>
                    <span>화자의 발언 내용 및 구분 입력</span>
                  </label>

                  {/* 타임스탬프 입력 바 */}
                  <div className="flex items-center gap-1.5 self-start sm:self-auto">
                    <div className="relative">
                      <input
                        type="text"
                        placeholder="시간 (예: 05:20)"
                        value={timestampInput}
                        onChange={(e) => setTimestampInput(e.target.value)}
                        disabled={isReadOnly}
                        className="w-28 bg-slate-50 border border-slate-200 rounded-lg pl-7 pr-2 py-1 text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                      <Clock className="w-3 h-3 text-slate-400 absolute left-2 top-2" />
                    </div>

                    <button
                      type="button"
                      onClick={handleInsertCurrentTime}
                      disabled={isReadOnly}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors"
                      title="현재 시각 또는 녹음 경과시간 자동 입력"
                    >
                      <span>⏱ 현재시간</span>
                    </button>
                  </div>
                </div>

                {/* 구분(Category) 빠른 선택 칩 버튼들 */}
                <div className="flex flex-wrap items-center gap-1.5 p-2 bg-slate-50 border border-slate-200 rounded-lg">
                  <span className="text-[11px] font-semibold text-slate-500 mr-1 flex items-center gap-1">
                    <Tag className="w-3 h-3 text-blue-600" />
                    구분:
                  </span>
                  {DEFAULT_MEETING_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`text-xs px-2.5 py-1 rounded-md border transition-all ${
                        selectedCategory === cat
                          ? `${getCategoryBadgeClass(cat)} font-bold shadow-xs scale-102`
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('__custom__')}
                    className={`text-xs px-2 py-1 rounded-md border font-medium ${
                      selectedCategory === '__custom__'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white border-dashed border-slate-300 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    + 직접 입력
                  </button>

                  {selectedCategory === '__custom__' && (
                    <input
                      type="text"
                      placeholder="구분 직접 입력"
                      value={customCategoryInput}
                      onChange={(e) => setCustomCategoryInput(e.target.value)}
                      className="text-xs p-1 bg-white border border-blue-300 rounded w-28"
                    />
                  )}
                </div>

                {/* 빠른 템플릿 문구 삽입 및 서식 툴바 */}
                <div className="flex flex-wrap items-center justify-between bg-slate-50 border border-slate-200/80 px-3 py-1.5 rounded-lg gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-slate-400 text-[11px] mr-1">빠른 태그:</span>
                    {['[결정사항]', '[조치사항]', '[담당자]', '[기한]', '[추후 검토]', '[합의]', '[이견]'].map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => handleInsertTemplate(tag)}
                        disabled={isReadOnly}
                        className="px-2 py-0.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded text-[11px] font-medium transition-colors"
                      >
                        {tag}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1 text-slate-600">
                    <button
                      type="button"
                      onClick={() => handleInsertFormatting('bold')}
                      title="굵게 (**텍스트**)"
                      className="p-1 hover:bg-slate-200 rounded"
                    >
                      <Bold className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleInsertFormatting('bullet')}
                      title="글머리표 (- )"
                      className="p-1 hover:bg-slate-200 rounded"
                    >
                      <List className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleInsertFormatting('number')}
                      title="번호목록 (1. )"
                      className="p-1 hover:bg-slate-200 rounded"
                    >
                      <ListOrdered className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* 발언 본문 텍스트에어리어 */}
                <div>
                  <textarea
                    ref={speechInputRef}
                    rows={4}
                    placeholder={`[${resolveSpeakerName()}] 님의 발언 내용을 입력하세요... (Ctrl + Enter로 빠른 등록)`}
                    value={speechText}
                    onChange={(e) => setSpeechText(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                        e.preventDefault();
                        handleSaveSpeechEntry();
                      }
                    }}
                    disabled={isReadOnly}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 leading-relaxed font-sans"
                  />
                </div>

                {/* 옵션 체크박스 및 저장 버튼 */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-4 text-xs">
                    <label className="flex items-center gap-1.5 cursor-pointer text-slate-700 select-none">
                      <input
                        type="checkbox"
                        checked={isOfficialSpeech}
                        onChange={(e) => setIsOfficialSpeech(e.target.checked)}
                        disabled={isReadOnly}
                        className="rounded text-blue-600 focus:ring-blue-500"
                      />
                      <span className="font-semibold">공식 회의록 포함</span>
                      <span className="text-slate-400 text-[11px]">(해제 시 개인 메모로 인쇄 제외)</span>
                    </label>

                    <label className="flex items-center gap-1.5 cursor-pointer text-slate-700 select-none">
                      <input
                        type="checkbox"
                        checked={isImportantSpeech}
                        onChange={(e) => setIsImportantSpeech(e.target.checked)}
                        disabled={isReadOnly}
                        className="rounded text-amber-500 focus:ring-amber-400"
                      />
                      <span className="font-semibold text-amber-700 flex items-center gap-1">
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                        <span>중요 발언</span>
                      </span>
                    </label>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={isReadOnly || !speechText.trim()}
                      className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all disabled:opacity-50"
                    >
                      {editingEntryId ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>수정 완료</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" />
                          <span>발언 등록 (Ctrl+Enter)</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </div>

          {/* 발언 목록 카드 (안건별 모아보기 & 시간순 전체보기 지원) */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
            {/* 상단 뷰 컨트롤 및 필터/검색 바 */}
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  직접 작성 발언 목록 ({filteredEntries.length}건)
                </h3>

                {/* 안건별 모아보기 vs 시간순 보기 토글 */}
                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs">
                  <button
                    type="button"
                    onClick={() => setEntriesGrouping('by_agenda')}
                    className={`px-2.5 py-1 rounded font-semibold transition-colors flex items-center gap-1 ${
                      entriesGrouping === 'by_agenda'
                        ? 'bg-white text-blue-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>안건별 모아보기</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntriesGrouping('chronological')}
                    className={`px-2.5 py-1 rounded font-semibold transition-colors flex items-center gap-1 ${
                      entriesGrouping === 'chronological'
                        ? 'bg-white text-blue-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>시간순 전체보기</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleSortByTimestamp}
                  disabled={isReadOnly || (meeting.manualEntries || []).length === 0}
                  className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-xs font-medium flex items-center gap-1"
                  title="타임스탬프 오름차순으로 일괄 정렬"
                >
                  <Clock className="w-3 h-3" />
                  <span>시간순 정렬</span>
                </button>
              </div>

              {/* 검색 및 필터 */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <input
                    type="text"
                    placeholder="발언/화자/안건 검색..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-lg pl-7 pr-2.5 py-1 text-xs text-slate-700 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 w-44"
                  />
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-2" />
                </div>

                {/* 화자 필터 */}
                <select
                  value={speakerFilter}
                  onChange={(e) => setSpeakerFilter(e.target.value)}
                  className="text-xs p-1 bg-white border border-slate-200 rounded-lg text-slate-700"
                >
                  <option value="all">전체 화자</option>
                  {attendees.map((att) => (
                    <option key={att.id} value={att.id}>
                      {att.name}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setFilterOnlyImportant((prev) => !prev)}
                  className={`px-2 py-1 rounded text-xs font-semibold flex items-center gap-1 border transition-colors ${
                    filterOnlyImportant
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Star className={`w-3 h-3 ${filterOnlyImportant ? 'fill-amber-400' : ''}`} />
                  <span>중요만</span>
                </button>

                <button
                  type="button"
                  onClick={() => setFilterOfficialOnly((prev) => !prev)}
                  className={`px-2 py-1 rounded text-xs font-semibold flex items-center gap-1 border transition-colors ${
                    filterOfficialOnly
                      ? 'bg-blue-50 border-blue-200 text-blue-800'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span>공식만</span>
                </button>
              </div>
            </div>

            {/* 발언 목록 본문 */}
            {filteredEntries.length === 0 ? (
              <div className="text-center py-12 text-slate-400 text-xs">
                <Keyboard className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                <p>기록된 직접 작성 발언이 없습니다.</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  상단 입력창에서 안건과 화자를 선택한 후 발언 내용을 입력해보세요.
                </p>
              </div>
            ) : entriesGrouping === 'by_agenda' ? (
              /* A. 안건별 그룹 모아보기 */
              <div className="space-y-5">
                {entriesByAgendaGroup.map((group, groupIdx) => (
                  <div
                    key={group.agendaId || groupIdx}
                    className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/30 shadow-xs"
                  >
                    {/* 안건 헤더 */}
                    <div className="px-4 py-3 bg-slate-100/90 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ListTodo className="w-4 h-4 text-blue-600 shrink-0" />
                        <h4 className="text-xs font-bold text-slate-900">
                          {group.agendaTitle}
                        </h4>
                        <span className="text-[11px] px-2 py-0.2 rounded-full bg-blue-100 text-blue-800 font-bold">
                          {group.entries.length}건
                        </span>
                      </div>

                      {/* 이 안건에 바로 발언 추가 버튼 */}
                      {!isReadOnly && !group.isUnassigned && (
                        <button
                          type="button"
                          onClick={() => {
                            const found = availableAgendas.find((ag) => ag.id === group.agendaId);
                            if (found) handleSelectAgendaForInput(found);
                          }}
                          className="text-[11px] px-2.5 py-1 bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-300 rounded-lg text-blue-700 font-semibold flex items-center gap-1 transition-colors self-start sm:self-auto"
                        >
                          <Plus className="w-3 h-3" />
                          <span>이 안건에 발언 추가</span>
                        </button>
                      )}
                    </div>

                    {/* 안건 내 발언 리스트 */}
                    <div className="p-3 space-y-2.5">
                      {group.entries.length === 0 ? (
                        <p className="text-xs text-slate-400 italic p-3 text-center">
                          이 안건에 등록된 발언이 아직 없습니다.
                        </p>
                      ) : (
                        group.entries.map((entry, idx) => (
                          <div
                            key={entry.id}
                            className={`border rounded-lg p-3.5 transition-all bg-white ${
                              editingEntryId === entry.id
                                ? 'border-blue-400 bg-blue-50/40 ring-2 ring-blue-100'
                                : entry.isImportant
                                ? 'border-amber-200 bg-amber-50/20 hover:border-amber-300'
                                : !entry.isOfficial
                                ? 'border-dashed border-slate-300 bg-slate-50/40'
                                : 'border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            {/* 헤더: 화자 + 구분 + 타임스탬프 + 관리 버튼 */}
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-mono font-bold text-slate-400">
                                  #{idx + 1}
                                </span>

                                {/* 화자 배지 */}
                                <span className="px-2.5 py-0.5 bg-blue-50 border border-blue-100 text-blue-800 rounded-full text-xs font-bold flex items-center gap-1">
                                  <User className="w-3 h-3" />
                                  <span>{entry.speakerName}</span>
                                </span>

                                {/* 구분 배지 */}
                                {entry.category && (
                                  <span className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${getCategoryBadgeClass(entry.category)}`}>
                                    {entry.category}
                                  </span>
                                )}

                                {/* 타임스탬프 */}
                                {typeof entry.timestampSeconds === 'number' && (
                                  <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded text-[11px] font-mono flex items-center gap-1">
                                    <Clock className="w-3 h-3 text-slate-400" />
                                    <span>{formatDuration(entry.timestampSeconds)}</span>
                                  </span>
                                )}

                                {/* 중요 배지 */}
                                {entry.isImportant && (
                                  <span className="px-2 py-0.5 bg-amber-100 text-amber-800 rounded-full text-[10px] font-bold flex items-center gap-0.5">
                                    <Star className="w-3 h-3 fill-amber-500 text-amber-600" />
                                    <span>중요</span>
                                  </span>
                                )}

                                {!entry.isOfficial && (
                                  <span className="px-2 py-0.5 bg-slate-200 text-slate-600 rounded text-[10px] font-medium">
                                    개인 메모 (인쇄 제외)
                                  </span>
                                )}
                              </div>

                              {/* 관리 액션 버튼들 */}
                              {!isReadOnly && (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleImportant(entry.id)}
                                    title="중요 표시 토글"
                                    className="p-1 text-slate-400 hover:text-amber-500 rounded"
                                  >
                                    <Star className={`w-3.5 h-3.5 ${entry.isImportant ? 'fill-amber-400 text-amber-500' : ''}`} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleOfficial(entry.id)}
                                    title={entry.isOfficial ? '개인 메모로 전환' : '공식 회의록으로 전환'}
                                    className="px-1.5 py-0.5 text-[10px] bg-slate-100 hover:bg-slate-200 text-slate-700 rounded font-medium"
                                  >
                                    {entry.isOfficial ? '공식' : '개인'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditEntry(entry)}
                                    title="발언 수정"
                                    className="p-1 text-slate-500 hover:text-blue-600 rounded"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteEntry(entry.id)}
                                    title="발언 삭제"
                                    className="p-1 text-slate-400 hover:text-red-600 rounded"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* 발언 본문 */}
                            <div className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap pl-6 font-sans">
                              {extractNormalizedTranscriptText(entry, 'manualEntries') || (
                                <span className="text-slate-400 italic">(내용 없음)</span>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              /* B. 시간순 전체보기 */
              <div className="space-y-3">
                {filteredEntries.map((entry, index) => (
                  <div
                    key={entry.id}
                    className={`border rounded-lg p-4 transition-all ${
                      editingEntryId === entry.id
                        ? 'border-blue-400 bg-blue-50/40 ring-2 ring-blue-100'
                        : entry.isImportant
                        ? 'border-amber-200 bg-amber-50/20 hover:border-amber-300'
                        : !entry.isOfficial
                        ? 'border-dashed border-slate-300 bg-slate-50/40'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    {/* 카드 헤더 */}
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-mono font-bold text-slate-400">
                          #{index + 1}
                        </span>

                        {/* 안건 태그 */}
                        {entry.agendaTitle && (
                          <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded text-[11px] font-semibold flex items-center gap-1 border border-slate-200">
                            <ListTodo className="w-3 h-3 text-blue-600" />
                            <span>{entry.agendaTitle}</span>
                          </span>
                        )}

                        {/* 화자 배지 */}
                        <span className="px-2.5 py-0.5 bg-blue-50 border border-blue-100 text-blue-800 rounded-full text-xs font-bold flex items-center gap-1">
                          <User className="w-3 h-3" />
                          <span>{entry.speakerName}</span>
                        </span>

                        {/* 구분 배지 */}
                        {entry.category && (
                          <span className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${getCategoryBadgeClass(entry.category)}`}>
                            {entry.category}
                          </span>
                        )}

                        {/* 타임스탬프 */}
                        {typeof entry.timestampSeconds === 'number' && (
                          <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded text-[11px] font-mono flex items-center gap-1">
                            <Clock className="w-3 h-3 text-slate-400" />
                            <span>{formatDuration(entry.timestampSeconds)}</span>
                          </span>
                        )}

                        {entry.isImportant && (
                          <span className="px-2 py-0.5 bg-amber-100 text-amber-800 rounded-full text-[10px] font-bold flex items-center gap-0.5">
                            <Star className="w-3 h-3 fill-amber-500 text-amber-600" />
                            <span>중요</span>
                          </span>
                        )}

                        {!entry.isOfficial && (
                          <span className="px-2 py-0.5 bg-slate-200 text-slate-600 rounded text-[10px] font-medium">
                            개인 메모 (인쇄 제외)
                          </span>
                        )}
                      </div>

                      {/* 액션 버튼 그룹 */}
                      {!isReadOnly && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleMoveUp(index)}
                            disabled={index === 0}
                            title="위로 이동"
                            className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 rounded"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveDown(index)}
                            disabled={index === filteredEntries.length - 1}
                            title="아래로 이동"
                            className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 rounded"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleImportant(entry.id)}
                            title="중요 표시 토글"
                            className="p-1 text-slate-400 hover:text-amber-500 rounded"
                          >
                            <Star className={`w-3.5 h-3.5 ${entry.isImportant ? 'fill-amber-400 text-amber-500' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleOfficial(entry.id)}
                            title={entry.isOfficial ? '개인 메모로 전환' : '공식 회의록으로 전환'}
                            className="px-1.5 py-0.5 text-[10px] bg-slate-100 hover:bg-slate-200 text-slate-700 rounded font-medium"
                          >
                            {entry.isOfficial ? '공식' : '개인'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStartEditEntry(entry)}
                            title="발언 수정"
                            className="p-1 text-slate-500 hover:text-blue-600 rounded"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteEntry(entry.id)}
                            title="발언 삭제"
                            className="p-1 text-slate-400 hover:text-red-600 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* 발언 본문 */}
                    <div className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap pl-6 font-sans">
                      {extractNormalizedTranscriptText(entry, 'manualEntries') || (
                        <span className="text-slate-400 italic">(내용 없음)</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2-B. 자유 메모 모드 */}
      {activeSubMode === 'freeform_memo' && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-blue-600" />
                <span>자유 형식 회의 메모</span>
              </h3>
              <p className="text-xs text-slate-500">
                격식 없이 자유롭게 회의 내용을 기록하세요. 입력한 내용은 1.2초 후 자동으로 저장됩니다.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleApplyMemoTemplate}
                disabled={isReadOnly}
                className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium transition-colors"
              >
                + 회의록 양식 템플릿 삽입
              </button>
            </div>
          </div>

          <div>
            <textarea
              rows={16}
              value={memoText}
              onChange={handleMemoChange}
              disabled={isReadOnly}
              placeholder="회의 안건, 주요 논의사항, 결정된 사항, 담당자별 실행 과제를 자유롭게 적어보세요...&#10;&#10;상단의 [AI로 회의록 정리] 버튼을 누르면 이 메모를 기반으로 공인 회의록 요약과 실행 과제가 자동 생성됩니다."
              className="w-full bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs font-mono text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 leading-relaxed"
            />
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>글자 수: {memoText.length.toLocaleString()}자</span>
            <div className="flex items-center gap-2">
              <span className="text-slate-400">Ctrl + S 또는 자동 저장</span>
              <button
                type="button"
                onClick={onSave}
                disabled={isReadOnly}
                className="px-3 py-1 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded font-semibold transition-colors"
              >
                즉시 저장
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2-C. 직접 Action Item 관리 모드 */}
      {activeSubMode === 'action_items' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-1.5">
              <CheckSquare className="w-4 h-4 text-blue-600" />
              <span>직접 Action Item (후속 조치 과제) 등록</span>
            </h3>

            <form onSubmit={handleAddActionItem} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-5">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  할 일 (과제 내용) <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="예: 프레스 구역 방호울 센서 개선안 제출"
                  value={actionTask}
                  onChange={(e) => setActionTask(e.target.value)}
                  disabled={isReadOnly}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  담당자
                </label>
                <input
                  type="text"
                  placeholder="예: 안전관리팀 홍길동"
                  value={actionAssignee}
                  onChange={(e) => setActionAssignee(e.target.value)}
                  disabled={isReadOnly}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  완료 기한
                </label>
                <input
                  type="date"
                  value={actionDueDate}
                  onChange={(e) => setActionDueDate(e.target.value)}
                  disabled={isReadOnly}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="sm:col-span-2 flex items-center justify-end gap-2">
                <button
                  type="submit"
                  disabled={isReadOnly || !actionTask.trim()}
                  className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1 shadow-sm transition-all disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>과제 추가</span>
                </button>
              </div>
            </form>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900 mb-3">
              등록된 Action Items ({(meeting.manualActionItems || []).length}건)
            </h3>

            {(meeting.manualActionItems || []).length === 0 ? (
              <div className="text-center py-10 text-slate-400 text-xs">
                <CheckSquare className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                <p>직접 등록된 Action Item이 없습니다.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {(meeting.manualActionItems || []).map((item) => (
                  <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => handleToggleActionStatus(item.id)}
                        disabled={isReadOnly}
                        className="text-slate-400 hover:text-blue-600 transition-colors"
                      >
                        {item.status === 'completed' ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400" />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-xs font-medium text-slate-800 truncate ${
                            item.status === 'completed' ? 'line-through text-slate-400' : ''
                          }`}
                        >
                          {item.task}
                        </p>
                        <div className="flex items-center gap-3 text-[11px] text-slate-400 mt-0.5">
                          <span>담당: <strong className="text-slate-600">{item.assignee}</strong></span>
                          <span>기한: <strong className="text-slate-600">{item.dueDate}</strong></span>
                          <span
                            className={`px-1.5 py-0.2 rounded text-[10px] font-semibold ${
                              item.status === 'completed'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {item.status === 'completed' ? '완료' : '진행 대기'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={() => handleDeleteActionItem(item.id)}
                        className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2-D. 통합 타임라인 보기 모드 */}
      {activeSubMode === 'merged_timeline' && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-blue-600" />
              <span>통합 회의 타임라인 (AI 전사 + 직접 작성 발언 병합)</span>
            </h3>
            <p className="text-xs text-slate-500">
              녹음 AI 전사 결과와 사람이 직접 키보드로 입력한 발언을 시간순으로 정렬하여 종합적으로 확인할 수 있습니다.
            </p>
          </div>

          {mergedTimelineList.length === 0 ? (
            <div className="text-center py-12 text-slate-400 text-xs">
              <Layers className="w-8 h-8 mx-auto mb-2 text-slate-300" />
              <p>타임라인에 표시할 대화록이나 발언이 없습니다.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {mergedTimelineList.map((item) => (
                <div
                  key={item.id}
                  className={`border rounded-lg p-3 text-xs leading-relaxed ${
                    item.sourceType === 'manual'
                      ? 'border-indigo-200 bg-indigo-50/20'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] text-slate-500 font-semibold">
                        {item.timeLabel}
                      </span>
                      {item.agendaTitle && (
                        <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">
                          {item.agendaTitle}
                        </span>
                      )}
                      <span className="font-bold text-slate-900">
                        {item.speakerName}
                      </span>
                      <span
                        className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                          item.sourceType === 'manual'
                            ? 'bg-indigo-100 text-indigo-800'
                            : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {item.sourceType === 'manual' ? '직접 작성' : 'AI 전사'}
                      </span>
                      {item.isImportant && (
                        <span className="text-amber-500 flex items-center text-[11px] font-bold">
                          <Star className="w-3 h-3 fill-amber-400" /> 중요
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="text-slate-800 whitespace-pre-wrap font-sans">{item.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* AI 회의록 정리 완료 모달 */}
      {showAiSuccessModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl text-center space-y-4">
            <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
              <Check className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                AI 회의록 정리 완료
              </h3>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                직접 작성한 회의 내용과 메모를 기반으로 종합 회의록 요약 및 후속 조치 과제(Action Items)가 성공적으로 생성되었습니다.
              </p>
            </div>

            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowAiSuccessModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium"
              >
                닫기
              </button>
              {onNavigateTab && (
                <button
                  type="button"
                  onClick={() => {
                    setShowAiSuccessModal(false);
                    onNavigateTab('summary');
                  }}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1"
                >
                  <span>요약 탭으로 이동</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
