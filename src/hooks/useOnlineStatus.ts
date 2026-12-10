/**
 * @file src/hooks/useOnlineStatus.ts
 * @description 브라우저의 온라인/오프라인 네트워크 연결 상태를 실시간 감지하는 커스텀 React 훅.
 */

import { useEffect, useState } from 'react';
import { logger } from '../utils/logger';

/**
 * 실시간 네트워크 연결 상태(online/offline) 추적 훅
 * @returns {boolean} 현재 온라인 상태이면 true, 오프라인이면 false
 */
export function useOnlineStatus(): boolean {
  logger.debug('useOnlineStatus hook invoked');

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    logger.info('useOnlineStatus listeners attached', { initialOnline: navigator.onLine });

    const handleOnline = () => {
      logger.info('Network status changed to online');
      setIsOnline(true);
    };

    const handleOffline = () => {
      logger.warn('Network status changed to offline');
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}
