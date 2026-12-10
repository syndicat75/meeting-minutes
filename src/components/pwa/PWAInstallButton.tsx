/**
 * @file src/components/pwa/PWAInstallButton.tsx
 * @description 헤더 영역에 배치되는 PWA [PC 앱 설치] 버튼 및 독립 실행(standalone) 상태 배지 컴포넌트.
 * 설치 가능한 브라우저에서만 설치 버튼을 표시하며, 이미 설치된 앱 환경에서는 버튼을 숨기고
 * "설치된 앱으로 실행 중" 상태만 작게 표시합니다.
 */

import React, { useState } from 'react';
import { MonitorDown, CheckCircle2, X, Share } from 'lucide-react';
import { logger } from '../../utils/logger';

interface PWAInstallButtonProps {
  isInstallable: boolean;
  isInstalled: boolean;
  isStandalone: boolean;
  isIOS: boolean;
  onInstall: () => Promise<boolean>;
}

/**
 * PC 앱 설치 버튼 및 설치 실행 상태 표시 컴포넌트
 * @param {PWAInstallButtonProps} props PWA 설치 상태 및 액션 핸들러
 * @returns {JSX.Element | null} 렌더링할 버튼/배지 엘리먼트
 */
export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  isInstallable,
  isInstalled,
  isStandalone,
  isIOS,
  onInstall,
}) => {
  logger.debug('PWAInstallButton rendered', { isInstallable, isInstalled, isStandalone, isIOS });

  const [showIOSGuide, setShowIOSGuide] = useState<boolean>(false);

  /**
   * [PC 앱 설치] 클릭 핸들러
   * @returns {Promise<void>}
   */
  const handleInstallClick = async (): Promise<void> => {
    logger.info('PWAInstallButton handleInstallClick invoked');
    await onInstall();
  };

  // 이미 설치된 PWA(standalone)로 실행 중인 경우: 설치 버튼 숨김, 실행 상태만 작게 표시
  if (isStandalone || isInstalled) {
    if (!isStandalone) {
      return null;
    }

    return (
      <span
        id="badge-pwa-standalone"
        className="hidden sm:inline-flex items-center space-x-1 px-2 py-1 rounded-md bg-slate-800/90 border border-slate-700 text-[11px] font-medium text-emerald-300 select-none shrink-0"
        title="독립 실행 PC 앱(PWA) 창으로 실행 중입니다."
      >
        <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
        <span>설치된 앱으로 실행 중</span>
      </span>
    );
  }

  // Chromium (Chrome / Microsoft Edge) 등 beforeinstallprompt 지원 브라우저
  if (isInstallable) {
    return (
      <button
        id="btn-pwa-install"
        type="button"
        onClick={handleInstallClick}
        className="flex items-center space-x-1.5 bg-slate-800 hover:bg-slate-700 active:bg-slate-900 text-blue-200 border border-blue-500/50 hover:border-blue-400 text-xs font-semibold px-2.5 py-1.5 rounded-lg shadow-xs transition-colors shrink-0"
        title="Windows PC에 독립 실행 앱으로 설치 (시작 메뉴 / 바탕화면 / 작업표시줄)"
      >
        <MonitorDown className="w-3.5 h-3.5 text-blue-400 shrink-0" />
        <span className="hidden sm:inline">PC 앱 설치</span>
        <span className="sm:hidden">앱 설치</span>
      </button>
    );
  }

  // iOS Safari 안내 폴백 (beforeinstallprompt 미지원 환경)
  if (isIOS) {
    return (
      <>
        <button
          id="btn-pwa-install-ios"
          type="button"
          onClick={() => {
            logger.info('Opening iOS PWA install guide modal');
            setShowIOSGuide(true);
          }}
          className="flex items-center space-x-1 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium px-2.5 py-1.5 rounded-lg transition-colors shrink-0"
        >
          <Share className="w-3.5 h-3.5 text-blue-400" />
          <span>앱 설치</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 no-print">
            <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-2xl text-slate-900 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900">iPhone / iPad 홈 화면에 추가</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 text-slate-400 hover:text-slate-600 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                1. Safari 하단 또는 상단 도구 모음의 <strong>공유</strong> 버튼을 누릅니다.
                <br />
                2. 메뉴를 아래로 스크롤하여 <strong>홈 화면에 추가</strong>를 선택합니다.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-lg bg-slate-900 hover:bg-slate-800 py-2 text-xs font-semibold text-white transition-colors"
              >
                확인
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
