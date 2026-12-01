/**
 * [MODÜL: PWA KURULUM REHBERİ VE ÇEVRİMDIŞI DURUM BİLEŞENLERİ]
 * Amaç: iPhone Safari kullanıcılarına "Ana Ekrana Ekle" adımlarını yerel iOS alt sayfası
 * (Bottom Sheet) ile gösterir; Android/masaüstü tarayıcılarda tek tık kurulum sunar ve
 * internet kesildiğinde zarif bir çevrimdışı uyarısı görüntüler.
 */

import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  PlusSquare,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';

interface IOSInstallGuideModalProps {
  readonly open: boolean;
  readonly isIOS: boolean;
  readonly isIOSSafari: boolean;
  readonly canNativePrompt: boolean;
  readonly onTriggerNativeInstall: () => void;
  readonly onClose: () => void;
}

export const IOSInstallGuideModal: React.FC<IOSInstallGuideModalProps> = ({
  open,
  isIOS,
  isIOSSafari,
  canNativePrompt,
  onTriggerNativeInstall,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      console.warn('[UYARI] Pano kopyalama izni alınamadı.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Ana Ekrana Ekle Rehberi"
    >
      <div
        className="w-full sm:max-w-[420px] bg-[#1e222d] border-t sm:border border-[#2a2e39] rounded-t-2xl sm:rounded-xl shadow-2xl overflow-hidden pb-safe animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sürükleme Çubuğu (iOS Sheet tutamacı) */}
        <div className="pt-2.5 pb-1 flex justify-center sm:hidden">
          <div className="w-10 h-1 rounded-full bg-[#434651]" />
        </div>

        {/* Başlık */}
        <div className="px-5 py-3.5 border-b border-[#2a2e39] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/apple-touch-icon.png"
              alt="BIST Analiz ikonu"
              className="w-10 h-10 rounded-xl border border-[#2a2e39] shrink-0"
            />
            <div>
              <h2 className="text-[15px] font-semibold text-[#f0f3fa] leading-tight">
                Ana Ekrana Ekle
              </h2>
              <p className="text-xs text-[#787b86] mt-0.5">
                Tam ekran mobil uygulama deneyimi
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#787b86] hover:bg-[#2a2e39] hover:text-[#f0f3fa] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* İçerik */}
        <div className="p-5 space-y-4">
          {canNativePrompt && !isIOS ? (
            <div className="space-y-3">
              <p className="text-xs text-[#b2b5be] leading-relaxed">
                BIST Analiz uygulamasını cihazınıza kurarak tarayıcı çubuğu olmadan tam ekran ve
                anında erişimle kullanabilirsiniz.
              </p>
              <button
                type="button"
                onClick={() => {
                  onTriggerNativeInstall();
                  onClose();
                }}
                className="w-full min-h-[48px] rounded-xl bg-[#2962ff] hover:bg-[#1e53e5] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Uygulamayı Şimdi Yükle</span>
              </button>
            </div>
          ) : (
            <>
              {isIOS && !isIOSSafari && (
                <div className="p-3 rounded-lg bg-[#f59e0b]/10 border border-[#f59e0b]/30 text-xs text-[#fcd34d] space-y-2">
                  <p className="leading-relaxed">
                    iPhone&apos;da <strong>Ana Ekrana Ekle</strong> özelliğini kullanmak için bu
                    sayfayı <strong>Safari</strong> tarayıcısında açmanız gerekir.
                  </p>
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="min-h-[38px] px-3 rounded-lg bg-[#131722] border border-[#f59e0b]/40 text-[#fcd34d] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Bağlantı Kopyalandı' : 'Bağlantıyı Kopyala'}</span>
                  </button>
                </div>
              )}

              <ol className="space-y-3">
                <li className="flex items-start gap-3 p-3 rounded-xl bg-[#131722] border border-[#2a2e39]">
                  <span className="w-9 h-9 rounded-lg bg-[#2962ff]/15 text-[#60a5fa] flex items-center justify-center shrink-0">
                    <Share className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#f0f3fa]">
                      1. Safari&apos;de Paylaş butonuna dokunun
                    </div>
                    <p className="text-[11px] text-[#9598a1] mt-0.5 leading-relaxed">
                      Ekranın en alt ortasındaki yukarı ok simgeli <strong>Paylaş</strong>{' '}
                      simgesine dokunun.
                    </p>
                  </div>
                </li>

                <li className="flex items-start gap-3 p-3 rounded-xl bg-[#131722] border border-[#2a2e39]">
                  <span className="w-9 h-9 rounded-lg bg-[#26a69a]/15 text-[#26a69a] flex items-center justify-center shrink-0">
                    <PlusSquare className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#f0f3fa]">
                      2. &ldquo;Ana Ekrana Ekle&rdquo; seçeneğini seçin
                    </div>
                    <p className="text-[11px] text-[#9598a1] mt-0.5 leading-relaxed">
                      Açılan menüyü hafifçe yukarı kaydırın ve <strong>Ana Ekrana Ekle</strong>{' '}
                      satırına dokunun.
                    </p>
                  </div>
                </li>

                <li className="flex items-start gap-3 p-3 rounded-xl bg-[#131722] border border-[#2a2e39]">
                  <span className="w-9 h-9 rounded-lg bg-[#fbbf24]/15 text-[#fbbf24] flex items-center justify-center shrink-0">
                    <Smartphone className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#f0f3fa]">
                      3. Sağ üstten &ldquo;Ekle&rdquo;ye basın
                    </div>
                    <p className="text-[11px] text-[#9598a1] mt-0.5 leading-relaxed">
                      <strong>BIST Analiz</strong> ikonu ana ekranınıza yerleşir; dokunduğunuzda
                      adres çubuğu olmadan gerçek bir uygulama gibi açılır.
                    </p>
                  </div>
                </li>
              </ol>

              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[46px] rounded-xl bg-[#2a2e39] hover:bg-[#363a45] text-[#f0f3fa] text-sm font-semibold transition-colors cursor-pointer"
              >
                Anladım
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

interface OfflineIndicatorProps {
  readonly isOnline: boolean;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ isOnline }) => {
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-16 md:bottom-10 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-lg bg-[#1e222d]/95 border border-[#f59e0b]/45 shadow-2xl flex items-center gap-2 text-xs text-[#fcd34d] pointer-events-none"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span className="whitespace-nowrap">
        Çevrimdışı mod — önbellekteki veriler gösteriliyor
      </span>
    </div>
  );
};
