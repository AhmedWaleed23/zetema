import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ClerkProvider, useAuth as useClerkAuth, useClerk, useUser as useClerkUser } from "@clerk/react";
import { publishableKeyFromHost } from "@clerk/react/internal";
import { shadcn } from "@clerk/themes";
import { useLocation } from "wouter";
import { APP_NAME } from "@/components/brand";
import { basePath } from "@/lib/explain";

export type AppUser = {
  id: string;
  firstName?: string | null;
  username?: string | null;
  primaryEmailAddress?: { emailAddress: string } | null;
};

type ReviewerStatus = {
  enabled: boolean;
  clerkEnabled: boolean;
  active: boolean;
  userId: string | null;
  displayName: string | null;
};

type AppAuthContextValue = {
  isLoaded: boolean;
  isSignedIn: boolean;
  isReviewer: boolean;
  hasClerk: boolean;
  reviewerAccessEnabled: boolean;
  enteringReviewer: boolean;
  reviewerError: string | null;
  user: AppUser | null;
  enterReviewerMode: () => Promise<void>;
  signOut: (opts?: { redirectUrl?: string }) => Promise<void>;
};

const AppAuthContext = createContext<AppAuthContextValue | null>(null);

function resolveClerkKey(): string {
  const envKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY?.trim();
  if (envKey) {
    try {
      return publishableKeyFromHost(window.location.hostname, envKey) || envKey;
    } catch {
      return envKey;
    }
  }
  // Local e2e harness aliases @clerk/react/internal so publishableKeyFromHost returns "pk_test_harness".
  try {
    const probe = publishableKeyFromHost("", undefined);
    if (probe === "pk_test_harness") return probe;
  } catch {
    /* ignore */
  }
  return "";
}

export const clerkPubKey = resolveClerkKey();
export const hasClerk = Boolean(clerkPubKey);
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || "/"
    : path;
}

const ink = "hsl(230 28% 14%)";
const clerkAppearance = {
  theme: shadcn,
  cssLayerName: "clerk",
  options: {
    logoPlacement: "inside" as const,
    logoLinkUrl: basePath || "/",
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: "hsl(276 48% 34%)",
    colorForeground: ink,
    colorMutedForeground: "hsl(230 12% 40%)",
    colorDanger: "hsl(2 70% 48%)",
    colorBackground: "hsl(40 45% 99%)",
    colorInput: "hsl(40 38% 96%)",
    colorInputForeground: ink,
    colorNeutral: ink,
    fontFamily: "'DM Sans', sans-serif",
    borderRadius: "0.85rem",
  },
  elements: {
    rootBox: "w-full flex justify-center",
    cardBox: "bg-[hsl(40_45%_99%)] rounded-3xl w-[440px] max-w-full overflow-hidden border border-[hsl(36_22%_86%)] shadow-none",
    card: "!shadow-none !border-0 !bg-transparent !rounded-none",
    footer: "!shadow-none !border-0 !bg-transparent !rounded-none",
    headerTitle: "text-[hsl(230_28%_14%)] font-extrabold text-2xl",
    headerSubtitle: "text-[hsl(230_12%_40%)]",
    socialButtonsBlockButtonText: "text-[hsl(230_28%_14%)] font-medium",
    formFieldLabel: "text-[hsl(230_28%_14%)] font-medium",
    footerActionLink: "text-[hsl(276_48%_34%)] font-semibold",
    footerActionText: "text-[hsl(230_12%_40%)]",
    dividerText: "text-[hsl(230_12%_40%)]",
    identityPreviewEditButton: "text-[hsl(276_48%_34%)]",
    formFieldSuccessText: "text-[hsl(152_55%_30%)]",
    alertText: "text-[hsl(230_28%_14%)]",
    logoBox: "justify-center",
    logoImage: "h-11 w-11",
    socialButtonsBlockButton: "border border-[hsl(36_22%_86%)] bg-[hsl(40_38%_96%)] rounded-full",
    formButtonPrimary: "bg-[hsl(276_48%_34%)] text-[hsl(40_45%_98%)] rounded-full font-semibold",
    formFieldInput: "bg-[hsl(40_38%_96%)] border border-[hsl(36_20%_80%)] text-[hsl(230_28%_14%)] rounded-xl",
    footerAction: "justify-center",
    dividerLine: "bg-[hsl(36_22%_86%)]",
    alert: "border border-[hsl(36_22%_86%)] bg-[hsl(42_90%_92%)]",
    otpCodeFieldInput: "border border-[hsl(36_20%_80%)] text-[hsl(230_28%_14%)]",
    formFieldRow: "gap-2",
    main: "gap-5",
  },
};

