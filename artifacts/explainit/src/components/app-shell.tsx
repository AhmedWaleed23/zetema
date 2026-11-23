import { type ReactNode, useState } from "react";
import { Link, useLocation } from "wouter";
import { useClerk, useUser } from "@clerk/react";
import { Compass, NotebookPen, PenLine, Trophy, Upload, LogOut, Menu, X } from "lucide-react";
import { Wordmark } from "@/components/brand";
import { basePath } from "@/lib/explain";

const nav = [
  { href: "/explore", label: "Explore", icon: Compass },
  { href: "/submit", label: "Submit problem", icon: Upload },
  { href: "/leaderboard", label: "Leaderboard", icon: Trophy },
  { href: "/contributions", label: "My contributions", icon: PenLine },
  { href: "/record", label: "My practice", icon: NotebookPen },
];

export function AppShell({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const { signOut } = useClerk();
  const { user } = useUser();
  const [open, setOpen] = useState(false);
  const name = user?.firstName || user?.username || user?.primaryEmailAddress?.emailAddress || "You";
  const initials = name.slice(0, 2).toUpperCase();

  const links = (onClick?: () => void) =>
    nav.map((n) => {
      const active = location === n.href || location.startsWith(n.href + "/");
      return (
        <Link key={n.href} href={n.href} onClick={onClick} data-testid={`link-nav-${n.href.slice(1)}`}
          aria-current={active ? "page" : undefined}
          className={`flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-medium transition-colors ${active ? "bg-primary text-primary-foreground" : "text-foreground/75 hover:bg-secondary hover:text-foreground"}`}>
          <n.icon className="h-4 w-4" aria-hidden /> {n.label}
        </Link>
      );
    });

  return (
    <div className="min-h-[100dvh] bg-background">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-card focus:px-3 focus:py-2">Skip to content</a>
      <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4">
          <Link href="/explore" data-testid="link-home" aria-label="ExplainIt home"><Wordmark /></Link>
          <nav aria-label="Main" className="ml-4 hidden items-center gap-1 lg:flex">{links()}</nav>
          <div className="ml-auto flex items-center gap-2">
            <span title={name} className="hidden h-9 w-9 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-foreground sm:flex" data-testid="text-user-initials">{initials}</span>
            <button type="button" data-testid="button-sign-out" onClick={() => signOut({ redirectUrl: basePath || "/" })}
              className="hidden items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium hover:bg-secondary sm:flex">
              <LogOut className="h-4 w-4" aria-hidden /> Sign out
            </button>
            <button type="button" className="rounded-full border p-2 lg:hidden" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen(!open)} data-testid="button-menu">
              {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
        {open && (
          <nav aria-label="Mobile" className="flex flex-col gap-1 border-t px-4 py-3 lg:hidden">
            {links(() => setOpen(false))}
            <button type="button" onClick={() => signOut({ redirectUrl: basePath || "/" })} className="flex items-center gap-2 rounded-full px-3.5 py-2 text-left text-sm font-medium hover:bg-secondary">
              <LogOut className="h-4 w-4" aria-hidden /> Sign out
            </button>
          </nav>
        )}
      </header>
      <main id="main" className="mx-auto max-w-6xl px-4 py-8 md:py-10">{children}</main>
    </div>
  );
}
