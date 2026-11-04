import type { ExplanationState } from "@workspace/api-client-react";
import { stateMeta, toneClass } from "@/lib/explain";

export function StatePill({ state }: { state: ExplanationState }) {
  const m = stateMeta[state];
  return (
    <span data-testid={`status-state-${state}`} className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${toneClass[m.tone]}`}>
      {m.label}
    </span>
  );
}
