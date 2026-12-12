"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "./AuthProvider";
import { usePrivateSave } from "./PrivateFiles";
import { normalizePdfFilename, reorderItems } from "@/lib/pdfMerge";

const button = "rounded-full border border-[#B3AFA4] px-4 py-2 text-sm hover:bg-[#F2ECE0] focus-visible:outline-2 disabled:opacity-40";
type PageImage = { file: File; id: string };

function Thumbnail({ file }: { file: File }) {
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const next = URL.createObjectURL(file);
    if (image.current) image.current.src = next;
    return () => URL.revokeObjectURL(next);
  }, [file]);
  // eslint-disable-next-line @next/next/no-img-element -- Local file preview.
  return <img ref={image} alt="" loading="lazy" className="h-14 w-14 rounded object-contain" />;
}

async function loadPhoto(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) {
      throw new Error("The image has no readable dimensions.");
    }
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function makePdf(pages: PageImage[], onProgress: (message: string) => void) {
  const { PDFDocument, PageSizes } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  for (const [index, { file }] of pages.entries()) {
    onProgress(`Preparing photo ${index + 1} of ${pages.length}: ${file.name}`);
    // Give the browser time to paint progress between pages.
    await new Promise(resolve => setTimeout(resolve, 0));
    let image: HTMLImageElement;
    try {
      image = await loadPhoto(file);
    } catch {
      throw new Error("Could not read " + file.name + ". The photo may be damaged, unsupported, or too large for this device.");
    }

    const landscape = image.naturalWidth > image.naturalHeight;
    const [short, long] = PageSizes.A4;
    const page = pdf.addPage(landscape ? [long, short] : [short, long]);
    const scale = Math.min(page.getWidth() / image.naturalWidth, page.getHeight() / image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    const canvas = document.createElement("canvas");
    // 150 dpi keeps multi-page PDFs practical on phones with limited memory.
    const rasterScale = Math.min(1, scale * 150 / 72);
    canvas.width = Math.max(1, Math.round(image.naturalWidth * rasterScale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * rasterScale));
    try {
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Could not prepare the image canvas.");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const jpeg = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Could not convert the image to JPEG.")), "image/jpeg", 0.85));
      const embedded = await pdf.embedJpg(await jpeg.arrayBuffer());
      page.drawImage(embedded, { x: (page.getWidth()-width)/2, y: (page.getHeight()-height)/2, width, height });
    } catch {
      throw new Error("Could not convert " + file.name + ". Try a smaller image or fewer pages.");
    } finally {
      image.removeAttribute("src");
      canvas.width = 0;
      canvas.height = 0;
    }
  }
  onProgress(`Finishing PDF with ${pages.length} pages…`);
  return new Blob([new Uint8Array(await pdf.save())], { type: "application/pdf" });
}

export function PdfMakerWorkbench() {
  const { user } = useAuth();
  const privateFiles = usePrivateSave(user?.id);
  const [pages, setPages] = useState<PageImage[]>([]);
  const [name, setName] = useState("document.pdf");
  const [result, setResult] = useState<{ url: string; name: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);

  function update(next: PageImage[]) {
    setPages(next);
    setResult(null);
    setError("");
    setProgress("");
  }
  async function generate() {
    setBusy(true);
    setResult(null);
    setError("");
    try {
      const blob = await makePdf(pages, setProgress);
      const filename = normalizePdfFilename(name.trim() || "document");
      setResult({ url: URL.createObjectURL(blob), name: filename });
      setProgress(`PDF ready: ${pages.length} pages.`);
      await privateFiles.save(blob, filename);
    } catch (e) { setProgress(""); setError(e instanceof Error ? e.message : "Could not create PDF."); }
    finally { setBusy(false); }
  }
  return <div className="mx-auto max-w-3xl space-y-4 rounded-2xl border border-[#B3AFA4] bg-[#FAF9F6] p-5 sm:p-8">
    <fieldset disabled={busy} className="min-w-0 space-y-5">
      <label className="block font-medium">Add JPG, PNG or WebP images
        <input className="mt-2 block max-w-full text-sm file:mr-3 file:rounded-full file:border file:px-4 file:py-2" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" multiple onChange={event => {
          const files = Array.from(event.target.files || []);
          event.target.value = "";
          if (!files.length) return;
          if (files.some(f => !/\.(jpe?g|png|webp)$/i.test(f.name) && !["image/jpeg","image/png","image/webp"].includes(f.type))) {
            setError("Choose JPG, PNG or WebP images. Convert other photo formats to one of these first."); return;
          }
          update([...pages, ...files.map(file => ({ file, id: crypto.randomUUID() }))]);
        }} />
      </label>
      <p className="text-sm">Combine photos of different sizes into one PDF. Large photos are optimized for A4 pages. There is no fixed input MB limit; the maximum batch depends on your device’s memory.</p>
      <ol className="space-y-2">{pages.map(({file,id}, i) => <li key={id} className="flex flex-wrap items-center gap-3 border-b border-[#B3AFA4]/50 py-2">
        {!busy && <Thumbnail file={file} />}<span className="min-w-0 flex-1 break-all">{i+1}. {file.name}</span>
        <div className="flex flex-wrap gap-1">
          <button className={button} disabled={!i} aria-label={"Move page "+(i+1)+" up"} onClick={() => update(reorderItems(pages,i,i-1))}>↑</button>
          <button className={button} disabled={i===pages.length-1} aria-label={"Move page "+(i+1)+" down"} onClick={() => update(reorderItems(pages,i,i+1))}>↓</button>
          <button className={button} aria-label={"Remove page "+(i+1)} onClick={() => update(pages.filter(p => p.id!==id))}>Remove</button>
        </div>
      </li>)}</ol>
      <label className="block text-sm">PDF filename<input className="mt-2 block w-full rounded-xl border border-[#B3AFA4] p-3" value={name} onChange={e=>{setName(e.target.value);setResult(null);setProgress("");}} /></label>
      <button disabled={!pages.length} className="rounded-full bg-[#614035] px-5 py-3 text-white hover:bg-[#462d25] disabled:opacity-40" onClick={generate}>{busy ? "Creating PDF…" : "Create PDF"}</button>
    </fieldset>
    {progress && <p role="status" className="break-words">{progress}</p>}
    {error && <p role="alert">{error}</p>}
    {result && <><a className="inline-block font-medium underline" href={result.url} download={result.name}>Download PDF</a><p role="status">{privateFiles.message}</p></>}
  </div>;
}
