"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { ChevronLeft, ChevronRight, Eye, X, ZoomIn, ZoomOut } from "lucide-react";

const control = "inline-flex min-h-10 min-w-10 items-center justify-center gap-2 rounded-full border border-[#B3AFA4] bg-white px-2 text-sm text-[#342B27] hover:bg-[#F2ECE0] disabled:opacity-40";

export function ImagePreview({ url, name }: { url: string; name: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={control} onClick={() => {
      setOpen(true);
      dialog.current?.showModal();
    }}>
      <Eye size={16} /> Preview image
    </button>
    <dialog ref={dialog} aria-label="Image preview" onClose={() => setOpen(false)}
      className="m-auto w-[94vw] max-w-5xl rounded-2xl bg-[#FAF9F6] p-4 backdrop:bg-black/65">
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="truncate text-sm">{name}</span>
        <button type="button" className={control} aria-label="Close preview" onClick={() => dialog.current?.close()}><X size={18} /></button>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- Local output URL. */}
      {open && <img src={url} alt={name} className="mx-auto max-h-[70dvh] object-contain" />}
      <a className="mt-4 inline-block rounded-full bg-[#614035] px-5 py-2 text-white" href={url} download={name}>Download image</a>
    </dialog>
  </>;
}

export function PdfPreview({ url, children }: { url: string; children?: React.ReactNode }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [number, setNumber] = useState(1);
  const [zoom, setZoom] = useState(false);
  const [failed, setFailed] = useState(false);
  const [rendered, setRendered] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let active = true;
    let task: ReturnType<typeof import("pdfjs-dist").getDocument> | undefined;
    async function load() {
      const pdfjs = await import("pdfjs-dist");
      if (!active) return;
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      task = pdfjs.getDocument({ url, useSystemFonts: true, withCredentials: !url.startsWith("blob:") });
      const document = await task.promise;
      if (active) setPdf(document);
    }
    load().catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      void task?.destroy();
    };
  }, [url]);

  useEffect(() => {
    if (!pdf) return;
    let active = true;
    let task: RenderTask | undefined;
    pdf.getPage(number).then(async page => {
      const surface = canvas.current;
      if (!active || !surface) return;
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: 1800 / Math.max(size.width, size.height) });
      surface.width = Math.ceil(viewport.width);
      surface.height = Math.ceil(viewport.height);
      task = page.render({ canvas: surface, viewport });
      await task.promise;
      page.cleanup();
      if (active) setRendered(number);
    }).catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      task?.cancel();
    };
  }, [pdf, number]);

  return <section aria-label="PDF preview" className="my-4 min-w-0 rounded-xl border border-[#B3AFA4]/60 bg-[#F2F0EB] p-3">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
      <strong>PDF preview</strong>
      {pdf && <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={control} aria-label="Previous page" disabled={number === 1} onClick={() => { setRendered(0); setNumber(number - 1); }}><ChevronLeft size={18} /></button>
        <span aria-live="polite">Page {number} of {pdf.numPages}</span>
        <button type="button" className={control} aria-label="Next page" disabled={number === pdf.numPages} onClick={() => { setRendered(0); setNumber(number + 1); }}><ChevronRight size={18} /></button>
        <button type="button" className={control} aria-label={zoom ? "Fit page" : "Zoom in"} onClick={() => setZoom(!zoom)}>
          {zoom ? <ZoomOut size={18} /> : <ZoomIn size={18} />}
        </button>
      </div>}
    </div>
    {failed ? <p>Preview unavailable. You can still download the PDF.</p> :
      <div className="max-h-[65dvh] overflow-auto">
        {rendered !== number && <p className="text-sm">Loading page…</p>}
        <canvas ref={canvas} aria-label={`PDF page ${number}`} hidden={rendered !== number}
          className={zoom ? "h-auto w-[200%] max-w-none" : "mx-auto h-auto max-h-[64dvh] max-w-full"} />
      </div>}
    {children && <div hidden={!failed && rendered !== number} className="mt-4">{children}</div>}
  </section>;
}
