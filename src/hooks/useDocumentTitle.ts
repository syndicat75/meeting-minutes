/**
 * @file src/hooks/useDocumentTitle.ts
 * @description 현재 화면(회의 목록 / 회의 편집 / 새 회의)에 따라 브라우저 탭 및
 * Windows PWA 창 제목(document.title)을 동적으로 동기화하는 커스텀 React 훅.
 */

import { useEffect } from 'react';
import { buildPwaWindowTitle } from '../config/pwaConfig';
import { logger } from '../utils/logger';

/**
 * 현재 열려 있는 회의 상태에 맞춰 Window Title(document.title)을 자동 업데이트하는 훅
 * @param {string | null | undefined} meetingTitle 현재 선택된 회의 제목 (목록 화면이면 null/undefined)
 * @param {boolean} [isNewMeeting] 새로 생성한 회의 직후 상태 여부
 * @returns {void}
 */
export function useDocumentTitle(
  meetingTitle?: string | null,
  isNewMeeting: boolean = false
): void {
  useEffect(() => {
    const nextTitle = buildPwaWindowTitle({ meetingTitle, isNewMeeting });
    logger.info('Updating window document.title', { nextTitle });
    document.title = nextTitle;
  }, [meetingTitle, isNewMeeting]);
}
