"use client";

import { PdfPreview } from "./OutputPreview";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  FileText,
  GripVertical,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { usePrivateSave } from "./PrivateFiles";
import { useAuth } from "@/components/AuthProvider";
import { recordToolHistorySafe } from "@/lib/workspaceApi";
import {
  MAX_FILE_SIZE_BYTES,
  MAX_TOTAL_SIZE_BYTES,
  formatBytes,
  inspectPdfFile,
  mergePdfFiles,
  normalizePdfFilename,
  renderPdfFirstPageThumbnail,
  reorderItems,
} from "@/lib/pdfMerge";

interface StagedPdfDocument {
  id: string;
  file: File;
  name: string;
  size: number;
  pageCount: number;
  thumbnailUrl: string | null;
  thumbnailPending: boolean;
}

interface CompletedMerge {
  url: string;
  filename: string;
  totalPages: number;
  sizeBytes: number;
}

export function PdfMergerWorkbench() {
  const { authenticated, user } = useAuth();
  const privateFiles = usePrivateSave(user?.id);
  const [documents, setDocuments] = useState<StagedPdfDocument[]>([]);
  const [outputName, setOutputName] = useState("toolnest-merged.pdf");
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [isInspecting, setIsInspecting] = useState(false);
  const [isMerging, setIsMerging] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [completedMerge, setCompletedMerge] = useState<CompletedMerge | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const revision = useRef(0);
  const activeMergeUrlRef = useRef<string | null>(null);

  const revokeActiveMergeUrl = useCallback(() => {
    revision.current++;
    if (activeMergeUrlRef.current) {
      URL.revokeObjectURL(activeMergeUrlRef.current);
      activeMergeUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      revokeActiveMergeUrl();
    };
  }, [revokeActiveMergeUrl]);

  const invalidateCompletedMerge = useCallback(() => {
    revokeActiveMergeUrl();
    setCompletedMerge(null);
  }, [revokeActiveMergeUrl]);

  const totalPages = useMemo(
    () => documents.reduce((sum, doc) => sum + doc.pageCount, 0),
    [documents]
  );

  const totalSourceBytes = useMemo(
    () => documents.reduce((sum, doc) => sum + doc.size, 0),
    [documents]
  );

  const addFiles = useCallback(
    async (incoming: FileList | File[]) => {
      const fileArray = Array.from(incoming);
      if (fileArray.length === 0) {
        return;
      }

      setIsInspecting(true);
      setErrors([]);
      invalidateCompletedMerge();

      const nextDocs: StagedPdfDocument[] = [];
      const nextErrors: string[] = [];
      let runningTotalBytes = documents.reduce((sum, doc) => sum + doc.size, 0);

      for (const file of fileArray) {
        if (runningTotalBytes + file.size > MAX_TOTAL_SIZE_BYTES) {
          nextErrors.push(
            `"${file.name}" would exceed the ${formatBytes(MAX_TOTAL_SIZE_BYTES)} combined browser limit.`
          );
          continue;
        }

        try {
          const inspected = await inspectPdfFile(file);
          const id = `${file.name}-${file.size}-${crypto.randomUUID()}`;
          runningTotalBytes += file.size;
          nextDocs.push({
            id,
            file,
            name: file.name,
            size: file.size,
            pageCount: inspected.pageCount,
            thumbnailUrl: null,
            thumbnailPending: true,
          });
        } catch (err) {
          nextErrors.push(
            err instanceof Error ? err.message : `Unable to load "${file.name}".`
          );
        }
      }

      if (nextDocs.length > 0) {
        setDocuments((prev) => [...prev, ...nextDocs]);

        for (const staged of nextDocs) {
          staged.file
            .arrayBuffer()
            .then((buffer) => renderPdfFirstPageThumbnail(buffer))
            .then((thumbUrl) => {
              setDocuments((prev) =>
                prev.map((item) =>
                  item.id === staged.id
                    ? { ...item, thumbnailUrl: thumbUrl, thumbnailPending: false }
                    : item
                )
              );
            })
            .catch(() => {
              setDocuments((prev) =>
                prev.map((item) =>
                  item.id === staged.id ? { ...item, thumbnailPending: false } : item
                )
              );
            });
        }
      }

      if (nextErrors.length > 0) {
        setErrors(nextErrors);
      }

      setIsInspecting(false);
    },
    [documents, invalidateCompletedMerge]
  );

  const handleFileInputChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    if (event.target.files) {
      await addFiles(event.target.files);
      event.target.value = "";
    }
  };

  const handleDropzoneDragEnter = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (!event.dataTransfer.types.includes("Files")) {
      return;
    }
    dragDepthRef.current += 1;
    setIsDraggingFiles(true);
  };

  const handleDropzoneDragOver = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };

  const handleDropzoneDragLeave = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingFiles(false);
    }
  };

  const handleDropzoneDrop = async (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = 0;
    setIsDraggingFiles(false);

    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      await addFiles(event.dataTransfer.files);
    }
  };

  const reorderDocuments = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= documents.length ||
      toIndex >= documents.length
    ) {
      return;
    }

    invalidateCompletedMerge();
    setDocuments((prev) => reorderItems(prev, fromIndex, toIndex));
  };

  const removeDocument = (id: string) => {
    invalidateCompletedMerge();
    setDocuments((prev) => prev.filter((item) => item.id !== id));
  };

  const clearAllDocuments = () => {
    invalidateCompletedMerge();
    setDocuments([]);
    setErrors([]);
  };

  const handleCardDragStart = (event: React.DragEvent, id: string) => {
    setDraggedId(id);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", id);
  };

  const handleCardDragOver = (event: React.DragEvent, targetId: string) => {
    if (!draggedId || draggedId === targetId) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDragOverId(targetId);
  };

  const handleCardDrop = (event: React.DragEvent, targetId: string) => {
    event.preventDefault();
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }

    const fromIndex = documents.findIndex((doc) => doc.id === draggedId);
    const toIndex = documents.findIndex((doc) => doc.id === targetId);
    if (fromIndex !== -1 && toIndex !== -1) {
      reorderDocuments(fromIndex, toIndex);
    }
    setDraggedId(null);
    setDragOverId(null);
  };

  const handleCardDragEnd = () => {
    setDraggedId(null);
    setDragOverId(null);
  };

  const handleMerge = async () => {
    if (documents.length < 2) {
      setErrors(["Select at least two valid PDF files to merge."]);
      return;
    }

    setErrors([]);
    setIsMerging(true);
    invalidateCompletedMerge();

    const currentRevision = revision.current;
    try {
      const result = await mergePdfFiles(documents);
      if (revision.current !== currentRevision) return;

      const filename = normalizePdfFilename(outputName);
      const url = URL.createObjectURL(result.blob);
      activeMergeUrlRef.current = url;
      setCompletedMerge({
        url,
        filename,
        totalPages: result.totalPages,
        sizeBytes: result.sizeBytes,
      });
      void privateFiles.save(result.blob, filename);

      if (authenticated) {
        void recordToolHistorySafe({
          toolId: "pdf-merger",
          action: "merge-pdf",
          itemCount: documents.length,
          summary: {
            totalPages: result.totalPages,
            totalInputBytes: documents.reduce((sum, doc) => sum + doc.size, 0),
            outputBytes: result.sizeBytes,
          },
        });
      }
    } catch (err) {
      if (revision.current !== currentRevision) return;
      setErrors([
        err instanceof Error
          ? err.message
          : "An unexpected error occurred while merging your PDFs.",
      ]);
    } finally {
      setIsMerging(false);
    }
  };

  return (
    <div className="space-y-6">
      {authenticated && <p role="status">{privateFiles.message || "Results save privately to your dashboard."}</p>}
      {/* Validation / Error Banner */}
      {errors.length > 0 ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-4 rounded-xl border border-[#9C1F12]/40 bg-[#9C1F12]/6 px-4 py-3.5 text-sm text-[#9C1F12]"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <ul className="space-y-1">
              {errors.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            onClick={() => setErrors([])}
            className="rounded p-1 text-[#9C1F12] transition-colors hover:bg-[#9C1F12]/10"
            aria-label="Dismiss error"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Main Bench: Dropzone + Staged Document Cards */}
        <div className="min-w-0 space-y-6 lg:col-span-8">
          {/* Drag-and-Drop Upload Area */}
          <div
            onDragEnter={handleDropzoneDragEnter}
            onDragOver={handleDropzoneDragOver}
            onDragLeave={handleDropzoneDragLeave}
            onDrop={handleDropzoneDrop}
            className={`rounded-2xl border-[1.5px] border-dashed transition-colors duration-150 ${
              isDraggingFiles
                ? "border-[#A56041] bg-[#EAE2D2]"
                : "border-[#B3AFA4] bg-[#FAF9F6] hover:border-[#614035]/65"
            } ${documents.length > 0 ? "px-5 py-5" : "px-6 py-12 sm:py-16"}`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              multiple
              onChange={handleFileInputChange}
              className="sr-only"
              aria-label="Browse PDF files to merge"
            />

            {documents.length === 0 ? (
              <div className="mx-auto flex max-w-md flex-col items-center text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#B3AFA4]/65 bg-[#F2ECE0] text-[#614035]">
                  {isInspecting ? (
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </div>
                <h2 className="mt-4 font-serif text-2xl font-normal tracking-[-0.02em] text-[#0A0908]">
                  {isDraggingFiles
                    ? "Release to add PDF files"
                    : "Drag & drop PDF files here"}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-[#57524B]">
                  Choose two or more PDFs to combine in any order.
                </p>

                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    disabled={isInspecting}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-full bg-[#0A0908] px-5 py-2.5 text-sm font-medium text-[#F4F4EF] transition-colors hover:bg-[#614035] disabled:opacity-60"
                  >
                    <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                    Browse Files
                  </button>
                </div>

                <p className="mt-5 font-mono text-[11px] text-[#5F778A]">
                  Accepted: PDF (.pdf) · Max {formatBytes(MAX_FILE_SIZE_BYTES)} per file
                  · {formatBytes(MAX_TOTAL_SIZE_BYTES)} total
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                <div className="flex items-center gap-3.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#B3AFA4]/60 bg-[#F2ECE0] text-[#614035]">
                    {isInspecting ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Upload className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    )}
                  </span>
                  <div>
                    <p className="text-sm font-medium text-[#0A0908]">
                      {isDraggingFiles
                        ? "Release to append PDFs"
                        : "Drag more PDF files here"}
                    </p>
                    <p className="font-mono text-[11px] text-[#5F778A]">
                      PDF only · Max {formatBytes(MAX_FILE_SIZE_BYTES)} per file ·{" "}
                      {formatBytes(MAX_TOTAL_SIZE_BYTES)} total
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isInspecting}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#B3AFA4]/75 bg-[#F2ECE0] px-4 py-2 text-xs font-medium text-[#0A0908] transition-colors hover:border-[#614035] hover:bg-[#FAF9F6]"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  Add More Files
                </button>
              </div>
            )}
          </div>

          {/* Staged PDF Files & Preview Thumbnails */}
          {documents.length > 0 ? (
            <section
              aria-label="Uploaded PDF files"
              className="rounded-2xl border border-[#B3AFA4]/60 bg-[#FAF9F6] p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#B3AFA4]/45 pb-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-sm font-semibold tracking-[-0.01em] text-[#0A0908]">
                    Uploaded Files
                  </h2>
                  <span className="rounded border border-[#5F778A]/30 bg-[#5F778A]/10 px-2 py-0.5 font-mono text-[11px] font-medium text-[#5F778A]">
                    {documents.length}{" "}
                    {documents.length === 1 ? "file" : "files"} · {totalPages}{" "}
                    {totalPages === 1 ? "page" : "pages"}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="hidden font-mono text-[11px] text-[#57524B] sm:inline">
                    Drag cards or use arrows to reorder
                  </span>
                  <button
                    type="button"
                    onClick={clearAllDocuments}
                    className="inline-flex items-center gap-1 rounded-full border border-[#B3AFA4]/65 bg-[#F2ECE0] px-3 py-1 text-xs font-medium text-[#57524B] transition-colors hover:border-[#9C1F12]/50 hover:text-[#9C1F12]"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    Clear All
                  </button>
                </div>
              </div>

              <ul className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {documents.map((doc, index) => {
                  const isDragged = draggedId === doc.id;
                  const isDragTarget = dragOverId === doc.id && draggedId !== doc.id;

                  return (
                    <li
                      key={doc.id}
                      draggable
                      onDragStart={(event) => handleCardDragStart(event, doc.id)}
                      onDragOver={(event) => handleCardDragOver(event, doc.id)}
                      onDrop={(event) => handleCardDrop(event, doc.id)}
                      onDragEnd={handleCardDragEnd}
                      className={`group flex min-w-0 flex-col justify-between rounded-xl border bg-[#F4F4EF] p-3.5 transition-all duration-150 ${
                        isDragTarget
                          ? "border-[#A56041] ring-2 ring-[#A56041]/25"
                          : "border-[#B3AFA4]/60 hover:border-[#614035]/60"
                      } ${isDragged ? "opacity-55" : "opacity-100"}`}
                    >
                      <div>
                        {/* Card Top Controls */}
                        <div className="flex items-center justify-between gap-2 pb-2.5">
                          <div className="flex cursor-grab items-center gap-1.5 text-[#57524B] active:cursor-grabbing">
                            <GripVertical
                              className="h-4 w-4 text-[#B3AFA4] group-hover:text-[#614035]"
                              aria-hidden="true"
                            />
                            <span className="rounded bg-[#614035]/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#614035]">
                              {String(index + 1).padStart(2, "0")}
                            </span>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={index === 0}
                              onClick={() => reorderDocuments(index, index - 1)}
                              aria-label={`Move ${doc.name} up`}
                              title="Move up"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#B3AFA4]/55 bg-[#FAF9F6] text-[#0A0908] transition-colors hover:border-[#614035]/60 disabled:cursor-not-allowed disabled:opacity-35"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={index === documents.length - 1}
                              onClick={() => reorderDocuments(index, index + 1)}
                              aria-label={`Move ${doc.name} down`}
                              title="Move down"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#B3AFA4]/55 bg-[#FAF9F6] text-[#0A0908] transition-colors hover:border-[#614035]/60 disabled:cursor-not-allowed disabled:opacity-35"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeDocument(doc.id)}
                              aria-label={`Remove ${doc.name}`}
                              title="Remove file"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#B3AFA4]/55 bg-[#FAF9F6] text-[#57524B] transition-colors hover:border-[#9C1F12]/50 hover:bg-[#9C1F12]/8 hover:text-[#9C1F12]"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Page 1 Preview Thumbnail */}
                        <div className="relative flex aspect-[3/4] items-center justify-center overflow-hidden rounded-lg border border-[#B3AFA4]/50 bg-[#F2ECE0] p-3">
                          <span className="absolute top-2 left-2 z-10 rounded bg-[#9C1F12] px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider text-[#F4F4EF] uppercase">
                            PDF
                          </span>
                          <span className="absolute right-2 bottom-2 z-10 rounded border border-[#B3AFA4]/60 bg-[#FAF9F6]/95 px-2 py-0.5 font-mono text-[10px] font-medium text-[#5F778A]">
                            {doc.pageCount} {doc.pageCount === 1 ? "page" : "pages"}
                          </span>

                          {doc.thumbnailUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={doc.thumbnailUrl}
                              alt={`First page preview of ${doc.name}`}
                              className="h-full w-full rounded-[3px] border border-[#B3AFA4]/45 bg-[#FAF9F6] object-contain shadow-[0_8px_18px_-12px_rgba(10,9,8,0.35)]"
                            />
                          ) : (
                            <div className="flex h-full w-full flex-col items-center justify-center rounded-[3px] border border-[#B3AFA4]/45 bg-[#FAF9F6] px-3 text-center">
                              {doc.thumbnailPending ? (
                                <Loader2
                                  className="h-5 w-5 animate-spin text-[#A56041]"
                                  aria-hidden="true"
                                />
                              ) : (
                                <FileText
                                  className="h-7 w-7 text-[#9C1F12]/80"
                                  strokeWidth={1.5}
                                  aria-hidden="true"
                                />
                              )}
                              <p className="mt-2 line-clamp-2 font-mono text-[10px] text-[#57524B]">
                                {doc.thumbnailPending ? "Rendering preview..." : doc.name}
                              </p>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* PDF Icon + Filename & Metadata */}
                      <div className="mt-3 flex items-start gap-2.5 border-t border-[#B3AFA4]/35 pt-2.5">
                        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded bg-[#9C1F12]/10 text-[#9C1F12]">
                          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p
                            title={doc.name}
                            className="truncate text-sm font-medium text-[#0A0908]"
                          >
                            {doc.name}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-[#57524B]">
                            {doc.pageCount}{" "}
                            {doc.pageCount === 1 ? "page" : "pages"} ·{" "}
                            {formatBytes(doc.size)}
                          </p>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </div>

        {/* Right Action Dock: Output Settings, Merge CTA & Result */}
        <aside className="min-w-0 space-y-5 lg:sticky lg:top-24 lg:col-span-4">
          <div className="rounded-2xl border border-[#B3AFA4]/65 bg-[#FAF9F6] p-6">
            <div className="flex items-center justify-between border-b border-[#B3AFA4]/45 pb-4">
              <div>
                <p className="font-mono text-[11px] font-medium tracking-[0.09em] text-[#5F778A] uppercase">
                  Merge Summary
                </p>
                <p className="mt-0.5 text-sm font-semibold text-[#0A0908]">
                  Output Configuration
                </p>
              </div>
              <span className="rounded border border-[#B3AFA4]/55 bg-[#F2ECE0] px-2 py-0.5 font-mono text-[11px] text-[#614035]">
                {documents.length} PDF
              </span>
            </div>

            <div className="mt-5">
              <label
                htmlFor="merged-filename"
                className="block text-xs font-medium text-[#0A0908]"
              >
                Merged filename
              </label>
              <input
                id="merged-filename"
                type="text"
                value={outputName}
                onChange={(event) => {
                  setOutputName(event.target.value);
                  if (completedMerge) {
                    invalidateCompletedMerge();
                  }
                }}
                placeholder="toolnest-merged.pdf"
                className="mt-1.5 w-full rounded-lg border border-[#B3AFA4]/75 bg-[#F4F4EF] px-3 py-2 font-mono text-xs text-[#0A0908] placeholder:text-[#B3AFA4] focus:border-[#A56041] focus:ring-2 focus:ring-[#A56041]/20 focus:outline-none"
              />
            </div>

            {/* Compact Order Preview */}
            <div className="mt-5 rounded-xl border border-[#B3AFA4]/50 bg-[#F2ECE0]/75 p-3.5">
              <p className="font-mono text-[10px] font-medium tracking-[0.08em] text-[#57524B] uppercase">
                Page Sequence
              </p>
              {documents.length > 0 ? (
                <ol className="mt-2.5 max-h-44 space-y-1.5 overflow-y-auto pr-1 text-xs">
                  {documents.map((doc, idx) => (
                    <li
                      key={doc.id}
                      className="flex items-center justify-between gap-2 text-[#0A0908]"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="font-mono text-[11px] text-[#614035]">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <span className="truncate">{doc.name}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-[#5F778A]">
                        {doc.pageCount}p
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mt-2 text-xs text-[#57524B]">
                  No PDFs staged yet. Upload at least two documents to enable merging.
                </p>
              )}

              <div className="mt-3 flex items-center justify-between border-t border-[#B3AFA4]/45 pt-2.5 font-mono text-[11px] text-[#0A0908]">
                <span>Total combined</span>
                <span>
                  {totalPages} {totalPages === 1 ? "page" : "pages"} ·{" "}
                  {formatBytes(totalSourceBytes)}
                </span>
              </div>
            </div>

            {documents.length < 2 ? (
              <p className="mt-4 text-xs text-[#614035]">
                {documents.length === 0
                  ? "Select at least two PDF files to merge."
                  : "Add at least one more PDF file to enable merging."}
              </p>
            ) : null}

            <button
              type="button"
              disabled={documents.length < 2 || isMerging || isInspecting}
              onClick={handleMerge}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#A56041] px-5 py-3 text-sm font-semibold text-[#F4F4EF] transition-colors hover:bg-[#8E4F33] disabled:cursor-not-allowed disabled:bg-[#B3AFA4]/55 disabled:text-[#57524B]"
            >
              {isMerging ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Merging PDF...
                </>
              ) : (
                "Merge PDF"
              )}
            </button>
          </div>

          {/* Result Card */}
          {completedMerge ? (
            <section
              aria-label="Merged PDF result"
              className="rounded-2xl border border-[#614035]/45 bg-[#FAF9F6] p-6 shadow-[0_14px_32px_-20px_rgba(10,9,8,0.22)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded bg-[#5F778A]/14 px-2 py-0.5 font-mono text-[11px] font-medium text-[#5F778A]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  MERGE COMPLETE
                </span>
                <span className="font-mono text-[11px] text-[#57524B]">
                  {formatBytes(completedMerge.sizeBytes)}
                </span>
              </div>

              <p className="mt-3 text-sm font-medium text-[#0A0908]">
                PDF merged successfully. Your combined document is ready.
              </p>

              <div className="mt-4 flex items-start gap-3.5 rounded-xl border border-[#B3AFA4]/45 bg-[#F4F4EF] p-3">
                {documents[0]?.thumbnailUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={documents[0]?.thumbnailUrl}
                    alt={`Preview of ${completedMerge.filename}`}
                    className="h-20 w-15 shrink-0 rounded border border-[#B3AFA4]/60 bg-[#FAF9F6] object-contain"
                  />
                ) : (
                  <div className="flex h-20 w-15 shrink-0 items-center justify-center rounded border border-[#B3AFA4]/60 bg-[#F2ECE0]">
                    <FileText className="h-5 w-5 text-[#9C1F12]" aria-hidden="true" />
                  </div>
                )}

                <div className="min-w-0">
                  <p
                    title={completedMerge.filename}
                    className="truncate text-sm font-semibold text-[#0A0908]"
                  >
                    {completedMerge.filename}
                  </p>
                  <p className="mt-1 font-mono text-xs text-[#57524B]">
                    Total pages: {completedMerge.totalPages}
                  </p>
                  <p className="mt-1 text-xs text-[#57524B]">
                    Combined locally from {documents.length} PDFs.
                  </p>
                </div>
              </div>

              <PdfPreview key={completedMerge.url} url={completedMerge.url} />
              <div className="mt-5 space-y-2.5">
                <a
                  href={completedMerge.url}
                  download={completedMerge.filename}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#0A0908] px-4 py-2.5 text-sm font-medium text-[#F4F4EF] transition-colors hover:bg-[#614035]"
                >
                  <Download className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                  Download Merged PDF
                </a>

                <button
                  type="button"
                  onClick={clearAllDocuments}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-[#B3AFA4]/65 bg-[#F2ECE0] px-4 py-2 text-xs font-medium text-[#0A0908] transition-colors hover:border-[#614035]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Merge Another Set
                </button>
              </div>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
