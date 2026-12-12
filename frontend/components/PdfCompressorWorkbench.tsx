"use client";

import { PdfPreview } from "./OutputPreview";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  Info,
  Loader2,
  Plus,
  RotateCcw,
  Upload,
  X,
} from "lucide-react";
import { usePrivateSave } from "./PrivateFiles";
import { useAuth } from "@/components/AuthProvider";
import { recordToolHistorySafe } from "@/lib/workspaceApi";
import {
  COMPRESSION_PRESETS,
  buildCompressedFilename,
  compressPdfFile,
  type CompressionLevel,
  type CompressionProgress,
} from "@/lib/pdfCompress";
import {
  MAX_FILE_SIZE_BYTES,
  formatBytes,
  inspectPdfFile,
  renderPdfFirstPageThumbnail,
} from "@/lib/pdfMerge";

interface StagedPdf {
  file: File;
  name: string;
  size: number;
  pageCount: number;
  thumbnailUrl: string | null;
  thumbnailPending: boolean;
}

interface CompressionOutput {
  isSmaller: boolean;
  downloadUrl: string;
  downloadFilename: string;
  originalSize: number;
  outputSize: number;
  savedBytes: number;
  reductionPercent: number;
  pageCount: number;
  level: CompressionLevel;
}

const PRESET_ORDER: CompressionLevel[] = ["light", "recommended", "strong"];

