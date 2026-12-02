/**
 * My Practice Timeline (`/record`)
 *
 * Pairs each original exercise with its generated follow-up (`ORIGINAL -> SOLO TRANSFER`) via
 * `parentSessionId`, summarizes verified first-attempt ratios and disclosed reasoning decisions,
 * and allows learners to trigger Pyodide re-execution disputes (`disputeLearningRecord`).
 */
import { useState } from "react";
import { Link } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  useGetLearningRecord,
  getGetLearningRecordQueryKey,
  disputeLearningRecord,
  type LearningRecordEntry,
} from "@workspace/api-client-react";
import { ArrowRight, Check, Info, Lock } from "lucide-react";
import { errMessage, formatDate } from "@/lib/explain";

const OBSERVATION_LABEL = {
  unconfirmed: "Open question",
  observed: "Observed on this attempt",
  recognized: "You found it",
  general: "Why this problem",
  alternative: "Different valid route",
  unaided: "Before any help",
  disputed: "You disagreed",
} as const;

type EntryCardProps = {
  entry: LearningRecordEntry;
  disputing: string | null;
  setDisputing: (id: string | null) => void;
  note: string;
  setNote: (text: string) => void;
  onDispute: (id: string) => void;
  disputePending: boolean;
  disputeError: unknown;
  isDisputeError: boolean;
  resetDispute: () => void;
};

function shortResult(result: string): string {
  const m = result.match(/(\d+)\s+of\s+(\d+)/i);
  if (m) return `${m[1]}/${m[2]}`;
  const allM = result.match(/matched all (\d+)/i);
  if (allM) return `${allM[1]}/${allM[1]}`;
  return result;
}

function formatHelpChip(help: string[]): string {
  return help
    .map((item) => (item === "a hint" ? "1 hint" : item))
    .join(", ");
}

