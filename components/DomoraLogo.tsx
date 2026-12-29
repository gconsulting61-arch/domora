interface DomoraLogoProps {
  variant?: 'light' | 'dark';
  compact?: boolean;
}

export function DomoraLogo({ variant = 'dark', compact = false }: DomoraLogoProps) {
  const textColor = variant === 'light' ? 'text-white' : 'text-[#111C2C]';
  const markBg = variant === 'light' ? '#C5A46D' : '#111C2C';
  const markFg = variant === 'light' ? '#111C2C' : '#C5A46D';
  const crown = variant === 'light' ? '#FFFFFF' : '#FFFFFF';

  return (
    <span className="inline-flex items-center gap-2.5 shrink-0 select-none">
      <svg
        width="30"
        height="30"
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="64" height="64" rx="12" fill={markBg} />
        <path
          d="M19 46V20H32.5C40.5081 20 46 25.3726 46 33C46 40.6274 40.5081 46 32.5 46H19ZM26.5 39H32C36.1421 39 38.5 36.6 38.5 33C38.5 29.4 36.1421 27 32 27H26.5V39Z"
          fill={markFg}
        />
        <rect x="26.5" y="13" width="12" height="3" rx="1" fill={crown} fillOpacity="0.82" />
      </svg>
      {!compact && (
        <span
          className={`font-display text-[17px] font-bold tracking-[0.14em] whitespace-nowrap shrink-0 ${textColor}`}
        >
          DOMORA
        </span>
      )}
    </span>
  );
}
