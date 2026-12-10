/**
 * @file src/components/pwa/PWAInstallBanner.tsx
 * @description PC 브라우저 사용자에게 과도하지 않게 1회성으로 제공되는 PWA 설치 안내 배너 컴포넌트.
 * [나중에] 선택 시 로컬스토리지에 숨김 상태를 저장하여 매 접속마다 반복 노출되지 않도록 합니다.
 */

import React from 'react';
import { MonitorDown, X } from 'lucide-react';
import { logger } from '../../utils/logger';

interface PWAInstallBannerProps {
  isVisible: boolean;
  onInstall: () => Promise<boolean>;
  onDismiss: () => void;
}

/**
 * 1회성 비침투형 PC 앱 설치 안내 배너 컴포넌트
 * @param {PWAInstallBannerProps} props 표시 여부, 설치 트리거, 나중에(숨김) 콜백
 * @returns {JSX.Element | null} 배너 엘리먼트 또는 null
 */
export const PWAInstallBanner: React.FC<PWAInstallBannerProps> = ({
  isVisible,
  onInstall,
  onDismiss,
}) => {
  logger.debug('PWAInstallBanner rendered', { isVisible });

  if (!isVisible) return null;

  /**
   * 배너 내 [PC 앱 설치] 버튼 클릭 처리
   * @returns {Promise<void>}
   */
  const handleInstall = async (): Promise<void> => {
    logger.info('PWAInstallBanner install clicked');
    await onInstall();
  };

  /**
   * 배너 내 [나중에] 버튼 클릭 처리
   * @returns {void}
   */
  const handleLater = (): void => {
    logger.info('PWAInstallBanner dismissed by user');
    onDismiss();
  };

  return (
    <div
      id="pwa-install-banner"
      className="bg-slate-900/95 border-b border-blue-800/60 text-white px-4 py-2.5 no-print"
    >
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-start sm:items-center space-x-2.5 text-xs">
          <div className="p-1.5 rounded-lg bg-blue-600/20 border border-blue-500/40 text-blue-300 shrink-0">
            <MonitorDown className="w-4 h-4" />
          </div>
          <p className="text-slate-200 leading-snug">
            <strong className="text-white">AI 회의록 관리</strong>를 PC 앱으로 설치하면{' '}
            <span className="text-blue-300 font-medium">시작 메뉴와 작업표시줄</span>에서 바로 실행할 수 있습니다.
          </p>
        </div>

        <div className="flex items-center space-x-2 shrink-0 self-end sm:self-auto">
          <button
            id="btn-pwa-banner-install"
            type="button"
            onClick={handleInstall}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-xs transition-colors"
          >
            PC 앱 설치
          </button>
          <button
            id="btn-pwa-banner-later"
            type="button"
            onClick={handleLater}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-medium transition-colors"
          >
            나중에
          </button>
          <button
            type="button"
            onClick={handleLater}
            aria-label="설치 안내 닫기"
            className="p-1 text-slate-400 hover:text-white rounded transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
