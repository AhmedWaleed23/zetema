import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, FileText, Loader2, ScanText, X } from "lucide-react";
import { pageTextFromRuns, splitExercises, type TextRun } from "@/lib/pdf-text";

export const PDF_MAX_BYTES = 10 * 1024 * 1024;
export const PDF_MAX_PAGES = 30;
const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const FALLBACK = "You can paste the question as text below, or upload a photo or screenshot of it instead.";

type Doc = { numPages: number; getPage: (n: number) => Promise<any>; destroy: () => Promise<void> };

async function openPdf(file: File): Promise<Doc> {
  // Loaded on demand so the PDF reader is not part of the main bundle.
  const [pdfjs, worker] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const loaded = await task.promise;
  return { numPages: loaded.numPages, getPage: n => loaded.getPage(n), destroy: () => task.destroy() };
}
async function draw(page: any, canvas: HTMLCanvasElement, longestSide: number) {
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: longestSide / Math.max(base.width, base.height) });
  canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff"; context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: context, canvas, viewport }).promise;
}

// One page of a PDF becomes either editable text (when the page has a text layer) or a
// bounded image handed to the existing private image route (for scans).
export function PdfIntake({ file, disabled, onText, onImage, onRemove }: {
  file: File; disabled: boolean; onText: (text: string, page: number) => void; onImage: (image: File) => void; onRemove: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [doc, setDoc] = useState<Doc | null>(null);
  const [page, setPage] = useState(1);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [blocks, setBlocks] = useState<string[]>([]);
  const [chosen, setChosen] = useState<number | null>(null);
  const [imaging, setImaging] = useState(false);

  useEffect(() => {
    let active = true, opened: Doc | null = null;
    setState("loading"); setError(null); setDoc(null); setPage(1);
    openPdf(file).then(d => {
      opened = d;
      if (!active) { void d.destroy(); return; }
      if (d.numPages > PDF_MAX_PAGES) { setState("failed"); setError(`This PDF has ${d.numPages} pages. The limit is ${PDF_MAX_PAGES}. ${FALLBACK}`); return; }
      setDoc(d);
    }).catch(() => { if (active) { setState("failed"); setError(`This PDF could not be read. It may be damaged or password-protected. ${FALLBACK}`); } });
    return () => { active = false; void opened?.destroy(); };
  }, [file]);

  useEffect(() => {
    if (!doc) return;
    let active = true;
    setState("loading"); setBlocks([]); setChosen(null);
    (async () => {
      const p = await doc.getPage(page);
      if (canvasRef.current) await draw(p, canvasRef.current, 1800);
      const content = await p.getTextContent();
      const runs: TextRun[] = content.items.filter((i: any) => typeof i.str === "string")
        .map((i: any) => ({ str: i.str, x: i.transform[4], y: i.transform[5], width: i.width, height: i.height || Math.abs(i.transform[3]) }));
      if (!active) return;
      const extracted = pageTextFromRuns(runs);
      setText(extracted); setBlocks(splitExercises(extracted)); setState("ready");
    })().catch(() => { if (active) { setState("failed"); setError(`Page ${page} could not be displayed. ${FALLBACK}`); } });
    return () => { active = false; };
  }, [doc, page]);

  const asImage = async () => {
    if (!doc) return;
    setImaging(true); setError(null);
    try {
      const p = await doc.getPage(page);
      const canvas = document.createElement("canvas");
      // Shrink until the PNG fits the existing 5 MB image limit.
      for (const side of [2000, 1600, 1200, 900]) {
        await draw(p, canvas, side);
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
        if (blob && blob.size <= IMAGE_MAX_BYTES) { onImage(new File([blob], `${file.name.replace(/\.pdf$/i, "")}-page-${page}.png`, { type: "image/png" })); return; }
      }
      setError(`Page ${page} is too detailed to send as an image. ${FALLBACK}`);
    } catch { setError(`Page ${page} could not be turned into an image. ${FALLBACK}`); }
    finally { setImaging(false); }
  };
  const hasText = text.trim().length >= 20;
  const pick = chosen !== null ? blocks[chosen]! : text;
  const btn = "inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-50";

  return (
    <div className="mt-4 space-y-3" data-testid="panel-pdf">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="flex items-center gap-2 font-semibold break-all"><FileText className="h-4 w-4 text-primary" aria-hidden />{file.name}</p>
        <button type="button" onClick={onRemove} disabled={disabled} className={`${btn} border`} data-testid="button-remove-pdf"><X className="h-4 w-4" aria-hidden />Remove PDF</button>
      </div>
      {error && <p role="alert" className="flex gap-2 rounded-xl border border-warn bg-warn-soft p-3 text-sm text-warn" data-testid="text-pdf-error"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{error}</p>}
      {doc && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <button type="button" className={`${btn} border`} disabled={page <= 1 || state === "loading"} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" aria-hidden /></button>
            <label className="flex items-center gap-2">Page
              <input type="number" min={1} max={doc.numPages} value={page} data-testid="input-pdf-page" className="w-16 rounded-lg border bg-background p-1.5 text-center"
                onChange={(e) => { const n = Number(e.target.value); if (Number.isInteger(n) && n >= 1 && n <= doc.numPages) setPage(n); }} />
              of {doc.numPages}</label>
            <button type="button" className={`${btn} border`} disabled={page >= doc.numPages || state === "loading"} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" aria-hidden /></button>
            {state === "loading" && <span role="status" className="flex items-center gap-1.5 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Loading page</span>}
          </div>
          <div className="max-h-[34rem] overflow-auto rounded-xl border bg-white">
            <canvas ref={canvasRef} className="block h-auto w-full" aria-label={`Preview of page ${page}`} data-testid="canvas-pdf-preview" />
          </div>
          {state === "ready" && (
            <div className="space-y-3 rounded-xl border bg-background p-3 text-sm">
              {hasText ? <p>This page has selectable text. Using it needs no AI. Check symbols and indentation against the preview after it is copied in.</p>
                : <p data-testid="text-pdf-scan">This page has no selectable text, so it looks like a scan. It can be read as an image through the same private transcription as a photo.</p>}
              {blocks.length > 0 && (
                <fieldset data-testid="list-pdf-exercises">
                  <legend className="font-semibold">This page has more than one exercise. Choose the one you want.</legend>
                  <div className="mt-2 space-y-2">
                    {blocks.map((block, i) => (
                      <label key={i} className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2 ${chosen === i ? "border-primary bg-accent/50" : ""}`}>
                        <input type="radio" name="pdf-exercise" className="mt-1" checked={chosen === i} onChange={() => setChosen(i)} />
                        <span className="math-code line-clamp-3 whitespace-pre-wrap text-xs">{block}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              <div className="flex flex-wrap gap-2">
                {hasText && <button type="button" className={`${btn} bg-primary text-primary-foreground`} disabled={disabled || (blocks.length > 0 && chosen === null)} onClick={() => onText(pick, page)} data-testid="button-pdf-use-text">{blocks.length > 0 ? "Use the chosen exercise" : `Use the text of page ${page}`}</button>}
                <button type="button" className={`${btn} border`} disabled={disabled || imaging} onClick={asImage} data-testid="button-pdf-as-image">{imaging ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ScanText className="h-4 w-4" aria-hidden />}Read page {page} as an image</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