function useReviewerState() {
  const qc = useQueryClient();
  const [, setLocation] = useLocation();
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState<ReviewerStatus>({
    enabled: false,
    clerkEnabled: hasClerk,
    active: false,
    userId: null,
    displayName: null,
  });
  const [entering, setEntering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${basePath}/api/reviewer/status`, { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ReviewerStatus | null) => {
        if (!cancelled && data) setStatus(data);
      })
      .catch(() => {
        /* ignore offline/status probe failure */
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const enterReviewerMode = useCallback(async () => {
    setEntering(true);
    setError(null);
    try {
      const res = await fetch(`${basePath}/api/reviewer/enter`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "Could not start reviewer workspace.");
      }
      qc.clear();
      setStatus((prev) => ({
        ...prev,
        enabled: true,
        active: true,
        userId: data.userId ?? prev.userId,
        displayName: data.displayName ?? "Reviewer",
      }));
      setLocation("/home");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start reviewer workspace.");
    } finally {
      setEntering(false);
    }
  }, [qc, setLocation]);

  const signOutReviewer = useCallback(
    async (redirectUrl?: string) => {
      await fetch(`${basePath}/api/reviewer/sign-out`, {
        method: "POST",
        credentials: "same-origin",
      }).catch(() => {
        /* ignore */
      });
      qc.clear();
      setStatus((prev) => ({ ...prev, active: false, userId: null, displayName: null }));
      window.location.assign(redirectUrl || basePath || "/");
    },
    [qc],
  );

  return { loaded, status, entering, error, enterReviewerMode, signOutReviewer };
}

function ClerkAuthBridge({ children }: { children: ReactNode }) {
  const clerkAuth = useClerkAuth();
  const { user: clerkUser } = useClerkUser();
  const { addListener, signOut: clerkSignOut } = useClerk();
  const qc = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);
  const reviewer = useReviewerState();

  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (prevUserIdRef.current !== undefined && prevUserIdRef.current !== userId) {
        qc.clear();
      }
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener, qc]);

  const isClerkSignedIn = Boolean(clerkAuth.isLoaded && clerkAuth.isSignedIn);
  const isReviewer = !isClerkSignedIn && reviewer.status.active;
  const isSignedIn = isClerkSignedIn || isReviewer;
  const isLoaded = Boolean(reviewer.loaded && (reviewer.status.active || clerkAuth.isLoaded));

  const user: AppUser | null = isClerkSignedIn && clerkUser
    ? {
        id: clerkUser.id,
        firstName: clerkUser.firstName,
        username: clerkUser.username,
        primaryEmailAddress: clerkUser.primaryEmailAddress
          ? { emailAddress: clerkUser.primaryEmailAddress.emailAddress }
          : null,
      }
    : isReviewer && reviewer.status.userId
      ? {
          id: reviewer.status.userId,
          firstName: reviewer.status.displayName || "Reviewer",
          username: "reviewer",
          primaryEmailAddress: null,
        }
      : null;

  const signOut = useCallback(
    async (opts?: { redirectUrl?: string }) => {
      const target = opts?.redirectUrl || basePath || "/";
      if (isClerkSignedIn) {
        if (reviewer.status.active) {
          await fetch(`${basePath}/api/reviewer/sign-out`, {
            method: "POST",
            credentials: "same-origin",
          }).catch(() => {});
        }
        await clerkSignOut({ redirectUrl: target });
        return;
      }
      await reviewer.signOutReviewer(target);
    },
    [clerkSignOut, isClerkSignedIn, reviewer],
  );

  return (
    <AppAuthContext.Provider
      value={{
        isLoaded,
        isSignedIn,
        isReviewer,
        hasClerk: true,
        reviewerAccessEnabled: reviewer.status.enabled,
        enteringReviewer: reviewer.entering,
        reviewerError: reviewer.error,
        user,
        enterReviewerMode: reviewer.enterReviewerMode,
        signOut,
      }}
    >
      {children}
    </AppAuthContext.Provider>
  );
}

function ReviewerOnlyAuthBridge({ children }: { children: ReactNode }) {
  const reviewer = useReviewerState();
  const isReviewer = reviewer.status.active;
  const user: AppUser | null =
    isReviewer && reviewer.status.userId
      ? {
          id: reviewer.status.userId,
          firstName: reviewer.status.displayName || "Reviewer",
          username: "reviewer",
          primaryEmailAddress: null,
        }
      : null;

  return (
    <AppAuthContext.Provider
      value={{
        isLoaded: reviewer.loaded,
        isSignedIn: isReviewer,
        isReviewer,
        hasClerk: false,
        reviewerAccessEnabled: reviewer.status.enabled,
        enteringReviewer: reviewer.entering,
        reviewerError: reviewer.error,
        user,
        enterReviewerMode: reviewer.enterReviewerMode,
        signOut: (opts) => reviewer.signOutReviewer(opts?.redirectUrl),
      }}
    >
      {children}
    </AppAuthContext.Provider>
  );
}

export function AppAuthProvider({ children }: { children: ReactNode }) {
  const [, setLocation] = useLocation();
  if (!hasClerk) {
    return <ReviewerOnlyAuthBridge>{children}</ReviewerOnlyAuthBridge>;
  }
  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      localization={{
        signIn: { start: { title: `Welcome back to ${APP_NAME}`, subtitle: "Sign in to keep practising" } },
        signUp: { start: { title: `Join ${APP_NAME}`, subtitle: "Understand it. Keep the idea yours." } },
      }}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <ClerkAuthBridge>{children}</ClerkAuthBridge>
    </ClerkProvider>
  );
}

export function useAppAuth(): AppAuthContextValue {
  const ctx = useContext(AppAuthContext);
  if (!ctx) throw new Error("useAppAuth must be used inside AppAuthProvider");
  return ctx;
}

export function useAppUser() {
  const { user, isLoaded, isSignedIn } = useAppAuth();
  return { user, isLoaded, isSignedIn };
}

export function AuthShow({ when, children }: { when: "signed-in" | "signed-out"; children: ReactNode }) {
  const { isLoaded, isSignedIn } = useAppAuth();
  if (!isLoaded) return null;
  return (when === "signed-in") === isSignedIn ? <>{children}</> : null;
}
