// The mark: a stampede (two chevrons, the trailing one fading) running into the breaking point.
export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="15" fill="#5b5fe6" />
      <path d="M15 18 L29 32 L15 46" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M30 18 L44 32 L30 46" fill="none" stroke="#fff" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="51" cy="32" r="4.5" fill="#fff" />
    </svg>
  );
}
