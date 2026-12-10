/**
 * @file src/components/common/Header.tsx
 * @description 상단 네비게이션 헤더. 로고, Firebase 연결 상태 배지, PWA [PC 앱 설치] 버튼/상태,
 * Google 로그인/사용자 프로필, 신규 회의 작성 버튼을 제공합니다.
 */

import React from 'react';
import { FileText, Plus, Database, LogIn, LogOut, CheckCircle, AlertTriangle, Loader2 } from 'lucide-react';
import { AppUser, FirebaseConnectionStatus } from '../../types/auth';
import { PWAInstallButton } from '../pwa/PWAInstallButton';
import { logger } from '../../utils/logger';

interface HeaderProps {
  currentUser: AppUser | null;
  firebaseStatus: FirebaseConnectionStatus;
  isLoggingIn?: boolean;
  pwaInstall?: {
    isInstallable: boolean;
    isInstalled: boolean;
    isStandalone: boolean;
    isIOS: boolean;
    install: () => Promise<boolean>;
  };
  onOpenFirebaseModal: () => void;
  onLogin: () => void;
  onLogout: () => void;
  onNewMeeting: () => void;
  onGoHome: () => void;
}

/**
 * 상단 글로벌 네비게이션 헤더 컴포넌트
 * @param {HeaderProps} props 헤더 상태 및 이벤트 핸들러
 * @returns {JSX.Element} 상단 네비게이션 바
 */
export const Header: React.FC<HeaderProps> = ({
  currentUser,
  firebaseStatus,
  isLoggingIn = false,
  pwaInstall,
  onOpenFirebaseModal,
  onLogin,
  onLogout,
  onNewMeeting,
  onGoHome,
}) => {
  logger.debug('Header rendered', {
    hasUser: Boolean(currentUser),
    isConfigured: firebaseStatus.isConfigured,
    isLoggingIn,
    isStandalone: pwaInstall?.isStandalone,
  });

  /**
   * Firebase 연결 상태별 텍스트 및 스타일 계산
   * @returns {{ label: string; bg: string; icon: JSX.Element }} 상태 표시 스타일 및 라벨
   */
  const getStatusDisplay = () => {
    logger.debug('Header.getStatusDisplay called');
    if (!firebaseStatus.isConfigured) {
      return {
        label: 'Firebase 미설정 (로컬)',
        bg: 'bg-amber-950/60 text-amber-300 border-amber-700/60 hover:bg-amber-900/60',
        icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />,
      };
    }
    if (firebaseStatus.firestoreVerified) {
      return {
        label: 'Firebase 클라우드 연동됨',
        bg: 'bg-emerald-950/60 text-emerald-300 border-emerald-700/60 hover:bg-emerald-900/60',
        icon: <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />,
      };
    }
    return {
      label: 'Firebase 설정됨 (미검증)',
      bg: 'bg-blue-950/60 text-blue-300 border-blue-700/60 hover:bg-blue-900/60',
      icon: <Database className="w-3.5 h-3.5 text-blue-400" />,
    };
  };

  const statusDisplay = getStatusDisplay();

  return (
    <header className="sticky top-0 z-40 bg-slate-900 border-b border-slate-800 text-white shadow-md">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2">
        {/* 로고 & 타이틀 */}
        <div
          id="app-logo-container"
          onClick={onGoHome}
          className="flex items-center space-x-2.5 sm:space-x-3 cursor-pointer hover:opacity-90 transition-opacity min-w-0"
        >
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-blue-600 flex items-center justify-center shadow-sm shrink-0">
            <FileText className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center space-x-2">
              <span className="text-base sm:text-lg font-bold tracking-tight text-white truncate">
                AI 회의록 관리
              </span>
              <span className="hidden xs:inline-block sm:inline-block text-xs px-2 py-0.5 rounded bg-blue-900/80 text-blue-200 border border-blue-700/50 font-mono shrink-0">
                v1.0
              </span>
            </div>
            <p className="text-xs text-slate-400 hidden md:block truncate">
              위험성평가 위원회 및 업무 회의록 전자서명 시스템
            </p>
          </div>
        </div>

        {/* 우측 컨트롤 영역 */}
        <div className="flex items-center space-x-1.5 sm:space-x-2.5 shrink-0">
          {/* PWA 설치 버튼 또는 독립 실행 상태 표시 */}
          {pwaInstall && (
            <PWAInstallButton
              isInstallable={pwaInstall.isInstallable}
              isInstalled={pwaInstall.isInstalled}
              isStandalone={pwaInstall.isStandalone}
              isIOS={pwaInstall.isIOS}
              onInstall={pwaInstall.install}
            />
          )}

          {/* Firebase 연결 상태 배지 버튼 */}
          <button
            id="btn-firebase-status"
            type="button"
            onClick={onOpenFirebaseModal}
            className={`flex items-center space-x-1.5 px-2 sm:px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${statusDisplay.bg}`}
            title="Firebase 연결 설정 및 상태 진단"
          >
            <Database className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline">{statusDisplay.label}</span>
            {statusDisplay.icon}
          </button>

          {/* 신규 회의 작성 버튼 */}
          <button
            id="btn-new-meeting"
            type="button"
            onClick={onNewMeeting}
            className="flex items-center space-x-1.5 bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white text-xs sm:text-sm font-semibold px-2.5 sm:px-3 py-1.5 rounded-lg shadow-sm transition-colors shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>새 회의</span>
          </button>

          {/* 인증 상태 및 로그인/로그아웃 */}
          {currentUser ? (
            <div className="flex items-center space-x-2 pl-1.5 sm:pl-2 border-l border-slate-700">
              {currentUser.photoURL ? (
                <img
                  src={currentUser.photoURL}
                  alt={currentUser.displayName || '사용자'}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full border border-slate-600 shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-slate-700 text-slate-200 flex items-center justify-center font-bold text-xs shrink-0">
                  {currentUser.displayName?.[0] || currentUser.email?.[0] || 'U'}
                </div>
              )}
              <div className="hidden lg:block text-left">
                <div className="text-xs font-semibold text-slate-200 truncate max-w-[120px]">
                  {currentUser.displayName || '로그인 사용자'}
                </div>
                <div className="text-[10px] text-slate-400 truncate max-w-[120px]">
                  {currentUser.email || currentUser.uid.substring(0, 8)}
                </div>
              </div>
              <button
                id="btn-header-logout"
                type="button"
                onClick={onLogout}
                className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-slate-800 rounded transition-colors"
                title="로그아웃"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              id="btn-header-login"
              type="button"
              disabled={isLoggingIn}
              onClick={onLogin}
              className="flex items-center space-x-1.5 bg-slate-800 hover:bg-slate-700 active:bg-slate-900 disabled:opacity-60 text-slate-200 border border-slate-700 text-xs sm:text-sm font-medium px-2.5 py-1.5 rounded-lg transition-colors shrink-0"
            >
              {isLoggingIn ? (
                <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
              ) : (
                <LogIn className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">{isLoggingIn ? '로그인 중...' : 'Google 로그인'}</span>
              <span className="sm:hidden">{isLoggingIn ? '...' : '로그인'}</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
