import {useState} from 'react';
import {Download, Share, PlusSquare, X, CheckCircle2, Smartphone} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card';
}

export function PWAInstallButton({variant = 'compact'}: PWAInstallButtonProps) {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'card') {
      return (
        <div className="flex items-center gap-3 rounded-2xl bg-[#EEF7F9] px-4 py-3.5 text-sm text-[#0A5D6F]">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-[#0E7C94]" />
          <div>
            <p className="font-semibold">Application installée</p>
            <p className="text-xs text-[#3C6069]">
              nosyRide s’exécute actuellement en mode application autonome.
            </p>
          </div>
        </div>
      );
    }
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      {variant === 'compact' ? (
        <button
          type="button"
          onClick={handleAction}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0E7C94] px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#0A5D6F] active:scale-[0.98]"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Installer</span>
        </button>
      ) : (
        <div className="rounded-2xl border border-[#DCE6E9] bg-white p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EEF7F9] text-[#0E7C94]">
              <Smartphone className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-base font-semibold text-[#0F2027]">
                Installer nosyRide sur votre téléphone
              </h3>
              <p className="mt-1 text-sm text-[#51666F]">
                Accès instantané depuis l’écran d’accueil sur Android et iPhone, plein écran et fonctionne même avec un réseau instable.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleAction}
            className="mt-4 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#0E7C94] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0A5D6F] active:scale-[0.98]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>
              {isInstallable
                ? 'Installer l’application'
                : isIOS
                  ? 'Voir le guide d’installation iPhone'
                  : 'Comment installer sur mobile'}
            </span>
          </button>
        </div>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F2027]/45 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl bg-white p-6 pb-safe shadow-xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[#DCE6E9] sm:hidden" />
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3
                  id="pwa-guide-title"
                  className="font-display text-lg font-semibold text-[#0F2027]"
                >
                  Installer nosyRide
                </h3>
                <p className="mt-0.5 text-sm text-[#51666F]">
                  {isIOS
                    ? 'Sur iPhone / iPad avec Safari'
                    : 'Sur Android (Chrome) ou iPhone (Safari)'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Fermer le guide"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#51666F] transition-colors hover:bg-[#F4F7F8] hover:text-[#0F2027]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 space-y-4 text-sm text-[#243940]">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EEF7F9] text-[#0E7C94]">
                  <Share className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="font-semibold text-[#0F2027]">1. iPhone &amp; iPad (Safari)</p>
                  <p className="mt-0.5 text-[#51666F]">
                    Appuyez sur le bouton <strong className="text-[#0F2027]">Partager</strong> en bas de l’écran, puis choisissez <strong className="text-[#0F2027]">Sur l’écran d’accueil</strong>.
                  </p>
                </div>
              </div>

              <div className="h-px bg-[#ECF1F3]" />

              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F0F7F1] text-[#4E7A55]">
                  <PlusSquare className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="font-semibold text-[#0F2027]">2. Android (Chrome)</p>
                  <p className="mt-0.5 text-[#51666F]">
                    Ouvrez le menu <strong className="text-[#0F2027]">⋮</strong> du navigateur, puis appuyez sur <strong className="text-[#0F2027]">Installer l’application</strong> ou <strong className="text-[#0F2027]">Ajouter à l’écran d’accueil</strong>.
                  </p>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 min-h-[48px] w-full rounded-xl bg-[#0F2027] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1C323B]"
            >
              Compris
            </button>
          </div>
        </div>
      )}
    </>
  );
}
