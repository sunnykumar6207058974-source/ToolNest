"use client";
import Image from "next/image";
import { Download, Eye, FileText, ImageIcon, Trash2, Upload, X } from "lucide-react";
import { PdfPreview } from "./OutputPreview";
import { useEffect, useRef, useState } from "react";
import { API_BASE, apiFetch } from "@/lib/api";
import { inlineBytes, savePrivateFile } from "@/lib/privateUpload";

export function usePrivateSave(owner?: string) {
  const [message, setMessage] = useState("");
  const latestSave = useRef(0);
  async function save(blob: Blob, name: string) {
    if (!owner) return;
    const request = ++latestSave.current;
    setMessage("Saving " + name + " privately…");
    try {
      const result = await savePrivateFile(owner, name, blob, percent => {
        if (request === latestSave.current) setMessage(percent >= 100
          ? "Verifying " + name + "…"
          : "Saving " + name + " privately… " + percent + "%");
      });
      if (request !== latestSave.current) return;
      setMessage(name + " saved privately to your dashboard.");
      return { id: result.id, name, size: blob.size };
    } catch (error) {
      if (request !== latestSave.current) return;
      const detail = error instanceof Error ? error.message : "Try again.";
      setMessage(name + " could not be saved. " + detail);
    }
  }
  return { save, message };
}

type SavedFile = { id: string; name: string; size?: number };

const action = "inline-flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-xs font-medium transition-colors";
const fileUrl = (file: SavedFile) => API_BASE + "/api/files/" + file.id;
const isImage = (file: SavedFile) => /\.(png|jpe?g|webp)$/i.test(file.name);

export function PrivateFiles({ owner }: { owner: string }) {
  const { save, message } = usePrivateSave(owner);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function upload(file: File) {
    setBusy(true);
    try {
      const saved = await save(file, file.name);
      if (saved) setFiles(current => [saved, ...(current ?? [])]);
    } finally {
      setBusy(false);
    }
  }
  const [files, setFiles] = useState<SavedFile[] | null>(null);
  const [preview, setPreview] = useState<SavedFile | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    apiFetch<{ files: SavedFile[] }>("/api/files")
      .then((data) => {
        if (active) setFiles(data.files);
      })
      .catch(() => {
        if (active) setError("Could not load private files.");
      });
    return () => {
      active = false;
    };
  }, []);
  async function remove(id: string) {
    try {
      await apiFetch("/api/files/" + id, { method: "DELETE" });
      setFiles((current) => current && current.filter((file) => file.id !== id));
    } catch {
      setError("Could not delete the file.");
    }
  }
  return (
    <section className="space-y-3 rounded-2xl border border-[#B3AFA4]/60 bg-[#FAF9F6] p-4 sm:p-6">
      <h2 className="font-serif text-2xl text-[#0A0908]">My private files</h2>
      <p className="text-sm text-[#57524B]">
        Only you can see these files. Preview a file before downloading it.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input hidden type="file" ref={input} accept=".pdf,.jpg,.jpeg,.png,.webp"
          aria-label="Private file" onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void upload(file);
          }} />
        <button type="button" disabled={busy || files === null} onClick={() => input.current?.click()}
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#614035] px-4 text-sm font-medium text-white transition-colors hover:bg-[#462d25] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50">
          <Upload size={16} aria-hidden="true" />{busy ? "Uploading…" : "Upload file"}
        </button>
        <span className="text-xs text-[#57524B]">PDF, JPG, PNG or WebP · Up to 100 MB each</span>
      </div>
      {message && <p role="status" className="text-sm [overflow-wrap:anywhere]">{message}</p>}
      {error && (
        <p role="alert" className="text-sm text-[#9C1F12]">
          {error}
        </p>
      )}
      {!files ? (
        !error && <p role="status" className="text-sm text-ink-secondary">Loading files…</p>
      ) : files.length === 0 ? (
        <p className="rounded-xl border border-dashed border-muted/65 bg-surface p-4 text-sm text-ink-secondary">
          No saved files yet. Upload a file or choose Save to dashboard in PDF Maker.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {files.map((file) => (
            <article key={file.id} aria-label={file.name}
              className="flex min-w-0 flex-col justify-between rounded-2xl border border-muted/60 bg-surface p-3">
              <div className="flex items-center gap-3 px-1 pb-3 pt-1">
                {isImage(file) && (file.size ?? 0) > inlineBytes ? (
                  <ImageIcon className="shrink-0 text-brown" size={38} aria-hidden="true" />
                ) : isImage(file) ? (
                  <Image unoptimized width={64} height={64}
                    className="h-16 w-16 shrink-0 rounded-lg border border-muted/50 bg-white object-contain"
                    alt="" src={fileUrl(file) + "?preview=1"} />
                ) : (
                  <div aria-hidden="true" className="flex h-16 w-14 shrink-0 flex-col items-center justify-center gap-1 rounded-lg border border-muted/40 bg-white text-red">
                    <FileText size={26} strokeWidth={1.5} />
                    <span className="font-mono text-[10px] font-bold tracking-widest">PDF</span>
                  </div>
                )}
                <h3 className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]">{file.name}</h3>
              </div>
              <div className="grid grid-cols-3 gap-1.5 border-t border-muted/40 pt-3">
                <button type="button" aria-haspopup="dialog"
                  className={action + " bg-brown text-white hover:bg-[#462d25]"}
                  onClick={() => {
                    setPreview(file);
                    dialog.current?.showModal();
                  }}>
                  <Eye size={17} aria-hidden="true" /> Preview
                </button>
                <a href={fileUrl(file)} download={file.name} aria-label={"Download " + file.name}
                  className={action + " border border-muted/70 bg-white hover:border-brown hover:bg-background"}>
                  <Download size={17} aria-hidden="true" /> Download
                </a>
                <button type="button" aria-label={"Delete " + file.name}
                  className={action + " text-red hover:bg-red/10"}
                  onClick={() => {
                    if (window.confirm("Delete " + file.name + " from your private files?")) void remove(file.id);
                  }}>
                  <Trash2 size={17} aria-hidden="true" /> Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      <dialog ref={dialog} aria-label="Private file preview" onClose={() => setPreview(null)}
        className="m-auto max-h-[94dvh] w-[94vw] max-w-4xl overflow-auto rounded-2xl bg-surface-raised p-4 backdrop:bg-black/60">
        <div className="flex items-center justify-between gap-3">
          <h3 className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]">{preview?.name}</h3>
          <button type="button" aria-label="Close preview" onClick={() => dialog.current?.close()}
            className="shrink-0 rounded-full border border-muted p-2 hover:bg-background">
            <X size={20} />
          </button>
        </div>
        {preview && <>
          {isImage(preview) ? (
            <Image unoptimized width={1200} height={900} alt={preview.name}
              className="mx-auto my-4 h-auto max-h-[65dvh] w-auto object-contain"
              src={fileUrl(preview) + "?preview=1"} />
          ) : (
            <PdfPreview key={preview.id} url={fileUrl(preview)} />
          )}
          <a href={fileUrl(preview)} download={preview.name}
            className="inline-flex items-center gap-2 rounded-full bg-brown px-5 py-3 text-sm font-medium text-white hover:bg-[#462d25]">
            <Download size={16} aria-hidden="true" /> Download
          </a>
        </>}
      </dialog>
    </section>
  );
}
