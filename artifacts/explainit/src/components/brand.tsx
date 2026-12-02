/**
 * Central product brand identity for the web client.
 * If renaming the application later, update `APP_NAME` / `APP_TAGLINE` here
 * and the static document metadata in `artifacts/explainit/index.html`.
 */
export const APP_NAME = "Zetema";
export const APP_TAGLINE =
  "Python practice first. Understand it. Keep the idea yours.";

export function LogoMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <rect width="48" height="48" rx="13" fill="hsl(var(--primary))" />
      <path
        d="M14 15h19L15 33h11.5"
        fill="none"
        stroke="#fbf8f2"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="33.5" cy="33" r="3.2" fill="#86efac" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="font-display text-xl font-extrabold">{APP_NAME}</span>
    </span>
  );
}
