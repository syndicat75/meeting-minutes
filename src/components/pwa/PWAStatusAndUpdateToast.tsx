/**
 * @file src/components/pwa/PWAStatusAndUpdateToast.tsx
 * @description Service Worker 등록 및 새 버전 업데이트 알림 관리, 그리고 오프라인 네트워크 장애 시
 * 최소 안내 UI를 제공하는 컴포넌트.
 * 회의 녹음 또는 편집 도중 강제 새로고침으로 데이터 유실이 발생하지 않도록 사용자 승인 후 업데이트를 적용합니다.
 */

import React from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { RefreshCw, WifiOff, X } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { logger } from '../../utils/logger';

/**
 * Service Worker 업데이트 제어 및 오프라인 상태 알림 토스트 컴포넌트
 * @returns {JSX.Element | null} 토스트 UI 엘리먼트
 */
export const PWAStatusAndUpdateToast: React.FC = () => {
  logger.debug('PWAStatusAndUpdateToast rendered');

  const isOnline = useOnlineStatus();

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(swUrl, registration) {
      logger.info('Service Worker registered successfully', {
        swUrl,
        hasRegistration: Boolean(registration),
      });
    },
    onRegisterError(error) {
      logger.warn('Service Worker registration failed', { error: String(error) });
    },
  });

  /**
   * 새 버전 Service Worker 활성화 및 페이지 새로고침
   * @returns {Promise<void>}
   */
  const handleApplyUpdate = async (): Promise<void> => {
    logger.info('Applying new Service Worker update');
    await updateServiceWorker(true);
  };

  /**
   * 업데이트 알림 토스트 닫기
   * @returns {void}
   */
  const handleDismissUpdate = (): void => {
    logger.info('Dismissing Service Worker update toast');
    setNeedRefresh(false);
  };

  if (isOnline && !needRefresh) {
    return null;
  }

  return (
    <div className="fixed bottom-4 left-4 right-4 sm:right-auto z-50 flex flex-col gap-2 max-w-md no-print pointer-events-none">
      {/* 네트워크 오프라인 상태 최소 UI */}
      {!isOnline && (
        <div
          id="pwa-offline-indicator"
          role="status"
          className="pointer-events-auto flex items-start space-x-2.5 rounded-xl bg-amber-600 text-white px-3.5 py-2.5 text-xs shadow-lg border border-amber-500"
        >
          <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="leading-snug">
            <div className="font-bold">오프라인 상태 — 네트워크 연결이 끊겼습니다</div>
            <div className="text-amber-100 text-[11px] mt-0.5">
              기본 앱 화면은 유지되지만 클라우드 동기화 및 AI 전사/요약은 인터넷 연결 후 사용할 수 있습니다.
            </div>
          </div>
        </div>
      )}

      {/* 새 버전 업데이트 가능 토스트 */}
      {needRefresh && (
        <div
          id="pwa-update-toast"
          role="alert"
          className="pointer-events-auto flex items-center justify-between gap-3 rounded-xl bg-slate-900 text-white px-3.5 py-2.5 text-xs shadow-xl border border-slate-700"
        >
          <div className="flex items-center space-x-2">
            <RefreshCw className="w-4 h-4 text-blue-400 shrink-0" />
            <div>
              <span className="font-semibold">새 버전이 준비되었습니다.</span>
              <span className="text-slate-400 block text-[11px]">
                녹음이나 작성이 끝난 뒤 업데이트를 적용하세요.
              </span>
            </div>
          </div>

          <div className="flex items-center space-x-1.5 shrink-0">
            <button
              id="btn-pwa-apply-update"
              type="button"
              onClick={handleApplyUpdate}
              className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold transition-colors"
            >
              업데이트
            </button>
            <button
              type="button"
              onClick={handleDismissUpdate}
              aria-label="업데이트 알림 닫기"
              className="p-1 text-slate-400 hover:text-white rounded transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
