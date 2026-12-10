/**
 * @file src/config/pwaConfig.ts
 * @description Progressive Web App(PWA) 메타데이터, 창 제목 규칙, 설치 안내 배너 및 캐싱 정책 관련 중앙 집중 설정 파일.
 */

import { logger } from '../utils/logger';

/**
 * PWA 매니페스트 및 브라우저 설치 UX 중앙 설정 상수
 */
export const PWA_CONFIG = {
  id: '/',
  name: 'AI 회의록 관리',
  shortName: 'AI 회의록',
  description: 'AI 기반 회의 녹음·전사·작성·전자서명 회의록 관리 시스템',
  startUrl: '/',
  scope: '/',
  display: 'standalone' as const,
  themeColor: '#0f172a',
  backgroundColor: '#f8fafc',
  lang: 'ko-KR',
  orientation: 'any' as const,

  // 설치 안내 배너 반복 노출 방지용 로컬스토리지 키
  installBannerDismissKey: 'ai_meeting_pwa_install_banner_dismissed_v1',
  // "나중에" 선택 후 재안내 대기 기간 (30일)
  installBannerCooldownDays: 30,

  // 창 제목(Window Title) 포맷 설정
  windowTitleSuffix: 'AI 회의록 관리',
  newMeetingFallbackTitle: '새 회의',
} as const;

/**
 * 화면 상태에 따른 Windows/PWA 창 제목 생성 헬퍼
 * @param {Object} params 현재 화면 상태 파라미터
 * @param {string | null} [params.meetingTitle] 현재 열려 있는 회의 제목
 * @param {boolean} [params.isNewMeeting] 새 회의 작성 직후 상태 여부
 * @returns {string} 브라우저 탭 및 Windows 작업표시줄/Alt+Tab에 표시할 창 제목
 */
export function buildPwaWindowTitle(params: {
  meetingTitle?: string | null;
  isNewMeeting?: boolean;
}): string {
  logger.debug('buildPwaWindowTitle called', {
    hasMeetingTitle: Boolean(params.meetingTitle),
    isNewMeeting: Boolean(params.isNewMeeting),
  });

  if (params.meetingTitle === undefined || params.meetingTitle === null) {
    return PWA_CONFIG.windowTitleSuffix;
  }

  const trimmed = params.meetingTitle.trim();
  if (!trimmed || params.isNewMeeting) {
    const label = trimmed || PWA_CONFIG.newMeetingFallbackTitle;
    return `${label} - ${PWA_CONFIG.windowTitleSuffix}`;
  }

  return `${trimmed} - ${PWA_CONFIG.windowTitleSuffix}`;
}
