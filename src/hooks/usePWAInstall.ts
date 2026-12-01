/**
 * [MODÜL: PWA KURULUM, ÇEVRİMDIŞI DURUM VE MOBİL EKRAN HOOK'LARI]
 * Amaç: iPhone Safari (Ana Ekrana Ekle), Android/Desktop Chromium (beforeinstallprompt),
 * çevrimdışı ağ durumu ve mobil ekran kırılımını tek merkezden güvenli şekilde yönetir.
 * Mimar Notu: iOS Safari beforeinstallprompt olayını desteklemediği için platform tespiti
 * (iPhone/iPad + Safari kontrolü) yapılarak kullanıcıya özel Türkçe kurulum rehberi sunulur.
 */

import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: ReadonlyArray<string>;
  readonly userChoice: Promise<{ readonly outcome: 'accepted' | 'dismissed'; readonly platform: string }>;
  prompt(): Promise<void>;
}

const MOBILE_MEDIA_QUERY = '(max-width: 767px)';

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    nav.standalone === true
  );
}

function detectIOS(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const isClassicIOS = /iPad|iPhone|iPod/.test(ua);
  // iPadOS 13+ kendisini MacIntel olarak bildirir; dokunmatik nokta sayısı ile ayırt edilir.
  const isIPadOS =
    window.navigator.platform === 'MacIntel' &&
    typeof window.navigator.maxTouchPoints === 'number' &&
    window.navigator.maxTouchPoints > 1;
  return isClassicIOS || isIPadOS;
}

function detectIOSSafari(): boolean {
  if (!detectIOS() || typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  // Chrome (CriOS), Firefox (FxiOS), Edge (EdgiOS) veya uygulama içi tarayıcıları hariç tut
  const isThirdParty = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|Instagram|FBAN|FBAV|Twitter/i.test(ua);
  return /Safari/i.test(ua) && !isThirdParty;
}

export interface PWAInstallState {
  readonly isInstalled: boolean;
  readonly isIOS: boolean;
  readonly isIOSSafari: boolean;
  readonly canNativePrompt: boolean;
  readonly installApp: () => Promise<'accepted' | 'dismissed' | 'ios-guide' | 'unsupported'>;
}

export function usePWAInstall(): PWAInstallState {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectStandalone());
  const [isIOS] = useState<boolean>(() => detectIOS());
  const [isIOSSafari] = useState<boolean>(() => detectIOSSafari());

  useEffect(() => {
    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      console.info('[BİLGİ] Uygulama ana ekrana başarıyla yüklendi (PWA Standalone).');
    };

    const displayModeQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsInstalled(true);
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    displayModeQuery.addEventListener('change', handleDisplayModeChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      displayModeQuery.removeEventListener('change', handleDisplayModeChange);
    };
  }, []);

  const installApp = useCallback(async (): Promise<
    'accepted' | 'dismissed' | 'ios-guide' | 'unsupported'
  > => {
    if (isIOS) {
      return 'ios-guide';
    }
    if (!deferredPrompt) {
      return 'unsupported';
    }
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      if (choice.outcome === 'accepted') {
        setIsInstalled(true);
      }
      return choice.outcome;
    } catch (error) {
      console.warn('[UYARI] PWA kurulum penceresi açılamadı:', error);
      return 'unsupported';
    }
  }, [deferredPrompt, isIOS]);

  return {
    isInstalled,
    isIOS,
    isIOSSafari,
    canNativePrompt: Boolean(deferredPrompt),
    installApp,
  };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);

    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  return isOnline;
}

export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia(MOBILE_MEDIA_QUERY).matches : false
  );

  useEffect(() => {
    const media = window.matchMedia(MOBILE_MEDIA_QUERY);
    const onChange = (event: MediaQueryListEvent) => setIsMobile(event.matches);
    setIsMobile(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  return isMobile;
}