function EntryCard({
  entry: e,
  disputing,
  setDisputing,
  note,
  setNote,
  onDispute,
  disputePending,
  disputeError,
  isDisputeError,
  resetDispute,
}: EntryCardProps) {
  const isFollowUp = e.kind === "followup";
  const unaidedWin =
    !!e.firstAttempt?.unaided &&
    (e.status === "completed" ||
      e.observations.some((o) => o.kind === "unaided"));
  const firstRatio = e.firstAttempt ? shortResult(e.firstAttempt.result) : null;

  return (
    <article
      data-testid={`record-entry-${e.kind}`}
      className={`flex flex-col justify-between rounded-2xl border border-[#E4DDD0] bg-white p-5 shadow-2xs ${
        isFollowUp && unaidedWin ? "border-l-4 border-l-[#1F7A52]" : ""
      }`}
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-bold uppercase tracking-wide ${
              isFollowUp
                ? "bg-[#E5F5EC] text-[#1F7A52]"
                : "bg-[#EFEAE0] text-[#525972]"
            }`}
          >
            {isFollowUp ? "SOLO TRANSFER" : "ORIGINAL"}
          </span>
          <span className="text-xs text-muted-foreground">
            {e.attempt > 1 ? `Attempt ${e.attempt} · ` : ""}
            {formatDate(e.startedAt)}
          </span>
        </div>

        <h2 className="font-display mt-2.5 text-lg font-bold leading-snug text-[#171B2C]">
          {e.task}
        </h2>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-semibold">
          {isFollowUp && unaidedWin ? (
            <>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#A8DFC4] bg-[#E5F5EC] px-2.5 py-0.5 text-[#1F7A52]">
                {firstRatio ? `${firstRatio} ` : ""}Unaided{" "}
                <Check className="h-3.5 w-3.5" aria-hidden />
              </span>
              <span className="text-muted-foreground font-medium">
                {e.help.length === 0
                  ? "First try · Zero hints"
                  : `Help later: ${e.help.join(", ")}`}
              </span>
            </>
          ) : (
            <>
              {firstRatio && (
                <span className="rounded-full border border-[#E4DDD0] bg-[#FAF8F3] px-2.5 py-0.5 text-[#171B2C]">
                  First try {firstRatio}
                </span>
              )}
              {e.status === "completed" && (
                <span className="rounded-full border border-[#E4DDD0] bg-[#FAF8F3] px-2.5 py-0.5 text-[#1F7A52]">
                  Solved
                </span>
              )}
              {e.status !== "completed" && (
                <span className="rounded-full border border-[#E4DDD0] bg-[#FAF8F3] px-2.5 py-0.5 text-muted-foreground">
                  In progress
                </span>
              )}
              <span
                className={`rounded-full border px-2.5 py-0.5 ${
                  e.help.length > 0
                    ? "border-[#FDE68A] bg-[#FEF3C7] text-[#B45309]"
                    : "border-[#E4DDD0] bg-[#FAF8F3] text-muted-foreground"
                }`}
              >
                {e.help.length > 0 ? formatHelpChip(e.help) : "No app help"}
              </span>
            </>
          )}
        </div>

        <details className="mt-3 rounded-xl border border-[#EFEAE0] bg-[#FAF8F3]/75 px-3 py-2 text-xs">
          <summary className="cursor-pointer font-semibold text-muted-foreground hover:text-foreground">
            Details &amp; evidence
          </summary>
          <div className="mt-2 space-y-2">
            {e.observation && (
              <p className="text-foreground" data-testid="record-observation">
                {e.observation}.
              </p>
            )}
            <p className="text-muted-foreground" data-testid="record-help">
              Help shown by this app:{" "}
              {e.help.length ? e.help.join("; ") : "none"}.
              {e.attempts > 0 ? ` Checked attempts: ${e.attempts}.` : ""}
            </p>
            {e.observations.length > 0 && (
              <ul className="space-y-1.5" data-testid="record-observations">
                {e.observations.map((o) => (
                  <li
                    key={o.kind + o.text}
                    className="rounded-lg border border-[#E4DDD0] bg-white px-2.5 py-1.5"
                    data-testid={`record-${o.kind}`}
                  >
                    <span className="mr-1.5 font-mono text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                      {OBSERVATION_LABEL[o.kind]}
                    </span>
                    {o.text}
                    {o.turnId && (
                      <>
                        {" "}
                        <Link
                          href={`/practice/${e.sessionId}#turn-${o.turnId}`}
                          className="font-semibold text-primary underline"
                        >
                          See where this comes from
                        </Link>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {e.notes.map((n) => (
              <p key={n} className="text-muted-foreground">
                {n}
              </p>
            ))}
          </div>
        </details>
      </div>

      <div className="mt-4">
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <Link
            href={`/practice/${e.sessionId}`}
            className={`inline-flex items-center gap-1 font-semibold ${
              isFollowUp && unaidedWin ? "text-[#1F7A52]" : "text-primary"
            } hover:underline`}
            data-testid="link-record-open"
          >
            {e.status === "completed"
              ? isFollowUp
                ? "Inspect runs"
                : "Open work"
              : "Resume"}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
          {e.observation && disputing !== e.sessionId && (
            <button
              type="button"
              className="text-xs text-muted-foreground underline hover:text-foreground"
              onClick={() => {
                setDisputing(e.sessionId);
                setNote("");
                resetDispute();
              }}
              data-testid="button-dispute"
            >
              This is not right
            </button>
          )}
        </div>

        {disputing === e.sessionId && (
          <form
            className="mt-3 space-y-2 border-t border-[#E4DDD0] pt-3"
            onSubmit={(ev) => {
              ev.preventDefault();
              onDispute(e.sessionId);
            }}
          >
            <label
              htmlFor={`dispute-${e.sessionId}`}
              className="text-xs font-semibold"
            >
              What is wrong with this entry?
            </label>
            <textarea
              id={`dispute-${e.sessionId}`}
              value={note}
              onChange={(ev) => setNote(ev.target.value)}
              rows={2}
              maxLength={500}
              className="w-full rounded-lg border border-[#E4DDD0] bg-[#FAF8F3] p-2.5 text-sm outline-none focus:border-primary"
              data-testid="input-dispute"
            />
            <p className="text-xs text-muted-foreground">
              Your note is kept beside the entry, and your saved work is run
              again against the checked inputs.
            </p>
            {isDisputeError && (
              <p role="alert" className="text-sm text-warn">
                {errMessage(disputeError, "Could not record that.")}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={disputePending || note.trim().length < 3}
                className="rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                data-testid="button-dispute-send"
              >
                {disputePending ? "Rechecking…" : "Record and recheck"}
              </button>
              <button
                type="button"
                className="rounded-lg border px-3.5 py-1.5 text-xs font-semibold"
                onClick={() => setDisputing(null)}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </article>
  );
}

export default function RecordPage() {
  const qc = useQueryClient();
  const { data, isLoading, isError, refetch } = useGetLearningRecord({
    query: {
      queryKey: getGetLearningRecordQueryKey(),
      refetchOnMount: "always",
    },
  });
  const [disputing, setDisputing] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const dispute = useMutation({
    mutationFn: (id: string) =>
      disputeLearningRecord(id, { note: note.trim() }),
    onSuccess: (record) => {
      qc.setQueryData(getGetLearningRecordQueryKey(), record);
      setDisputing(null);
      setNote("");
    },
  });

  const entries = data?.entries ?? [];
  const decisionMap = new Map<string, { label: string; solo: boolean }>();
  for (const e of entries) {
    const label = e.decision?.trim();
    if (!label) continue;
    const solo =
      !!e.firstAttempt?.unaided &&
      (e.status === "completed" ||
        e.observations.some((o) => o.kind === "unaided"));
    const key = label.toLowerCase();
    const existing = decisionMap.get(key);
    decisionMap.set(key, {
      label: existing?.label ?? label,
      solo: (existing?.solo ?? false) || solo,
    });
  }
  const decisionBadges = [...decisionMap.values()];

  const byId = new Map(entries.map((e) => [e.sessionId, e]));
  const childrenByParent = new Map<string, LearningRecordEntry[]>();
  for (const e of entries) {
    if (e.kind === "followup" && e.parentSessionId) {
      const list = childrenByParent.get(e.parentSessionId) ?? [];
      list.push(e);
      childrenByParent.set(e.parentSessionId, list);
    }
  }

  const rendered = new Set<string>();
  const rows: Array<
    | { kind: "pair"; original: LearningRecordEntry; followup: LearningRecordEntry }
    | { kind: "single"; entry: LearningRecordEntry }
  > = [];

  for (const e of entries) {
    if (rendered.has(e.sessionId)) continue;
    if (e.kind === "followup" && e.parentSessionId) {
      const parent = byId.get(e.parentSessionId);
      if (parent && !rendered.has(parent.sessionId)) {
        rendered.add(parent.sessionId);
        rendered.add(e.sessionId);
        rows.push({ kind: "pair", original: parent, followup: e });
        continue;
      }
    }
    if (e.kind === "original") {
      const child = (childrenByParent.get(e.sessionId) ?? []).find(
        (c) => !rendered.has(c.sessionId),
      );
      if (child) {
        rendered.add(e.sessionId);
        rendered.add(child.sessionId);
        rows.push({ kind: "pair", original: e, followup: child });
        continue;
      }
    }
    rendered.add(e.sessionId);
    rows.push({ kind: "single", entry: e });
  }

  const sharedCardProps = {
    disputing,
    setDisputing,
    note,
    setNote,
    onDispute: (id: string) => dispute.mutate(id),
    disputePending: dispute.isPending,
    disputeError: dispute.error,
    isDisputeError: dispute.isError,
    resetDispute: () => dispute.reset(),
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#171B2C]">
            My practice
          </h1>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E4DDD0] bg-[#EFEAE0] px-3 py-1 text-xs font-semibold text-[#525972]">
            <Lock className="h-3.5 w-3.5" aria-hidden />
            Private to you · Verified runs only
          </span>
        </div>
        {data?.note && (
          <details className="text-xs text-muted-foreground">
            <summary className="inline-flex cursor-pointer items-center gap-1 font-medium hover:text-foreground">
              <Info className="h-3.5 w-3.5" aria-hidden />
              How this is measured
            </summary>
            <p
              className="mt-1.5 max-w-3xl rounded-xl border border-[#E4DDD0] bg-white px-3.5 py-2.5 text-xs leading-relaxed"
              data-testid="record-note"
            >
              {data.note}
            </p>
          </details>
        )}
      </header>

      {isLoading ? (
        <div className="space-y-3" role="status" aria-label="Loading record">
          {[0, 1].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-muted" />
          ))}
        </div>
      ) : isError ? (
        <div
          role="alert"
          className="rounded-2xl border border-[#E4DDD0] bg-white p-8 text-center"
        >
          <p className="font-semibold">Could not load your record.</p>
          <button
            type="button"
            onClick={() => refetch()}
            className="mt-3 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
          >
            Try again
          </button>
        </div>
      ) : !entries.length ? (
        <div className="border-t pt-6" data-testid="record-empty">
          <p className="font-semibold">No practice yet.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            <Link href="/submit" className="font-semibold text-primary underline">
              Bring a problem
            </Link>{" "}
            or{" "}
            <Link href="/explore" className="font-semibold text-primary underline">
              browse the library
            </Link>
            .
          </p>
        </div>
      ) : (
        <>
          {decisionBadges.length > 0 && (
            <section aria-label="Decisions proven solo" className="space-y-2">
              <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#525972]">
                Decisions · Proven Solo
              </h2>
              <div className="flex flex-wrap gap-2">
                {decisionBadges.map((d) => (
                  <span
                    key={d.label}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                      d.solo
                        ? "border-[#A8DFC4] bg-[#E5F5EC] text-[#1F7A52]"
                        : "border-[#FDE68A] bg-[#FEF3C7] text-[#B45309]"
                    }`}
                  >
                    {d.solo && <Check className="h-3.5 w-3.5" aria-hidden />}
                    {d.solo ? d.label : `${d.label} · assisted`}
                  </span>
                ))}
              </div>
            </section>
          )}

          {data!.patterns.length > 0 && (
            <section
              aria-labelledby="patterns-h"
              className="space-y-2"
              data-testid="record-patterns"
            >
              <h2
                id="patterns-h"
                className="font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#525972]"
              >
                Across several problems
              </h2>
              <div className="space-y-2">
                {data!.patterns.map((p) => (
                  <details
                    key={p.statement}
                    className="rounded-xl border border-[#E4DDD0] bg-white px-4 py-3"
                  >
                    <summary className="cursor-pointer text-sm font-semibold text-[#171B2C]">
                      {p.statement}
                    </summary>
                    <ol className="mt-3 space-y-2.5 border-l-2 border-primary/30 pl-4">
                      {entries
                        .filter((e) => p.sessionIds.includes(e.sessionId))
                        .slice()
                        .reverse()
                        .map((e) => (
                          <li key={e.sessionId}>
                            <p className="text-xs text-muted-foreground">
                              {formatDate(e.startedAt)}
                            </p>
                            <Link
                              href={"/practice/" + e.sessionId}
                              className="text-sm font-semibold text-primary underline"
                            >
                              {e.task}
                            </Link>
                            {e.firstAttempt && (
                              <p className="text-xs text-muted-foreground">
                                First check{" "}
                                {e.firstAttempt.unaided
                                  ? "before help"
                                  : "after help"}{" "}
                                · {e.firstAttempt.result}
                              </p>
                            )}
                          </li>
                        ))}
                    </ol>
                  </details>
                ))}
              </div>
            </section>
          )}

          <div className="space-y-4">
            {rows.map((row) =>
              row.kind === "pair" ? (
                <div
                  key={`${row.original.sessionId}-${row.followup.sessionId}`}
                  className="grid grid-cols-1 items-stretch gap-3 lg:grid-cols-[1fr_auto_1fr]"
                >
                  <EntryCard entry={row.original} {...sharedCardProps} />
                  <div className="flex items-center justify-center">
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#E4DDD0] bg-[#F4EFE5] px-3 py-1 text-xs font-semibold text-[#525972]">
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                      Transfer
                    </span>
                  </div>
                  <EntryCard entry={row.followup} {...sharedCardProps} />
                </div>
              ) : (
                <div
                  key={row.entry.sessionId}
                  className="grid grid-cols-1 lg:grid-cols-2"
                >
                  <EntryCard entry={row.entry} {...sharedCardProps} />
                </div>
              ),
            )}
          </div>
        </>
      )}
    </div>
  );
}
