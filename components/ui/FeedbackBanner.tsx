import { AlertCircle, CheckCircle2, X } from 'lucide-react';

interface FeedbackBannerProps {
  type: 'success' | 'error';
  message: string;
  onDismiss?: () => void;
}

export function FeedbackBanner({ type, message, onDismiss }: FeedbackBannerProps) {
  const isSuccess = type === 'success';
  return (
    <div
      role="status"
      className={`flex items-start justify-between gap-3 px-4 py-3 rounded-md border text-sm ${
        isSuccess
          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
          : 'bg-red-50 border-red-200 text-red-900'
      }`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        {isSuccess ? (
          <CheckCircle2 className="w-4 h-4 mt-0.5 text-emerald-700 shrink-0" />
        ) : (
          <AlertCircle className="w-4 h-4 mt-0.5 text-red-700 shrink-0" />
        )}
        <span className="leading-snug">{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dispensar mensagem"
          className="text-current/70 hover:text-current shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
