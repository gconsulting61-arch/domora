import { Download, Share2 } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  dark?: boolean;
}

export function PWAInstallButton({ compact = false, dark = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center gap-1.5 rounded-lg font-medium transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs'
        } ${
          dark
            ? 'bg-[#C5A46D] text-[#111C2C] hover:bg-[#b39259]'
            : 'bg-[#111C2C] text-white hover:bg-[#26364B]'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        Instalar app
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center gap-1.5 rounded-lg font-medium transition-colors whitespace-nowrap shrink-0 border ${
            compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs'
          } ${
            dark
              ? 'border-white/20 text-white hover:bg-white/10'
              : 'border-[#E2E6EC] text-[#26364B] hover:bg-[#F4F5F7]'
          }`}
        >
          <Share2 className="w-3.5 h-3.5" />
          Instalar iOS
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-sm rounded-xl bg-white dark:bg-[#1A283D] p-6 space-y-4 border border-[#E2E6EC] dark:border-white/10">
              <h3 className="text-base font-semibold text-[#111C2C] dark:text-white">
                Instalar no iPhone / iPad
              </h3>
              <ol className="text-sm text-[#5C6A7D] dark:text-white/75 space-y-2 list-decimal list-inside">
                <li>Toque no ícone <strong>Partilhar</strong> na barra do Safari.</li>
                <li>Deslize para baixo e selecione <strong>Adicionar ao ecrã principal</strong>.</li>
                <li>Confirme tocando em <strong>Adicionar</strong>.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-lg bg-[#111C2C] text-white py-2 text-sm font-medium"
              >
                Percebi
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
