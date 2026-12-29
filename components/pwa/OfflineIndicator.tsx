import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/usePWAInstall';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-16 left-1/2 -translate-x-1/2 z-50 inline-flex items-center gap-2 rounded-full bg-amber-600 text-white px-4 py-1.5 text-xs font-medium shadow-md"
    >
      <WifiOff className="w-3.5 h-3.5" />
      Sem ligação — operações financeiras e QR estão pausadas.
    </div>
  );
}
