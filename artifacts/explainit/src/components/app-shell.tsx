import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { ChevronDown, LogOut, Menu, Plus, X } from "lucide-react";
import { APP_NAME, LogoMark } from "@/components/brand";
import { useAppAuth, useAppUser } from "@/lib/auth";
import { basePath } from "@/lib/explain";

const main = [
  { href: "/explore", label: "Library" },
  { href: "/record", label: "My practice" },
];
const more = [
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/contributions", label: "My contributions" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const { signOut, isReviewer } = useAppAuth();
  const { user } = useAppUser();
  const [open, setOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const name = user?.firstName || user?.username || user?.primaryEmailAddress?.emailAddress || "You";
  // The practice workspace uses the full width and manages its own scrolling columns.
  const workspace = location.startsWith("/practice/");
  const active = (href: string) => location === href || location.startsWith(href + "/");
  const link = (n: { href: string; label: string }, onClick?: () => void) => (
    <Link key={n.href} href={n.href} onClick={onClick} data-testid={`link-nav-${n.href.slice(1)}`} aria-current={active(n.href) ? "page" : undefined}
      className={`rounded-md px-2.5 py-1.5 text-sm font-medium ${active(n.href) ? "text-primary underline decoration-2 underline-offset-8" : "text-foreground/80 hover:text-foreground"}`}>{n.label}</Link>
  );
  useEffect(() => { setOpen(false); setMoreOpen(false); }, [location]);
  useEffect(() => {
    if (!moreOpen) return;
    const close = (e: MouseEvent | KeyboardEvent) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !moreRef.current?.contains(e.target as Node)) setMoreOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [moreOpen]);

  return (
    <div className="min-h-[100dvh] bg-background">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-card focus:px-3 focus:py-2">Skip to content</a>
      <header className="sticky top-0 z-30 border-b border-[#E4DDD0] bg-white/95 backdrop-blur">
        <div className={`mx-auto flex h-14 items-center gap-2 px-4 ${workspace ? "" : "max-w-6xl"}`}>
          <Link href="/home" data-testid="link-home" aria-label={`${APP_NAME} home`} className="flex items-center gap-2"><LogoMark className="h-7 w-7" /><span className="font-display text-lg font-extrabold text-[#171B2C]">{APP_NAME}</span></Link>
          <nav aria-label="Main" className="ml-4 hidden items-center gap-1 md:flex">
            {main.map((n) => link(n))}
            <div className="relative" ref={moreRef}>
              <button type="button" aria-expanded={moreOpen} aria-controls="nav-more" onClick={() => setMoreOpen(!moreOpen)} data-testid="button-nav-more"
                className="flex items-center gap-1 rounded-md px-2.5 py-1.5 text-sm font-medium text-foreground/80 hover:text-foreground">Community<ChevronDown className="h-3.5 w-3.5" aria-hidden /></button>
              {moreOpen && <div id="nav-more" className="absolute left-0 top-full mt-1 flex w-48 flex-col rounded-lg border border-[#E4DDD0] bg-white p-1 shadow-sm">{more.map((n) => link(n))}</div>}
            </div>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {isReviewer && (
              <span className="hidden rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-primary lg:inline-flex" title="Private reviewer workspace">
                Reviewer
              </span>
            )}
            <Link href="/submit" data-testid="link-nav-submit" className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90"><Plus className="h-4 w-4" aria-hidden />New problem</Link>
            <button type="button" data-testid="button-sign-out" title={`Signed in as ${name}`} onClick={() => void signOut({ redirectUrl: basePath || "/" })}
              className="hidden h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-foreground/80 hover:bg-secondary md:flex"><LogOut className="h-4 w-4" aria-hidden />Sign out</button>
            <button type="button" className="rounded-lg border p-1.5 md:hidden" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen(!open)} data-testid="button-menu">
              {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
        {open && (
          <nav aria-label="Mobile" className="flex flex-col gap-1 border-t px-4 py-3 md:hidden">
            {[...main, ...more].map((n) => link(n, () => setOpen(false)))}
            <button type="button" onClick={() => void signOut({ redirectUrl: basePath || "/" })} className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm font-medium"><LogOut className="h-4 w-4" aria-hidden />Sign out</button>
          </nav>
        )}
      </header>
      <main id="main" className={workspace ? "" : "mx-auto max-w-6xl px-4 py-8 md:py-10"}>{children}</main>
    </div>
  );
}
