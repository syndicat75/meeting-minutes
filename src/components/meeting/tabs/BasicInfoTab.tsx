/**
 * @file src/components/meeting/tabs/BasicInfoTab.tsx
 * @description 회의 기본 정보 탭 (제목, 일자, 시작/종료 시각, 장소, 사업장/부서, 작성자,
 * 회의 안건 사전 입력 및 참석자(화자) 사전 등록, 공유 권한).
 */

import React, { useState, useMemo } from 'react';
import {
  Calendar,
  Clock,
  MapPin,
  Building,
  User,
  FileText,
  Share2,
  Save,
  Check,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  ListTodo,
  Users,
  UserPlus,
  Sparkles,
  AlignLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { Meeting, Attendee, CommitteeRole } from '../../../types/meeting';
import { MeetingAgenda } from '../../../types/meetingUniversal';
import { logger } from '../../../utils/logger';

interface BasicInfoTabProps {
  meeting: Meeting;
  isReadOnly: boolean;
  currentUserId: string;
  onUpdateMeeting: (partial: Partial<Meeting>) => void;
  onSave: () => void;
}

const COMMITTEE_ROLES: { value: CommitteeRole; label: string; badgeColor: string }[] = [
  { value: '위원장', label: '위원장', badgeColor: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  { value: '사용자위원', label: '사용자위원', badgeColor: 'bg-blue-100 text-blue-800 border-blue-200' },
  { value: '근로자위원', label: '근로자위원', badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  { value: '간사', label: '간사', badgeColor: 'bg-purple-100 text-purple-800 border-purple-200' },
  { value: '외부전문가', label: '외부전문가', badgeColor: 'bg-amber-100 text-amber-800 border-amber-200' },
  { value: '배석자', label: '배석자', badgeColor: 'bg-slate-100 text-slate-700 border-slate-200' },
  { value: '기타', label: '기타', badgeColor: 'bg-slate-100 text-slate-700 border-slate-200' },
];

const COMMON_AGENDA_PRESETS = [
  '전차 회의록 승인 및 경과보고',
  '2026년 상반기 안전보건 현안 심의',
  '유해·위험요인 정기 점검 결과 및 개선대책',
  '근골격계 부담작업 전수조사 및 예방계획',
  '작업장 환경개선 및 안전보건 예산안',
  '기타 건의 및 토의 사항',
];

/**
 * 회의 기본 정보 편집 탭 컴포넌트
 */
export const BasicInfoTab: React.FC<BasicInfoTabProps> = ({
  meeting,
  isReadOnly,
  currentUserId,
  onUpdateMeeting,
  onSave,
}) => {
  logger.debug('BasicInfoTab rendered', { meetingId: meeting.id });

  const [shareEmail, setShareEmail] = useState('');
  const [shareRole, setShareRole] = useState<'editor' | 'viewer'>('editor');
  const [savedBadge, setSavedBadge] = useState(false);

  // 안건 사전 등록 상태
  const [newAgendaTitle, setNewAgendaTitle] = useState('');
  const [newAgendaDesc, setNewAgendaDesc] = useState('');
  const [agendaMode, setAgendaMode] = useState<'list' | 'text'>('list');
  const [rawTextAgenda, setRawTextAgenda] = useState(meeting.agenda || '');

  // 참석자(화자) 사전 등록 상태
  const [attName, setAttName] = useState('');
  const [attRole, setAttRole] = useState<CommitteeRole>('근로자위원');
  const [attPosition, setAttPosition] = useState('');
  const [attDepartment, setAttDepartment] = useState(meeting.department || '');
  const [isBulkAddOpen, setIsBulkAddOpen] = useState(false);
  const [bulkAttendeesText, setBulkAttendeesText] = useState('');

  const isOwner = meeting.ownerId === currentUserId || currentUserId === 'local_user';

  // 현재 안건 목록 (meetingAgendas 우선, 없으면 meeting.agenda 텍스트 파싱)
  const agendas: MeetingAgenda[] = useMemo(() => {
    if (meeting.meetingAgendas && meeting.meetingAgendas.length > 0) {
      return meeting.meetingAgendas;
    }
    if (meeting.agenda && meeting.agenda.trim()) {
      return meeting.agenda
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((line, idx) => ({
          id: `agenda_init_${idx + 1}`,
          title: line.replace(/^[\d\.\-\)\*]+\s*/, '') || line,
          order: idx,
        }));
    }
    return [];
  }, [meeting.meetingAgendas, meeting.agenda]);

  const attendees: Attendee[] = meeting.attendees || [];

  const handleManualSave = () => {
    logger.info('Manual save triggered from BasicInfoTab');
    onSave();
    setSavedBadge(true);
    setTimeout(() => setSavedBadge(false), 2000);
  };

  /**
   * 안건 동기화 헬퍼 (배열 + 텍스트 동시 갱신)
   */
  const syncAgendas = (nextAgendas: MeetingAgenda[]) => {
    const formatted = nextAgendas
      .map((ag, idx) => `${idx + 1}. ${ag.title}${ag.description ? ` (${ag.description})` : ''}`)
      .join('\n');

    onUpdateMeeting({
      meetingAgendas: nextAgendas,
      agenda: formatted,
    });
    setRawTextAgenda(formatted);
  };

  /**
   * 신규 안건 추가
   */
  const handleAddAgenda = (titleToAdd?: string) => {
    const title = (titleToAdd || newAgendaTitle).trim();
    if (!title) return;

    const newAgenda: MeetingAgenda = {
      id: `agenda_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      title,
      description: newAgendaDesc.trim() || undefined,
      order: agendas.length,
    };

    const next = [...agendas, newAgenda];
    syncAgendas(next);
    setNewAgendaTitle('');
    setNewAgendaDesc('');
  };

  /**
   * 안건 삭제
   */
  const handleDeleteAgenda = (id: string) => {
    if (isReadOnly) return;
    const next = agendas.filter((ag) => ag.id !== id).map((ag, idx) => ({ ...ag, order: idx }));
    syncAgendas(next);
  };

  /**
   * 안건 순서 변경
   */
  const handleMoveAgenda = (index: number, direction: 'up' | 'down') => {
    if (isReadOnly) return;
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= agendas.length) return;

    const copy = [...agendas];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    const reordered = copy.map((ag, idx) => ({ ...ag, order: idx }));
    syncAgendas(reordered);
  };

  /**
   * 텍스트 안건에서 목록으로 일괄 변환
   */
  const handleConvertTextToAgendas = () => {
    if (!rawTextAgenda.trim()) return;
    const lines = rawTextAgenda.split('\n').map((l) => l.trim()).filter(Boolean);
    const parsed: MeetingAgenda[] = lines.map((line, idx) => ({
      id: `agenda_${Date.now()}_${idx + 1}`,
      title: line.replace(/^[\d\.\-\)\*]+\s*/, '') || line,
      order: idx,
    }));
    syncAgendas(parsed);
    setAgendaMode('list');
  };

  /**
   * 참석자 단건 사전 추가
   */
  const handleAddAttendee = () => {
    if (!attName.trim()) return;

    const newAtt: Attendee = {
      id: `att_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name: attName.trim(),
      role: attRole,
      position: attPosition.trim(),
      affiliation: attDepartment.trim() || meeting.department,
      department: attDepartment.trim() || meeting.department,
      order: attendees.length,
      signatures: [],
    };

    onUpdateMeeting({
      attendees: [...attendees, newAtt],
    });

    setAttName('');
    setAttPosition('');
  };

  /**
   * 참석자 빠른 일괄 추가 (예: "홍길동(위원장), 이순신(간사), 강감찬(근로자위원)")
   */
  const handleBulkAddAttendees = () => {
    if (!bulkAttendeesText.trim()) return;

    const tokens = bulkAttendeesText
      .split(/[\n,;]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    const added: Attendee[] = [];
    let currentIdx = attendees.length;

    tokens.forEach((token) => {
      // 괄호 안의 역할 또는 직위 파싱 (예: "홍길동(위원장)" 또는 "이순신(부장/간사)")
      const match = token.match(/^([^(]+)(?:\(([^)]+)\))?$/);
      let name = token;
      let role: CommitteeRole = '근로자위원';
      let pos = '';

      if (match) {
        name = match[1].trim();
        const roleOrPos = match[2]?.trim() || '';

        // 표준 역할 매칭
        const foundRole = COMMITTEE_ROLES.find((r) => roleOrPos.includes(r.value));
        if (foundRole) {
          role = foundRole.value;
          pos = roleOrPos.replace(foundRole.value, '').replace(/[/,]/g, '').trim();
        } else if (roleOrPos) {
          pos = roleOrPos;
        }
      }

      if (name) {
        added.push({
          id: `att_${Date.now()}_${currentIdx}`,
          name,
          role,
          position: pos,
          affiliation: meeting.department || '',
          department: meeting.department || '',
          order: currentIdx,
          signatures: [],
        });
        currentIdx++;
      }
    });

    if (added.length > 0) {
      onUpdateMeeting({
        attendees: [...attendees, ...added],
      });
      setBulkAttendeesText('');
      setIsBulkAddOpen(false);
    }
  };

  /**
   * 참석자 삭제
   */
  const handleDeleteAttendee = (id: string) => {
    if (isReadOnly) return;
    const next = attendees.filter((a) => a.id !== id).map((a, idx) => ({ ...a, order: idx }));
    onUpdateMeeting({ attendees: next });
  };

  /**
   * 참석자 순서 이동
   */
  const handleMoveAttendee = (index: number, direction: 'up' | 'down') => {
    if (isReadOnly) return;
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= attendees.length) return;

    const copy = [...attendees];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    const reordered = copy.map((a, idx) => ({ ...a, order: idx }));
    onUpdateMeeting({ attendees: reordered });
  };

  /**
   * 공유 사용자 추가 핸들러
   */
  const handleAddSharedUser = () => {
    if (!shareEmail.trim()) return;
    logger.info('Adding shared user to meeting', { email: shareEmail, role: shareRole });

    const cleanKey = shareEmail.trim().replace(/\./g, '_');
    const updatedPermissions = {
      ...(meeting.permissions || {}),
      [cleanKey]: shareRole,
    };

    onUpdateMeeting({ permissions: updatedPermissions });
    setShareEmail('');
  };

  /**
   * 공유 사용자 제거 핸들러
   */
  const handleRemoveSharedUser = (key: string) => {
    logger.info('Removing shared user from meeting', { key });
    const updatedPermissions = { ...(meeting.permissions || {}) };
    delete updatedPermissions[key];
    onUpdateMeeting({ permissions: updatedPermissions });
  };

  return (
    <div className="space-y-6">
      {/* 1. 회의 기본 개요 카드 */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">회의 기본 개요</h3>
            <p className="text-xs text-slate-500 mt-0.5">회의록 표준 양식의 표지 및 상단에 기재될 필수 메타데이터입니다.</p>
          </div>
          {!isReadOnly && (
            <button
              type="button"
              onClick={handleManualSave}
              className="flex items-center space-x-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg shadow-sm transition-colors"
            >
              {savedBadge ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Save className="w-3.5 h-3.5" />}
              <span>{savedBadge ? '저장됨' : '변경사항 저장'}</span>
            </button>
          )}
        </div>

        {/* 회의 제목 */}
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1.5">
            회의 제목 <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            disabled={isReadOnly}
            value={meeting.title}
            onChange={(e) => onUpdateMeeting({ title: e.target.value })}
            placeholder="남부권역 위험성평가 위원회"
            className="w-full text-sm font-semibold p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all disabled:bg-slate-100 disabled:text-slate-500"
          />
        </div>

        {/* 일자 및 시각 */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              <Calendar className="w-3.5 h-3.5 inline mr-1 text-slate-400" />
              회의 일자 <span className="text-red-500">*</span>
            </label>
            <input
              type="date"
              disabled={isReadOnly}
              value={meeting.date}
              onChange={(e) => onUpdateMeeting({ date: e.target.value })}
              className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white disabled:bg-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              <Clock className="w-3.5 h-3.5 inline mr-1 text-slate-400" />
              시작 시각
            </label>
            <input
              type="time"
              disabled={isReadOnly}
              value={meeting.startTime}
              onChange={(e) => onUpdateMeeting({ startTime: e.target.value })}
              className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white disabled:bg-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              <Clock className="w-3.5 h-3.5 inline mr-1 text-slate-400" />
              종료 시각
            </label>
            <input
              type="time"
              disabled={isReadOnly}
              value={meeting.endTime}
              onChange={(e) => onUpdateMeeting({ endTime: e.target.value })}
              className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white disabled:bg-slate-100"
            />
          </div>
        </div>

        {/* 장소, 사업장/부서, 작성자 */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              <MapPin className="w-3.5 h-3.5 inline mr-1 text-slate-400" />
              회의 장소
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={meeting.location}
              onChange={(e) => onUpdateMeeting({ location: e.target.value })}
              placeholder="본관 2층 대회의실"
              className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white disabled:bg-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              <Building className="w-3.5 h-3.5 inline mr-1 text-slate-400" />
              사업장 또는 부서
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={meeting.department}
              onChange={(e) => onUpdateMeeting({ department: e.target.value })}
              placeholder="남부권역 사업소 / 안전환경팀"
              className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white disabled:bg-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              <User className="w-3.5 h-3.5 inline mr-1 text-slate-400" />
              작성자 (간사)
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={meeting.author}
              onChange={(e) => onUpdateMeeting({ author: e.target.value })}
              placeholder="홍길동"
              className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white disabled:bg-slate-100"
            />
          </div>
        </div>
      </div>

      {/* 2. 회의 안건 사전 입력 카드 */}
      <div className="bg-white rounded-xl border border-blue-200/80 shadow-sm p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-100 pb-3 gap-2">
          <div className="flex items-center space-x-2">
            <span className="p-1.5 bg-blue-50 text-blue-600 rounded-lg">
              <ListTodo className="w-4 h-4" />
            </span>
            <div>
              <div className="flex items-center space-x-2">
                <h4 className="text-sm font-bold text-slate-900">회의 안건 (Agenda) 사전 입력</h4>
                <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[11px] font-bold">
                  {agendas.length}개 안건 등록됨
                </span>
              </div>
              <p className="text-xs text-slate-500">
                사전 등록한 안건은 [직접 작성] 탭에서 원클릭으로 선택하여 안건별로 발언을 기록할 수 있습니다.
              </p>
            </div>
          </div>

          {/* 목록형 vs 텍스트형 토글 */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setAgendaMode('list')}
              className={`px-2.5 py-1 rounded font-semibold transition-colors ${
                agendaMode === 'list' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              목록 관리
            </button>
            <button
              type="button"
              onClick={() => setAgendaMode('text')}
              className={`px-2.5 py-1 rounded font-semibold transition-colors ${
                agendaMode === 'text' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              텍스트 편집
            </button>
          </div>
        </div>

        {agendaMode === 'list' ? (
          <div className="space-y-4">
            {/* 안건 입력 폼 */}
            {!isReadOnly && (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="flex-1">
                    <input
                      type="text"
                      value={newAgendaTitle}
                      onChange={(e) => setNewAgendaTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddAgenda();
                        }
                      }}
                      placeholder="새 안건 제목 입력 (예: 온열질환 예방대책 및 휴게시설 점검)"
                      className="w-full text-xs p-2 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
                    />
                  </div>
                  <div className="sm:w-64">
                    <input
                      type="text"
                      value={newAgendaDesc}
                      onChange={(e) => setNewAgendaDesc(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddAgenda();
                        }
                      }}
                      placeholder="비고 / 상정 부서 (선택)"
                      className="w-full text-xs p-2 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddAgenda()}
                    disabled={!newAgendaTitle.trim()}
                    className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-lg shadow-xs transition-colors flex items-center justify-center space-x-1 shrink-0 disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>안건 추가</span>
                  </button>
                </div>

                {/* 추천 안건 프리셋 원클릭 추가 칩 */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] font-semibold text-slate-500 flex items-center mr-1">
                    <Sparkles className="w-3 h-3 text-amber-500 mr-1" />
                    추천 안건:
                  </span>
                  {COMMON_AGENDA_PRESETS.map((preset, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleAddAgenda(preset)}
                      className="text-[11px] px-2 py-0.5 bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-300 rounded-md text-slate-600 hover:text-blue-700 transition-colors"
                    >
                      + {preset}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 등록된 안건 목록 */}
            <div className="space-y-2">
              {agendas.length === 0 ? (
                <div className="p-6 bg-slate-50 border border-dashed border-slate-200 rounded-xl text-center text-xs text-slate-500">
                  <ListTodo className="w-6 h-6 mx-auto mb-1 text-slate-300" />
                  사전 등록된 회의 안건이 없습니다. 위의 입력창 또는 추천 안건을 클릭하여 추가해 보세요.
                </div>
              ) : (
                agendas.map((ag, idx) => (
                  <div
                    key={ag.id}
                    className="p-3 bg-white border border-slate-200 rounded-lg flex items-center justify-between gap-3 hover:border-blue-200 transition-colors"
                  >
                    <div className="flex items-center space-x-3 flex-1 min-w-0">
                      <span className="w-6 h-6 rounded-full bg-blue-50 text-blue-700 text-xs font-bold flex items-center justify-center shrink-0 border border-blue-200">
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-900 truncate">
                          {ag.title}
                        </p>
                        {ag.description && (
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">{ag.description}</p>
                        )}
                      </div>
                    </div>

                    {!isReadOnly && (
                      <div className="flex items-center space-x-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveAgenda(idx, 'up')}
                          className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-20 rounded hover:bg-slate-100"
                          title="위로 이동"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === agendas.length - 1}
                          onClick={() => handleMoveAgenda(idx, 'down')}
                          className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-20 rounded hover:bg-slate-100"
                          title="아래로 이동"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteAgenda(ag.id)}
                          className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                          title="삭제"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          /* 텍스트 편집 모드 */
          <div className="space-y-2">
            <textarea
              rows={5}
              disabled={isReadOnly}
              value={rawTextAgenda}
              onChange={(e) => {
                setRawTextAgenda(e.target.value);
                onUpdateMeeting({ agenda: e.target.value });
              }}
              placeholder="1. 2026년도 상반기 유해위험요인 정기 점검 결과 심의&#10;2. 위험기계기구 방호장치 개선 및 예산 배정"
              className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white leading-relaxed"
            />
            {!isReadOnly && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleConvertTextToAgendas}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors"
                >
                  줄단위 안건 목록으로 변환 동기화
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3. 참석자 (화자) 사전 등록 카드 */}
      <div className="bg-white rounded-xl border border-emerald-200/80 shadow-sm p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-100 pb-3 gap-2">
          <div className="flex items-center space-x-2">
            <span className="p-1.5 bg-emerald-50 text-emerald-600 rounded-lg">
              <Users className="w-4 h-4" />
            </span>
            <div>
              <div className="flex items-center space-x-2">
                <h4 className="text-sm font-bold text-slate-900">참석자 (발언 화자) 사전 등록</h4>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                  {attendees.length}명 등록됨
                </span>
              </div>
              <p className="text-xs text-slate-500">
                미리 참석자를 등록해 두면 [직접 작성] 탭에서 원클릭으로 화자를 선택하여 발언을 빠르게 입력할 수 있습니다.
              </p>
            </div>
          </div>

          {!isReadOnly && (
            <button
              type="button"
              onClick={() => setIsBulkAddOpen(!isBulkAddOpen)}
              className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center space-x-1 shrink-0"
            >
              <span>{isBulkAddOpen ? '일괄 등록 닫기' : '쉼표/줄단위 빠른 일괄 등록'}</span>
              {isBulkAddOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>

        {/* 빠른 일괄 추가 영역 */}
        {isBulkAddOpen && !isReadOnly && (
          <div className="p-3.5 bg-emerald-50/50 border border-emerald-200 rounded-xl space-y-2">
            <label className="block text-xs font-bold text-emerald-900">
              여러 명 한 번에 일괄 등록 (성명과 역할 괄호 입력 가능)
            </label>
            <p className="text-[11px] text-emerald-700">
              예시: <span className="font-mono bg-white px-1.5 py-0.5 rounded border border-emerald-200">홍길동(위원장), 김철수(간사), 이영희(근로자위원), 박민수(사용자위원)</span>
            </p>
            <textarea
              rows={2}
              value={bulkAttendeesText}
              onChange={(e) => setBulkAttendeesText(e.target.value)}
              placeholder="참석자 성명들을 쉼표(,) 또는 줄바꿈으로 입력하세요..."
              className="w-full text-xs p-2 bg-white border border-emerald-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <div className="flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setIsBulkAddOpen(false)}
                className="px-3 py-1 bg-white border border-slate-200 text-slate-600 text-xs font-semibold rounded-lg"
              >
                취소
              </button>
              <button
                type="button"
                onClick={handleBulkAddAttendees}
                disabled={!bulkAttendeesText.trim()}
                className="px-3.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg shadow-xs disabled:opacity-50"
              >
                일괄 추가 등록
              </button>
            </div>
          </div>
        )}

        {/* 단건 참석자 추가 폼 */}
        {!isReadOnly && (
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              {/* 성명 */}
              <div className="sm:col-span-3">
                <input
                  type="text"
                  value={attName}
                  onChange={(e) => setAttName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddAttendee();
                    }
                  }}
                  placeholder="참석자 성명 (예: 김철수)"
                  className="w-full text-xs p-2 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
                />
              </div>

              {/* 역할/구분 선택 */}
              <div className="sm:col-span-3">
                <select
                  value={attRole}
                  onChange={(e) => setAttRole(e.target.value as CommitteeRole)}
                  className="w-full text-xs p-2 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
                >
                  {COMMITTEE_ROLES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* 직위 */}
              <div className="sm:col-span-3">
                <input
                  type="text"
                  value={attPosition}
                  onChange={(e) => setAttPosition(e.target.value)}
                  placeholder="직위 (예: 부장, 과장, 반장)"
                  className="w-full text-xs p-2 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* 소속 부서 */}
              <div className="sm:col-span-2">
                <input
                  type="text"
                  value={attDepartment}
                  onChange={(e) => setAttDepartment(e.target.value)}
                  placeholder="소속 부서"
                  className="w-full text-xs p-2 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* 추가 버튼 */}
              <div className="sm:col-span-1 flex items-center">
                <button
                  type="button"
                  onClick={handleAddAttendee}
                  disabled={!attName.trim()}
                  className="w-full h-full py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg shadow-xs transition-colors flex items-center justify-center space-x-1 disabled:opacity-50"
                  title="참석자 추가"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span className="sm:hidden">추가</span>
                </button>
              </div>
            </div>

            {/* 빠른 역할 선택 버튼 */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[11px] font-semibold text-slate-500 mr-1">빠른 역할 선택:</span>
              {COMMITTEE_ROLES.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => setAttRole(r.value)}
                  className={`text-[11px] px-2 py-0.5 rounded-md border transition-colors ${
                    attRole === r.value
                      ? `${r.badgeColor} font-bold shadow-xs`
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 등록된 참석자 목록 표시 */}
        <div className="space-y-2">
          {attendees.length === 0 ? (
            <div className="p-6 bg-slate-50 border border-dashed border-slate-200 rounded-xl text-center text-xs text-slate-500">
              <Users className="w-6 h-6 mx-auto mb-1 text-slate-300" />
              사전 등록된 참석자가 없습니다. 위의 입력폼에서 위원장, 간사 및 참석 위원을 등록해 두면 회의록 작성 시 화자를 바로 선택할 수 있습니다.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
              {attendees.map((att, idx) => {
                const roleMeta = COMMITTEE_ROLES.find((r) => r.value === att.role) || {
                  label: att.role || '참석자',
                  badgeColor: 'bg-slate-100 text-slate-700 border-slate-200',
                };

                return (
                  <div
                    key={att.id}
                    className="p-3 bg-white border border-slate-200 rounded-lg flex items-center justify-between gap-2 hover:border-emerald-200 transition-colors"
                  >
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-full bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center shrink-0 border border-slate-200">
                        {att.name.slice(0, 1)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center space-x-1.5">
                          <span className="text-xs font-bold text-slate-900 truncate">{att.name}</span>
                          <span className={`text-[10px] px-1.5 py-0.2 rounded border font-semibold ${roleMeta.badgeColor}`}>
                            {roleMeta.label}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          {att.position || ''} {att.affiliation ? `(${att.affiliation})` : ''}
                        </p>
                      </div>
                    </div>

                    {!isReadOnly && (
                      <div className="flex items-center space-x-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveAttendee(idx, 'up')}
                          className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-20 rounded"
                          title="위로"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === attendees.length - 1}
                          onClick={() => handleMoveAttendee(idx, 'down')}
                          className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-20 rounded"
                          title="아래로"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteAttendee(att.id)}
                          className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                          title="삭제"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 4. 권한 및 협업 관리 카드 (소유자 전용) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
        <div className="flex items-center space-x-2 border-b border-slate-100 pb-3 mb-4">
          <Share2 className="w-4 h-4 text-blue-600" />
          <h4 className="text-sm font-bold text-slate-900">회의 접근 및 협업 권한</h4>
        </div>

        <p className="text-xs text-slate-500 mb-4">
          소유자만 다른 로그인 사용자를 편집자 또는 조회자로 초대할 수 있습니다. (기본적으로 비공개이며 로그인하더라도 초대받지 않은 회의는 열람 불가)
        </p>

        {isOwner && !isReadOnly && (
          <div className="flex flex-col sm:flex-row items-center gap-2 mb-4">
            <input
              type="email"
              value={shareEmail}
              onChange={(e) => setShareEmail(e.target.value)}
              placeholder="초대할 동료의 이메일 주소..."
              className="flex-1 w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-blue-500"
            />
            <select
              value={shareRole}
              onChange={(e) => setShareRole(e.target.value as 'editor' | 'viewer')}
              className="text-xs p-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="editor">편집자 (수정 가능)</option>
              <option value="viewer">조회자 (읽기 전용)</option>
            </select>
            <button
              type="button"
              onClick={handleAddSharedUser}
              className="w-full sm:w-auto px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded-lg transition-colors shrink-0"
            >
              권한 추가
            </button>
          </div>
        )}

        {/* 현재 권한 목록 */}
        <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden text-xs">
          <div className="p-3 bg-slate-50 flex items-center justify-between">
            <span className="font-semibold text-slate-700">소유자 (생성자)</span>
            <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-700 font-bold">소유자 (Owner)</span>
          </div>

          {Object.entries(meeting.permissions || {}).map(([key, role]) => {
            if (role === 'owner') return null;
            return (
              <div key={key} className="p-3 flex items-center justify-between">
                <span className="text-slate-600 font-mono">{key.replace(/_/g, '.')}</span>
                <div className="flex items-center space-x-2">
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                    {role === 'editor' ? '편집자' : '조회자'}
                  </span>
                  {isOwner && !isReadOnly && (
                    <button
                      type="button"
                      onClick={() => handleRemoveSharedUser(key)}
                      className="text-red-500 hover:text-red-700 text-xs font-semibold"
                    >
                      삭제
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