export function PdfCompressorWorkbench() {
  const { authenticated, user } = useAuth();
  const privateFiles = usePrivateSave(user?.id);
  const [stagedPdf, setStagedPdf] = useState<StagedPdf | null>(null);
  const [level, setLevel] = useState<CompressionLevel>("recommended");
  const [isDragging, setIsDragging] = useState(false);
  const [isInspecting, setIsInspecting] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [progress, setProgress] = useState<CompressionProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CompressionOutput | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const activeObjectUrlRef = useRef<string | null>(null);

  const revokeActiveUrl = useCallback(() => {
    if (activeObjectUrlRef.current) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
      activeObjectUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      revokeActiveUrl();
    };
  }, [revokeActiveUrl]);

  const clearResult = useCallback(() => {
    revokeActiveUrl();
    setResult(null);
    setProgress(null);
  }, [revokeActiveUrl]);

  const loadFile = useCallback(
    async (file: File) => {
      setIsInspecting(true);
      setError(null);
      clearResult();

      try {
        const inspected = await inspectPdfFile(file);
        const nextStaged: StagedPdf = {
          file,
          name: file.name,
          size: file.size,
          pageCount: inspected.pageCount,
          thumbnailUrl: null,
          thumbnailPending: true,
        };
        setStagedPdf(nextStaged);

        file
          .arrayBuffer()
          .then((buffer) => renderPdfFirstPageThumbnail(buffer))
          .then((thumbUrl) => {
            setStagedPdf((prev) =>
              prev && prev.file === file
                ? { ...prev, thumbnailUrl: thumbUrl, thumbnailPending: false }
                : prev
            );
          })
          .catch(() => {
            setStagedPdf((prev) =>
              prev && prev.file === file
                ? { ...prev, thumbnailPending: false }
                : prev
            );
          });
      } catch (err) {
        setError(
          err instanceof Error ? err.message : `Unable to load "${file.name}".`
        );
      } finally {
        setIsInspecting(false);
      }
    },
    [clearResult]
  );

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      await loadFile(file);
      event.target.value = "";
    }
  };

  const handleDragEnter = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (!event.dataTransfer.types.includes("Files")) {
      return;
    }
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };

  const handleDragLeave = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = async (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);

    const file = event.dataTransfer.files?.[0];
    if (file) {
      await loadFile(file);
    }
  };

  const handleReset = () => {
    clearResult();
    setStagedPdf(null);
    setError(null);
  };

  const handleCompress = async () => {
    if (!stagedPdf) {
      setError("Upload a valid PDF file first.");
      return;
    }

    setError(null);
    setIsCompressing(true);
    clearResult();
    setProgress({
      currentPage: 0,
      totalPages: stagedPdf.pageCount,
      percent: 0,
    });

    try {
      const compressed = await compressPdfFile(
        stagedPdf.file,
        level,
        (nextProgress) => setProgress(nextProgress)
      );

      void privateFiles.save(compressed.metrics.isSmaller ? compressed.blob : stagedPdf.file, compressed.metrics.isSmaller ? buildCompressedFilename(stagedPdf.name) : stagedPdf.name);
      if (compressed.metrics.isSmaller) {
        const url = URL.createObjectURL(compressed.blob);
        activeObjectUrlRef.current = url;
        setResult({
          isSmaller: true,
          downloadUrl: url,
          downloadFilename: buildCompressedFilename(stagedPdf.name),
          originalSize: compressed.originalSize,
          outputSize: compressed.outputSize,
          savedBytes: compressed.metrics.savedBytes,
          reductionPercent: compressed.metrics.reductionPercent,
          pageCount: compressed.pageCount,
          level,
        });
      } else {
        // Never silently replace original PDF when output is larger or equal
        const originalUrl = URL.createObjectURL(stagedPdf.file);
        activeObjectUrlRef.current = originalUrl;
        setResult({
          isSmaller: false,
          downloadUrl: originalUrl,
          downloadFilename: stagedPdf.name,
          originalSize: compressed.originalSize,
          outputSize: compressed.outputSize,
          savedBytes: 0,
          reductionPercent: 0,
          pageCount: compressed.pageCount,
          level,
        });
      }

      if (authenticated) {
        void recordToolHistorySafe({
          toolId: "pdf-compressor",
          action: "compress-pdf",
          itemCount: 1,
          summary: {
            level,
            pageCount: compressed.pageCount,
            originalBytes: compressed.originalSize,
            outputBytes: compressed.outputSize,
            reductionPercent: compressed.metrics.isSmaller
              ? compressed.metrics.reductionPercent
              : 0,
            keptOriginal: !compressed.metrics.isSmaller,
          },
        });
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "An unexpected error occurred while compressing your PDF."
      );
    } finally {
      setIsCompressing(false);
    }
  };

  return (
    <div className="space-y-6">
      {authenticated && <p role="status">{privateFiles.message || "Results save privately to your dashboard."}</p>}
      {error ? (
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
            <p>{error}</p>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="rounded p-1 text-[#9C1F12] transition-colors hover:bg-[#9C1F12]/10"
            aria-label="Dismiss error"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Bench: Upload & Selected PDF Details */}
        <div className="min-w-0 space-y-6 lg:col-span-7">
          <div
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`rounded-2xl border-[1.5px] border-dashed transition-colors duration-150 ${
              isDragging
                ? "border-[#A56041] bg-[#EAE2D2]"
                : "border-[#B3AFA4] bg-[#FAF9F6] hover:border-[#614035]/65"
            } ${stagedPdf ? "px-5 py-5" : "px-6 py-12 sm:py-16"}`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              onChange={handleFileChange}
              className="sr-only"
              aria-label="Browse PDF file to compress"
            />

            {!stagedPdf ? (
              <div className="mx-auto flex max-w-md flex-col items-center text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#B3AFA4]/65 bg-[#F2ECE0] text-[#614035]">
                  {isInspecting ? (
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </div>
                <h2 className="mt-4 font-serif text-2xl font-normal tracking-[-0.02em] text-[#0A0908]">
                  {isDragging ? "Release to load PDF" : "Drag & drop your PDF here"}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-[#57524B]">
                  Choose a PDF document to optimize locally on your device.
                </p>

                <div className="mt-6">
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
                  Accepted: PDF (.pdf) · Max {formatBytes(MAX_FILE_SIZE_BYTES)}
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
                      {isDragging ? "Release to replace PDF" : "Drop another PDF to replace"}
                    </p>
                    <p className="font-mono text-[11px] text-[#5F778A]">
                      PDF only · Max {formatBytes(MAX_FILE_SIZE_BYTES)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isInspecting || isCompressing}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#B3AFA4]/75 bg-[#F2ECE0] px-4 py-2 text-xs font-medium text-[#0A0908] transition-colors hover:border-[#614035] disabled:opacity-50"
                >
                  Browse Files
                </button>
              </div>
            )}
          </div>

          {/* Selected PDF File Information Card */}
          {stagedPdf ? (
            <section
              aria-label="PDF file information"
              className="rounded-2xl border border-[#B3AFA4]/65 bg-[#FAF9F6] p-5 sm:p-6"
            >
              <div className="flex items-center justify-between border-b border-[#B3AFA4]/40 pb-4">
                <p className="font-mono text-[11px] font-medium tracking-[0.09em] text-[#5F778A] uppercase">
                  Selected Document
                </p>
                <button
                  type="button"
                  disabled={isCompressing}
                  onClick={handleReset}
                  className="inline-flex items-center gap-1 rounded-full border border-[#B3AFA4]/60 bg-[#F2ECE0] px-3 py-1 text-xs font-medium text-[#57524B] transition-colors hover:border-[#9C1F12]/50 hover:text-[#9C1F12] disabled:opacity-50"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                  Remove
                </button>
              </div>

              <div className="mt-5 flex flex-col gap-5 sm:flex-row sm:items-start">
                {/* Page 1 Preview Frame */}
                <div className="relative flex aspect-[3/4] w-36 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#B3AFA4]/55 bg-[#F2ECE0] p-2.5 sm:w-40">
                  <span className="absolute top-2 left-2 z-10 rounded bg-[#9C1F12] px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider text-[#F4F4EF] uppercase">
                    PDF
                  </span>
                  {stagedPdf.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={stagedPdf.thumbnailUrl}
                      alt={`First page preview of ${stagedPdf.name}`}
                      className="h-full w-full rounded-[3px] border border-[#B3AFA4]/45 bg-[#FAF9F6] object-contain"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center rounded-[3px] border border-[#B3AFA4]/45 bg-[#FAF9F6] px-2 text-center">
                      {stagedPdf.thumbnailPending ? (
                        <Loader2
                          className="h-5 w-5 animate-spin text-[#A56041]"
                          aria-hidden="true"
                        />
                      ) : (
                        <FileText
                          className="h-6 w-6 text-[#9C1F12]/80"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-4">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#9C1F12]/10 text-[#9C1F12]">
                      <FileText className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p
                        title={stagedPdf.name}
                        className="truncate text-base font-semibold text-[#0A0908]"
                      >
                        {stagedPdf.name}
                      </p>
                      <p className="mt-0.5 text-xs text-[#57524B]">
                        Ready for local browser compression
                      </p>
                    </div>
                  </div>

                  <dl className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-[#B3AFA4]/50 bg-[#F4F4EF] p-3.5">
                      <dt className="font-mono text-[10px] tracking-[0.06em] text-[#5F778A] uppercase">
                        Original Size
                      </dt>
                      <dd className="mt-1 font-mono text-base font-semibold text-[#0A0908]">
                        {formatBytes(stagedPdf.size)}
                      </dd>
                    </div>
                    <div className="rounded-xl border border-[#B3AFA4]/50 bg-[#F4F4EF] p-3.5">
                      <dt className="font-mono text-[10px] tracking-[0.06em] text-[#5F778A] uppercase">
                        Pages
                      </dt>
                      <dd className="mt-1 font-mono text-base font-semibold text-[#0A0908]">
                        {stagedPdf.pageCount}{" "}
                        {stagedPdf.pageCount === 1 ? "page" : "pages"}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>
            </section>
          ) : null}
        </div>

        {/* Right Dock: Compression Settings, Progress & Download Result */}
        <aside className="min-w-0 space-y-5 lg:sticky lg:top-24 lg:col-span-5">
          <div className="rounded-2xl border border-[#B3AFA4]/65 bg-[#FAF9F6] p-6">
            <div className="border-b border-[#B3AFA4]/40 pb-4">
              <p className="font-mono text-[11px] font-medium tracking-[0.09em] text-[#5F778A] uppercase">
                Compression Settings
              </p>
              <h2 className="mt-1 font-serif text-xl font-normal text-[#0A0908]">
                Choose compression level
              </h2>
            </div>

            <fieldset className="mt-4 space-y-2.5" disabled={isCompressing}>
              <legend className="sr-only">PDF compression level</legend>
              {PRESET_ORDER.map((presetKey) => {
                const preset = COMPRESSION_PRESETS[presetKey];
                const selected = level === preset.id;

                return (
                  <label
                    key={preset.id}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                      selected
                        ? "border-[#A56041] bg-[#F2ECE0]/85"
                        : "border-[#B3AFA4]/55 bg-[#F4F4EF] hover:border-[#614035]/60"
                    } ${isCompressing ? "cursor-not-allowed opacity-70" : ""}`}
                  >
                    <input
                      type="radio"
                      name="compression-level"
                      value={preset.id}
                      checked={selected}
                      onChange={() => {
                        setLevel(preset.id);
                        clearResult();
                      }}
                      className="mt-1 h-4 w-4 accent-[#A56041]"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#0A0908]">
                          {preset.label}
                        </span>
                        {preset.id === "recommended" ? (
                          <span className="rounded bg-[#5F778A]/14 px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#5F778A]">
                            Balanced
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-xs font-medium text-[#614035]">
                        {preset.subtitle}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[#57524B]">
                        {preset.detail}
                      </p>
                    </div>
                  </label>
                );
              })}
            </fieldset>

            {/* Transparent Quality, Rasterization & Guidance Disclosures */}
            <div className="mt-4 space-y-2.5">
              <div className="flex items-start gap-2.5 rounded-xl border border-[#B3AFA4]/55 bg-[#F2ECE0]/70 p-3.5 text-xs leading-relaxed text-[#57524B]">
                <Info
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#614035]"
                  aria-hidden="true"
                />
                <div className="space-y-1.5">
                  <p className="font-medium text-[#0A0908]">
                    Best results are usually achieved with image-heavy or scanned PDFs.
                    Already optimized PDFs may not become smaller.
                  </p>
                  <p>
                    Stronger compression reduces resolution and JPEG quality, which may
                    soften fine details. Because pages are re-rendered locally in your
                    browser, searchable text, clickable links, and vector paths may be
                    flattened while preserving page dimensions and orientation.
                  </p>
                </div>
              </div>
            </div>

            {/* Processing Progress Indicator */}
            {isCompressing && progress ? (
              <div className="mt-5 rounded-xl border border-[#B3AFA4]/55 bg-[#F4F4EF] p-4">
                <div className="flex items-center justify-between text-xs font-medium text-[#0A0908]">
                  <span>
                    Optimizing page {Math.max(1, progress.currentPage)} of{" "}
                    {progress.totalPages}...
                  </span>
                  <span className="font-mono text-[#614035]">
                    {progress.percent}%
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progress.percent}
                  className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#E3DDD0]"
                >
                  <div
                    className="h-full rounded-full bg-[#A56041] transition-all duration-150"
                    style={{ width: `${progress.percent}%` }}
                  />
                </div>
              </div>
            ) : null}

            <button
              type="button"
              disabled={!stagedPdf || isCompressing}
              onClick={handleCompress}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#A56041] px-5 py-3 text-sm font-semibold text-[#F4F4EF] transition-colors hover:bg-[#8E4F33] disabled:cursor-not-allowed disabled:bg-[#B3AFA4]/55 disabled:text-[#57524B]"
            >
              {isCompressing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Compressing PDF...
                </>
              ) : (
                "Compress PDF"
              )}
            </button>
          </div>

          {/* Download Result Section */}
          {result ? (
            <section
              aria-label="PDF compression result"
              className="rounded-2xl border border-[#614035]/45 bg-[#FAF9F6] p-6 shadow-[0_14px_32px_-20px_rgba(10,9,8,0.2)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 font-mono text-[11px] font-medium ${
                    result.isSmaller
                      ? "bg-[#5F778A]/14 text-[#5F778A]"
                      : "bg-[#614035]/12 text-[#614035]"
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {result.isSmaller ? "COMPRESSION COMPLETED" : "ORIGINAL KEPT"}
                </span>

                {result.isSmaller ? (
                  <span className="rounded bg-[#9C1F12]/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#9C1F12]">
                    -{result.reductionPercent}%
                  </span>
                ) : null}
              </div>

              {result.isSmaller ? (
                <div className="mt-3 space-y-1">
                  <p className="font-serif text-xl font-normal text-[#0A0908]">
                    Compression completed.
                  </p>
                  <p className="text-sm text-[#57524B]">
                    Reduced by{" "}
                    <span className="font-semibold text-[#0A0908]">
                      {result.reductionPercent}%
                    </span>{" "}
                    ({formatBytes(result.savedBytes)} saved).
                  </p>
                </div>
              ) : (
                <div className="mt-3 space-y-1.5">
                  <p className="font-serif text-xl font-normal text-[#0A0908]">
                    Your PDF is already well optimized!
                  </p>
                  <p className="text-sm leading-relaxed text-[#57524B]">
                    The optimized version was larger than your original file.
                    We&apos;ve kept your original PDF safe.
                  </p>
                </div>
              )}

              <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-[#B3AFA4]/50 bg-[#F4F4EF] p-3.5">
                <div>
                  <dt className="font-mono text-[10px] text-[#5F778A] uppercase">
                    Original File Size
                  </dt>
                  <dd className="mt-0.5 font-mono text-sm font-semibold text-[#0A0908]">
                    {formatBytes(result.originalSize)}
                  </dd>
                </div>
                <div>
                  <dt className="font-mono text-[10px] text-[#5F778A] uppercase">
                    {result.isSmaller
                      ? "Compressed File Size"
                      : "Attempted Output Size"}
                  </dt>
                  <dd className="mt-0.5 font-mono text-sm font-semibold text-[#0A0908]">
                    {formatBytes(result.outputSize)}
                  </dd>
                </div>
              </dl>

              {result.isSmaller ? (
                <p className="mt-3 font-mono text-xs text-[#614035]">
                  Size reduction: {result.reductionPercent}% smaller
                </p>
              ) : null}

              <p
                title={result.downloadFilename}
                className="mt-2 truncate font-mono text-xs text-[#57524B]"
              >
                {result.downloadFilename} · {result.pageCount}{" "}
                {result.pageCount === 1 ? "page" : "pages"}
              </p>

              <PdfPreview key={result.downloadUrl} url={result.downloadUrl} />
              <div className="mt-5 space-y-2.5">
                <a
                  href={result.downloadUrl}
                  download={result.downloadFilename}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#0A0908] px-4 py-2.5 text-sm font-medium text-[#F4F4EF] transition-colors hover:bg-[#614035]"
                >
                  <Download className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                  {result.isSmaller
                    ? "Download Compressed PDF"
                    : "Download Original PDF"}
                </a>

                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-[#B3AFA4]/65 bg-[#F2ECE0] px-4 py-2 text-xs font-medium text-[#0A0908] transition-colors hover:border-[#614035]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Try Another PDF
                </button>
              </div>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
