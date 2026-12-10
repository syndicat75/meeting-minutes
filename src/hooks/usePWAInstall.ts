/**
 * @file src/hooks/usePWAInstall.ts
 * @description PWA 설치 가능 여부 감지(beforeinstallprompt), 독립 실행(standalone) 감지,
 * 설치 트리거 및 1회성 설치 안내 배너 숨김 상태 관리를 담당하는 커스텀 React 훅.
 */

import { useEffect, useState, useCallback } from 'react';
import { PWA_CONFIG } from '../config/pwaConfig';
import { logger } from '../utils/logger';

/**
 * Chromium beforeinstallprompt 이벤트 인터페이스
 */
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

/**
 * usePWAInstall 훅 반환 타입
 */
export interface UsePWAInstallResult {
  isInstallable: boolean;
  isInstalled: boolean;
  isStandalone: boolean;
  isIOS: boolean;
  showInstallBanner: boolean;
  install: () => Promise<boolean>;
  dismissInstallBanner: () => void;
}

/**
 * 현재 창이 설치된 PWA(standalone) 모드로 실행 중인지 판별하는 헬퍼
 * @returns {boolean} standalone 모드 실행 여부
 */
export function detectStandaloneDisplayMode(): boolean {
  logger.debug('detectStandaloneDisplayMode called');
  if (typeof window === 'undefined') return false;

  const isDisplayStandalone =
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: window-controls-overlay)').matches);

  const isNavigatorStandalone =
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;

  return Boolean(isDisplayStandalone || isNavigatorStandalone);
}

/**
 * 사용자가 설치 안내 배너에서 '나중에'를 눌러 쿨다운 중인지 확인하는 헬퍼
 * @returns {boolean} 배너를 숨겨야 하면 true
 */
function isInstallBannerDismissed(): boolean {
  logger.debug('isInstallBannerDismissed called');
  try {
    const raw = localStorage.getItem(PWA_CONFIG.installBannerDismissKey);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { dismissedAt?: number };
    if (!parsed.dismissedAt) return true;
    const cooldownMs = PWA_CONFIG.installBannerCooldownDays * 24 * 60 * 60 * 1000;
    return Date.now() - parsed.dismissedAt < cooldownMs;
  } catch (err) {
    logger.warn('Failed to read PWA banner dismiss state', { error: String(err) });
    return false;
  }
}

/**
 * PWA 설치 상태 및 설치 프롬프트 제어 훅
 * @returns {UsePWAInstallResult} 설치 가능 여부, 설치 상태, 설치 함수 및 배너 제어 상태
 */
export function usePWAInstall(): UsePWAInstallResult {
  logger.debug('usePWAInstall hook invoked');

  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => detectStandaloneDisplayMode());
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectStandaloneDisplayMode());
  const [isIOS, setIsIOS] = useState<boolean>(false);
  const [bannerDismissed, setBannerDismissed] = useState<boolean>(() => isInstallBannerDismissed());

  useEffect(() => {
    logger.info('usePWAInstall effect initialized');

    const standaloneNow = detectStandaloneDisplayMode();
    setIsStandalone(standaloneNow);
    setIsInstalled(standaloneNow);

    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIOSDevice = /iphone|ipad|ipod/.test(userAgent);
    setIsIOS(isIOSDevice);

    const mediaQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(display-mode: standalone)')
        : null;

    const handleDisplayModeChange = () => {
      logger.info('PWA display-mode media query changed');
      const nextStandalone = detectStandaloneDisplayMode();
      setIsStandalone(nextStandalone);
      if (nextStandalone) {
        setIsInstalled(true);
      }
    };

    const handleBeforeInstallPrompt = (e: Event) => {
      logger.info('beforeinstallprompt event captured');
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      logger.info('PWA appinstalled event fired');
      setIsInstalled(true);
      setIsStandalone(detectStandaloneDisplayMode());
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    if (mediaQuery && typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleDisplayModeChange);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      if (mediaQuery && typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', handleDisplayModeChange);
      }
    };
  }, []);

  /**
   * 보관된 beforeinstallprompt 이벤트를 호출해 브라우저 설치 대화상자 실행
   * @returns {Promise<boolean>} 사용자가 설치를 수락했으면 true
   */
  const install = useCallback(async (): Promise<boolean> => {
    logger.info('usePWAInstall.install called', { hasDeferredPrompt: Boolean(deferredPrompt) });
    if (!deferredPrompt) return false;

    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      logger.info('PWA userChoice outcome received', { outcome });

      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
        return true;
      }
      return false;
    } catch (err) {
      logger.error('Failed to trigger PWA install prompt', { error: String(err) });
      return false;
    }
  }, [deferredPrompt]);

  /**
   * 1회성 설치 안내 배너에서 [나중에] 클릭 시 배너를 숨기고 로컬스토리지에 기록
   * @returns {void}
   */
  const dismissInstallBanner = useCallback((): void => {
    logger.info('dismissInstallBanner called');
    setBannerDismissed(true);
    try {
      localStorage.setItem(
        PWA_CONFIG.installBannerDismissKey,
        JSON.stringify({ dismissedAt: Date.now() })
      );
    } catch (err) {
      logger.warn('Failed to persist PWA banner dismissal', { error: String(err) });
    }
  }, []);

  const isInstallable = Boolean(deferredPrompt) && !isInstalled && !isStandalone;
  const showInstallBanner = isInstallable && !bannerDismissed;

  return {
    isInstallable,
    isInstalled,
    isStandalone,
    isIOS,
    showInstallBanner,
    install,
    dismissInstallBanner,
  };
}
