import {WifiOff} from 'lucide-react';
import {useOnlineStatus} from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 left-4 right-4 z-50 mx-auto flex max-w-sm items-center gap-2.5 rounded-xl bg-[#0F2027] px-4 py-3 text-xs font-medium text-white shadow-lg lg:bottom-6 lg:left-6 lg:right-auto"
    >
      <WifiOff className="h-4 w-4 shrink-0 text-[#E6B24C]" aria-hidden="true" />
      <span>Mode hors ligne — les données en cache restent accessibles.</span>
    </div>
  );
}
