type AnalyzerMarkProps = { className?: string };

export default function AnalyzerMark({ className }: AnalyzerMarkProps) {
  return (
    <svg className={className} viewBox="0 0 400 400" fill="none" role="img" aria-label="Analyzer logo">
      <defs>
        <linearGradient id="analyzer-gold" x1="120" y1="52" x2="120" y2="323" gradientUnits="userSpaceOnUse">
          <stop stopColor="#B87918" />
          <stop offset=".48" stopColor="#FFD36A" />
          <stop offset="1" stopColor="#A96C12" />
        </linearGradient>
        <linearGradient id="analyzer-silver" x1="206" y1="52" x2="206" y2="323" gradientUnits="userSpaceOnUse">
          <stop stopColor="#777777" />
          <stop offset=".52" stopColor="#F3F0E8" />
          <stop offset="1" stopColor="#777777" />
        </linearGradient>
        <radialGradient id="analyzer-backdrop" cx="0" cy="0" r="1" gradientTransform="matrix(200 0 0 200 200 200)" gradientUnits="userSpaceOnUse">
          <stop stopColor="#171614" />
          <stop offset="1" stopColor="#080808" />
        </radialGradient>
      </defs>
      <rect width="400" height="400" rx="70" fill="url(#analyzer-backdrop)" />
      <path d="M94 104 119 112V198H214V227H119V259L94 270V104Z" fill="url(#analyzer-gold)" />
      <path d="M146 67 171 52V148H215V177H171V308L146 323V67Z" fill="url(#analyzer-silver)" />
      <path d="M215 52 240 67V148H268V177H240V308L215 323V52Z" fill="url(#analyzer-gold)" />
      <path d="M268 114 293 104V270L268 261V177H171V148H268V114Z" fill="url(#analyzer-silver)" />
    </svg>
  );
}
