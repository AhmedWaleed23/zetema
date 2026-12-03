import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  requestImageUpload, transcribeImage, confirmProblem, generateSolution,
  getListProblemsQueryKey, getGetContributionsQueryKey, type Submission,
} from "@workspace/api-client-react";
import { AlertTriangle, Check, Eye, FileImage, ImagePlus, Loader2, Lock, PencilLine, ScanText, Sparkles, Type, X } from "lucide-react";
import { useAiStatus } from "@/components/ai-status";
import { ProblemText } from "@/components/workspace/problem-text";
import { useAppUser } from "@/lib/auth";
import { errMessage, errStatus, invalidateAll } from "@/lib/explain";
import { PdfIntake, PDF_MAX_BYTES, PDF_MAX_PAGES } from "@/components/pdf-intake";

const MAX_BYTES = 5 * 1024 * 1024;
const STORE = "explainit:submit";
export const PREFILL_KEY = "explainit:prefill";

type Saved = { text: string; submission: Submission | null };
// Tab-scoped sessionStorage keyed by account: never shared localStorage, never across users.
function load(store: string): Saved {
  try { const v = sessionStorage.getItem(store); if (v) return JSON.parse(v) as Saved; } catch { /* ignore */ }
  return { text: "", submission: null };
}

function StepDot({ n, label, state }: { n: number; label: string; state: "done" | "active" | "todo" }) {
  return (
    <li className="flex items-center gap-2" aria-current={state === "active" ? "step" : undefined}>
      <span className={`flex h-7 w-7 items-center justify-center rounded-full font-mono text-xs font-semibold ${state === "done" ? "bg-[hsl(var(--success))] text-primary-foreground" : state === "active" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
        {state === "done" ? <Check className="h-3.5 w-3.5" aria-hidden /> : n}
      </span>
      <span className={`text-sm ${state === "todo" ? "text-muted-foreground" : "font-semibold"}`}>{label}</span>
    </li>
  );
}

export default function SubmitPage() {
  const [, setLocation] = useLocation();
  const qc = useQueryClient();
  const ai = useAiStatus();
  const { user } = useAppUser();
  const store = `${STORE}:${user?.id ?? "anon"}`;
  const initial = useRef(load(store)).current;
  const [text, setText] = useState(() => {
    const pre = sessionStorage.getItem(PREFILL_KEY);
    if (pre) { sessionStorage.removeItem(PREFILL_KEY); return pre; }
    return initial.text;
  });
  const [submission, setSubmission] = useState<Submission | null>(initial.submission);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [uploadId, setUploadId] = useState<string | null>(null);
  const [ambiguities, setAmbiguities] = useState<string[]>([]);
    const [fileErr, setFileErr] = useState<string | null>(null);
  const [pdf, setPdf] = useState<File | null>(null);
  const [pdfNote, setPdfNote] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<"edit" | "preview">("edit");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { sessionStorage.setItem(store, JSON.stringify({ text, submission })); }, [store, text, submission]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const stale = !!submission && submission.text !== text;

  const upload = useMutation({
    mutationFn: async (f: File) => {
      const res = await requestImageUpload({ size: f.size, contentType: f.type as "image/jpeg" | "image/png" });
      const put = await fetch(res.uploadURL, { method: "PUT", body: f, headers: { "Content-Type": f.type } });
      if (!put.ok) throw new Error(`Upload failed (${put.status}). Nothing was transcribed.`);
      return res.id;
    },
    onSuccess: (id) => setUploadId(id),
  });
  const transcribe = useMutation({
    mutationFn: (id: string) => transcribeImage(id),
    onSuccess: (t) => { setText(t.problem_text); setAmbiguities(t.ambiguities); setSubmission(null); },
  });
  // Opening the workspace confirms the wording shown in the box; the other route keeps the confirmed text for a worked solution.
  const confirm = useMutation({
    mutationFn: (_next: "workspace" | "solution") => confirmProblem({ text: text.trim(), confirmed: true, ...(uploadId ? { uploadId } : {}) }),
    onSuccess: (s, next) => {
      if (next === "workspace") { sessionStorage.removeItem(store); setLocation(`/practice/submission/${s.id}`); }
      else { setSubmission(s); setText(s.text); }
    },
  });
  const generate = useMutation({
    mutationFn: (sid: string) => generateSolution(sid),
    onSuccess: (p) => {
      sessionStorage.removeItem(store);
      invalidateAll(qc, [getListProblemsQueryKey(), getGetContributionsQueryKey()]);
      setLocation(`/problems/${p.id}`);
    },
  });

  const pick = (f: File | undefined) => {
    setFileErr(null);
    if (!f) return;
    if (f.type === "application/pdf") {
      if (f.size > PDF_MAX_BYTES) return setFileErr(`That PDF is ${(f.size / 1048576).toFixed(1)} MB. The limit is 10 MB. You can paste the question as text or upload a photo of it instead.`);
      removeImage(); setPdfNote(null);
      return setPdf(f);
    }
    if (f.type !== "image/jpeg" && f.type !== "image/png") return setFileErr("Only JPG or PNG images, or a PDF, are accepted.");
    if (f.size > MAX_BYTES) return setFileErr(`That image is ${(f.size / 1048576).toFixed(1)} MB. The limit is 5 MB.`);
    removeImage();
    setFile(f); setPreview(URL.createObjectURL(f));
    upload.mutate(f);
  };
  const removeImage = () => {
    setFile(null); setPreview(null); setUploadId(null); setAmbiguities([]);
    upload.reset(); transcribe.reset();
    if (inputRef.current) inputRef.current.value = "";
  };

  const len = text.trim().length;
  const aiOn = !!ai.data?.aiEnabled;
  const step = submission && !stale ? 3 : len > 0 ? 2 : 1;
  const busy = upload.isPending || transcribe.isPending || confirm.isPending || generate.isPending;

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <header className="rise">
        <h1 className="font-display text-3xl font-extrabold">Bring a problem from class</h1>
        <p className="mt-2 flex items-center gap-1.5 text-muted-foreground"><Lock className="h-4 w-4" aria-hidden />Private to you.</p>
        <ol className="mt-5 flex flex-wrap gap-x-6 gap-y-2" aria-label="Progress">
          <StepDot n={1} label="Photo, PDF or text" state={step > 1 ? "done" : "active"} />
          <StepDot n={2} label="Check the wording" state={step > 2 ? "done" : step === 2 ? "active" : "todo"} />
          <StepDot n={3} label="Open your workspace" state={step === 3 ? "active" : "todo"} />
        </ol>
      </header>

      <section aria-labelledby="photo-h" className="rounded-3xl border bg-card p-5 md:p-6">
        <h2 id="photo-h" className="font-display flex items-center gap-2 text-lg font-bold"><FileImage className="h-5 w-5 text-primary" aria-hidden />Photo or PDF (optional)</h2>
        <p className="mt-1 text-sm text-muted-foreground">One JPG or PNG up to 5 MB, or one page of a PDF. You will check and edit the wording before anything else happens.</p>
        {!file ? (
          pdf ? (
            <PdfIntake file={pdf} disabled={busy} onRemove={() => { setPdf(null); if (inputRef.current) inputRef.current.value = ""; }}
              onText={(pageText, page) => { setText(pageText); setSubmission(null); setAmbiguities([]); setPdf(null); setPdfNote(`Copied from page ${page} of ${pdf.name}. Edit it down to the one question you want and check it before confirming.`); }}
              onImage={(image) => { setPdf(null); pick(image); }} />
          ) :
          <label onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}
            className="paper-dots mt-4 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-8 text-center hover:border-primary/50 focus-within:border-primary">
            <ImagePlus className="h-8 w-8 text-primary" aria-hidden />
            <span className="font-semibold">Drop an image or PDF, or choose a file</span>
            <span className="text-xs text-muted-foreground">JPG or PNG up to 5 MB · PDF up to 10 MB and {PDF_MAX_PAGES} pages</span>
            <input ref={inputRef} type="file" accept="image/jpeg,image/png,application/pdf" className="sr-only" data-testid="input-image" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
        ) : (
          <div className="mt-4 flex flex-col gap-4 sm:flex-row">
            {preview && <img src={preview} alt="Selected problem photo" className="h-40 w-full rounded-2xl border object-cover sm:w-48" />}
            <div className="flex-1 space-y-2 text-sm">
              <p className="font-semibold break-all">{file.name}</p>
              <p className="text-muted-foreground">{(file.size / 1048576).toFixed(2)} MB</p>
              {upload.isPending && <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Uploading privately...</p>}
              {upload.isError && <p role="alert" className="text-destructive">{errMessage(upload.error, upload.error instanceof Error ? upload.error.message : "Upload failed.")} <button type="button" className="font-semibold underline" onClick={() => upload.mutate(file)}>Retry upload</button></p>}
              {uploadId && <p className="text-success">Uploaded. Transcription runs only when you ask.</p>}
              <div className="flex flex-wrap gap-2 pt-1">
                <button type="button" disabled={!uploadId || transcribe.isPending || !aiOn} onClick={() => uploadId && transcribe.mutate(uploadId)} data-testid="button-transcribe"
                  className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
                  {transcribe.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ScanText className="h-4 w-4" aria-hidden />}{transcribe.isPending ? "Reading image..." : transcribe.isSuccess ? "Transcribe again" : "Transcribe image"}
                </button>
                <button type="button" onClick={removeImage} disabled={busy} data-testid="button-remove-image" className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-50"><X className="h-4 w-4" aria-hidden />Remove image</button>
              </div>
              {transcribe.isError && <p role="alert" className="rounded-xl border border-warn bg-warn-soft p-3 text-warn">{errMessage(transcribe.error, "Transcription failed.")} You can type the problem below instead.</p>}
            </div>
          </div>
        )}
        {fileErr && <p role="alert" className="mt-3 text-sm text-destructive" data-testid="text-file-error">{fileErr}</p>}
      </section>

      <section aria-labelledby="text-h" className="rounded-3xl border border-[#E4DDD0] bg-card p-5 shadow-xs md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="text-h" className="font-display flex items-center gap-2 text-lg font-bold"><Type className="h-5 w-5 text-primary" aria-hidden />{uploadId ? "Check the transcription" : "Problem text"}</h2>
          <div className="inline-flex rounded-full border border-[#E4DDD0] bg-[#F8F5EE] p-0.5 text-xs font-semibold" role="group" aria-label="Problem text view">
            <button
              type="button"
              onClick={() => setPreviewMode("edit")}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 transition ${previewMode === "edit" ? "bg-white text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}
              data-testid="button-mode-edit"
            >
              <PencilLine className="h-3.5 w-3.5" aria-hidden />
              Edit
            </button>
            <button
              type="button"
              disabled={!len}
              onClick={() => setPreviewMode("preview")}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 transition disabled:opacity-45 ${previewMode === "preview" ? "bg-white text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}
              data-testid="button-mode-preview"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden />
              Formatted preview
            </button>
          </div>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">Edit anything that is wrong. This exact wording is what gets solved.</p>
        {pdfNote && <p className="mt-3 rounded-xl border bg-secondary/60 p-3 text-sm" data-testid="text-pdf-note">{pdfNote}</p>}
        {ambiguities.length > 0 && (
          <div className="mt-3 rounded-xl border border-warn bg-warn-soft p-3 text-sm text-warn" data-testid="list-ambiguities">
            <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="h-4 w-4" aria-hidden />The reader was unsure about:</p>
            <ul className="mt-1 list-disc pl-5">{ambiguities.map((a, i) => <li key={i}>{a}</li>)}</ul>
          </div>
        )}
        <label htmlFor="problem-text" className="sr-only">Problem text</label>
        {previewMode === "preview" && len > 0 ? (
          <div className="mt-3 min-h-[14rem] rounded-2xl border border-[#E4DDD0] bg-[#FEFDFB] p-4" data-testid="preview-problem-text">
            <ProblemText text={text} maths={false} />
          </div>
        ) : (
          <textarea id="problem-text" data-testid="input-problem-text" value={text} maxLength={12000} rows={9} disabled={generate.isPending}
            onChange={(e) => { setText(e.target.value); }} spellCheck={false}
            placeholder="Type or paste the full problem, including any given values and what is asked."
            className="mt-3 w-full resize-y rounded-2xl border border-[#E4DDD0] bg-background/70 p-4 font-sans text-[0.98rem] leading-[1.72] tracking-[-0.005em] text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/10" />
        )}
        <div className="mt-1.5 flex justify-between text-xs text-muted-foreground"><span>{len < 10 ? "At least 10 characters" : ""}</span><span>{text.length.toLocaleString()} / 12,000</span></div>

        {(!submission || stale) && (
          <>
            {stale && <p className="mt-3 rounded-xl border border-warn bg-warn-soft p-3 text-sm text-warn">You edited the text after confirming. The new wording is used from here.</p>}
            <p className="mt-3 text-sm text-muted-foreground">Check that this is the one question you want, with its constraints and examples. You can still correct it inside the workspace.</p>
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3">
              <button type="button" disabled={len < 10 || busy} onClick={() => confirm.mutate("workspace")} data-testid="button-open-workspace"
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-50">
                {confirm.isPending && confirm.variables === "workspace" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <PencilLine className="h-4 w-4" aria-hidden />}Open workspace
              </button>
              <button type="button" disabled={len < 10 || busy} onClick={() => confirm.mutate("solution")} data-testid="button-confirm" className="text-sm font-semibold text-primary underline disabled:opacity-50">Get a worked solution instead</button>
            </div>
            {confirm.isError && <p role="alert" className="mt-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{errMessage(confirm.error, "Could not save the problem. Your text is still here.")}</p>}
          </>
        )}
      </section>

      {submission && !stale && (
        <section aria-labelledby="gen-h" className="rise rounded-3xl border bg-card p-5 md:p-6" data-testid="panel-generate">
          <h2 id="gen-h" className="font-display text-lg font-bold">Confirmed and saved privately</h2>
          {submission.duplicates.length > 0 && (
            <div className="mt-3 rounded-2xl border bg-secondary/60 p-4 text-sm">
              <p className="font-semibold">Exact matching problems already exist. You may not need a new solution.</p>
              <ul className="mt-2 space-y-1">{submission.duplicates.map((d) => <li key={d.id}><Link href={`/problems/${d.id}`} className="text-primary underline" data-testid={`link-duplicate-${d.id}`}>{d.title}</Link></li>)}</ul>
            </div>
          )}
          <div className="mt-3 rounded-2xl border-2 border-primary/25 bg-accent/40 p-4" data-testid="panel-practice-entry">
            <p className="font-semibold">Prefer to work on it yourself first?</p>
            <p className="mt-1 text-sm text-muted-foreground">The tutor opens this exact wording with no answer shown. You choose how much help to see.</p>
            <Link href={`/practice/submission/${submission.id}`} onClick={() => sessionStorage.removeItem(store)} data-testid="link-help-me"
              className="mt-3 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90"><PencilLine className="h-4 w-4" aria-hidden />Open workspace</Link>
          </div>
          <p className="mt-4 text-sm font-semibold">Or get the worked solution now</p>
          <p className="mt-1 text-sm text-muted-foreground">Generating calls the AI once. The result is labeled <span className="font-semibold text-warn">AI-generated draft</span>, separate from manually checked examples, and stays private until you share it.</p>
          {!aiOn && !ai.isLoading && <p className="mt-3 rounded-xl border border-warn bg-warn-soft p-3 text-sm text-warn">AI is currently unavailable{ai.data?.message ? `: ${ai.data.message}` : "."} Your confirmed problem is kept; come back to generate later.</p>}
          <button type="button" disabled={generate.isPending || !aiOn} onClick={() => generate.mutate(submission.id)} data-testid="button-generate"
            className="mt-4 inline-flex items-center gap-2 rounded-full border-2 border-primary px-5 py-2.5 text-sm font-semibold text-primary hover:bg-accent disabled:opacity-50">
            {generate.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />}{generate.isPending ? "Solving... this can take a minute" : generate.isError ? "Try generating again" : "Generate solution"}
          </button>
          {generate.isError && (
            <p role="alert" className="mt-3 rounded-xl border border-warn bg-warn-soft p-3 text-sm text-warn" data-testid="text-generate-error">
              {errStatus(generate.error) === 503 ? "The solver is unavailable right now. " : ""}{errMessage(generate.error, "Generation failed.")} Your confirmed problem is saved; retrying reuses it and will not create a duplicate.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
