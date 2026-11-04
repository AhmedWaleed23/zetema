import { useGetStatus, getGetStatusQueryKey } from "@workspace/api-client-react";
import { Cpu } from "lucide-react";

export function useAiStatus() {
  return useGetStatus({ query: { queryKey: getGetStatusQueryKey(), staleTime: 60_000 } });
}

export function AiStatusNote({ compact = false }: { compact?: boolean }) {
  const { data, isLoading, isError } = useAiStatus();
  if (isLoading) return <div className="h-5 w-48 animate-pulse rounded bg-muted" />;
  const on = !!data?.aiEnabled;
  return (
    <div data-testid="status-ai" className={`flex items-start gap-2 text-sm ${compact ? "" : "rounded-xl border bg-card p-3"}`}>
      <Cpu className={`mt-0.5 h-4 w-4 shrink-0 ${on ? "text-success" : "text-warn"}`} aria-hidden />
      <div>
        <span className="font-semibold">{isError ? "AI status unknown" : on ? "Free AI review configured" : "AI review unavailable"}</span>
        <span className="text-muted-foreground"> · Paid AI {data?.paidAiEnabled ? "enabled" : "disabled"}</span>
        {!compact && data?.message && <p className="mt-0.5 text-muted-foreground">{data.message}</p>}
      </div>
    </div>
  );
}
