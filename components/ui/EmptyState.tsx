import React from 'react';

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="bg-white border border-[#E2E6EC] rounded-lg px-6 py-14 text-center flex flex-col items-center">
      <div className="w-11 h-11 rounded-md bg-[#F4F5F7] text-[#26364B] flex items-center justify-center mb-4">
        {icon}
      </div>
      <h3 className="text-base font-semibold text-[#111C2C]">{title}</h3>
      <p className="text-sm text-[#5C6A7D] mt-1.5 max-w-md leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 px-4 py-2 text-sm font-medium bg-[#111C2C] text-white rounded-md hover:bg-[#26364B] transition-colors whitespace-nowrap"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
