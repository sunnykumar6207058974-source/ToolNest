"use client";

import { PdfPreview } from "./OutputPreview";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { RotateCw } from "lucide-react";
import { degrees, PDFDocument, PageSizes } from "pdf-lib";
import { useAuth } from "./AuthProvider";
import { usePrivateSave } from "./PrivateFiles";
import { normalizePdfFilename, reorderItems } from "@/lib/pdfMerge";

const button = "rounded-full border border-[#B3AFA4] px-4 py-2 text-sm hover:bg-[#F2ECE0] focus-visible:outline-2 disabled:opacity-40";
type PageImage = { file: File; id: string; rotation: number };

// Use the same optimized JPEG for the thumbnail and the PDF. Keep only
// one full-resolution decode active, including when Create is clicked early.
function createPhotoQueue() {
  const cache = new WeakMap<File, ReturnType<typeof preparePhoto>>();
  let tail = Promise.resolve();
  return (file: File) => {
    const existing = cache.get(file);
    if (existing) return existing;

    const photo = tail.then(() => preparePhoto(file));
    cache.set(file, photo);
    tail = photo.then(() => undefined, () => { cache.delete(file); });
    return photo;
  };
}

type GetPhoto = ReturnType<typeof createPhotoQueue>;

function Thumbnail({ file, getPhoto }: { file: File; getPhoto: GetPhoto }) {
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const element = image.current;
    if (!element) return;
    let active = true;
    let url: string | undefined;
    getPhoto(file).then(({ jpeg }) => {
      if (!active) return;
      url = URL.createObjectURL(jpeg);
      element.src = url;
    }).catch(() => {
      if (active) element.alt = "Preview unavailable";
    });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, getPhoto]);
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

async function encodePhoto(image: HTMLImageElement, scale: number) {
  // Limit the working surface to 150 dpi on A4, even for large phone scans.
  const rasterScale = Math.min(1, scale * 150 / 72);
  const width = Math.max(1, Math.round(image.naturalWidth * rasterScale));
  const height = Math.max(1, Math.round(image.naturalHeight * rasterScale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not prepare the image canvas.");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);
    image.removeAttribute("src");
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("JPEG encoding failed.")), "image/jpeg", 0.85));
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

async function preparePhoto(file: File) {
  const image = await loadPhoto(file).catch(() => {
    throw new Error("Could not read " + file.name + ". The photo may be damaged, unsupported, or too large for this device.");
  });
  const [short, long] = PageSizes.A4;
  const landscape = image.naturalWidth > image.naturalHeight;
  const pageWidth = landscape ? long : short;
  const pageHeight = landscape ? short : long;
  const scale = Math.min(pageWidth / image.naturalWidth, pageHeight / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  try {
    const jpeg = await encodePhoto(image, scale);
    return { jpeg, pageWidth, pageHeight, width, height };
  } catch {
    throw new Error("Could not convert " + file.name + ". Try a smaller image or fewer pages.");
  }
}

async function makePdf(pages: PageImage[], getPhoto: GetPhoto, onProgress: (message: string) => void) {
  const pdf = await PDFDocument.create();
  for (const [index, { file, rotation }] of pages.entries()) {
    onProgress(`Preparing photo ${index + 1} of ${pages.length}: ${file.name}`);
    const { jpeg, pageWidth, pageHeight, width, height } = await getPhoto(file);
    const sideways = rotation === 90 || rotation === 270;
    const page = pdf.addPage(sideways ? [pageHeight, pageWidth] : [pageWidth, pageHeight]);
    const embedded = await pdf.embedJpg(await jpeg.arrayBuffer());
    // PDF coordinates start at the bottom left. Rotate around the photo center.
    const angle = -rotation * Math.PI / 180;
    page.drawImage(embedded, {
      x: (page.getWidth() - width * Math.cos(angle) + height * Math.sin(angle)) / 2,
      y: (page.getHeight() - width * Math.sin(angle) - height * Math.cos(angle)) / 2,
      width,
      height,
      rotate: degrees(-rotation),
    });
  }
  onProgress(`Finishing PDF with ${pages.length} pages…`);
  const bytes = await pdf.save({ objectsPerTick: 200 });
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" });
}

type CreatedPdf = { url: string; name: string; blob: Blob };

function PdfActions({ result, owner }: { result: CreatedPdf; owner?: string }) {
  const { save, message } = usePrivateSave(owner);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");

  async function saveToDashboard() {
    if (status !== "idle") return;
    setStatus("saving");
    const saved = await save(result.blob, result.name);
    setStatus(saved ? "saved" : "idle");
  }

  return <>
    <div className="flex flex-wrap gap-3">
      <a className="rounded-full bg-[#614035] px-5 py-3 text-white" href={result.url} download={result.name}>
        Download PDF
      </a>
      {owner && (status === "saved" ? (
        <Link href="/dashboard" className={button}>View dashboard</Link>
      ) : (
        <button type="button" className={button} disabled={status === "saving"} onClick={saveToDashboard}>
          {status === "saving" ? "Saving…" : "Save to dashboard"}
        </button>
      ))}
    </div>
    {message && <p role="status" className="mt-3 break-words text-sm">{message}</p>}
  </>;
}

export function PdfMakerWorkbench() {
  const { user } = useAuth();
  const preview = useRef<HTMLDivElement>(null);
  const [getPhoto] = useState(createPhotoQueue);
  const [pages, setPages] = useState<PageImage[]>([]);
  const [name, setName] = useState("document.pdf");
  const [result, setResult] = useState<CreatedPdf | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  useEffect(() => {
    if (!result) return;
    preview.current?.focus();
    return () => URL.revokeObjectURL(result.url);
  }, [result]);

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
      const blob = await makePdf(pages, getPhoto, setProgress);
      const filename = normalizePdfFilename(name.trim() || "document");
      setResult({ blob, url: URL.createObjectURL(blob), name: filename });
      setProgress(`PDF ready: ${pages.length} pages.`);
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
          update([...pages, ...files.map(file => ({ file, id: crypto.randomUUID(), rotation: 0 }))]);
        }} />
      </label>
      <p className="text-sm">Combine photos of different sizes into one PDF. Large photos are optimized for A4 pages. There is no fixed input MB limit; the maximum batch depends on your device’s memory.</p>
      <ol className="space-y-2">{pages.map(({file,id,rotation}, i) => <li key={id} className="flex flex-wrap items-center gap-3 border-b border-[#B3AFA4]/50 py-2">
        <div style={{ transform: `rotate(${rotation}deg)` }}><Thumbnail file={file} getPhoto={getPhoto} /></div><span className="min-w-0 flex-1 break-all">{i+1}. {file.name}</span>
        <div className="flex flex-wrap gap-1">
          <button type="button" className={button + " inline-flex items-center gap-1.5"} aria-label={`Rotate page ${i + 1} clockwise`}
            onClick={() => update(pages.map(page => page.id === id ? { ...page, rotation: (rotation + 90) % 360 } : page))}>
            <RotateCw size={16} /> Rotate
          </button>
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
    {result && <div ref={preview} tabIndex={-1} className="scroll-mt-24 outline-none">
      <PdfPreview key={result.url} url={result.url}>
        <PdfActions key={user?.id} owner={user?.id} result={result} />
      </PdfPreview>
    </div>}
  </div>;
}
