export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="stampede-logo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22d3ee" />
          <stop offset="0.55" stopColor="#a78bfa" />
          <stop offset="1" stopColor="#fb7185" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill="#0b0f19" />
      <rect x="1" y="1" width="62" height="62" rx="14" fill="none" stroke="url(#stampede-logo)" strokeOpacity="0.45" strokeWidth="2" />
      <path d="M15 18 L29 32 L15 46" fill="none" stroke="url(#stampede-logo)" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M30 18 L44 32 L30 46" fill="none" stroke="url(#stampede-logo)" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="51" cy="32" r="4.5" fill="#fb7185" />
    </svg>
  );
}
