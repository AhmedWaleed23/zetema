export function LogoMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <rect width="48" height="48" rx="13" fill="hsl(var(--primary))" />
      <path d="M13 15h14a8 8 0 0 1 0 16h-6l-6 5v-5h-2z" fill="none" stroke="#fbf8f2" strokeWidth="3" strokeLinejoin="round" />
      <path d="M19 23l3 3 6-6" fill="none" stroke="#86efac" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="font-display text-xl font-extrabold">ExplainIt</span>
    </span>
  );
}
