"use client";

import { ImagePreview } from "./OutputPreview";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  Image as ImageIcon,
  Info,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { usePrivateSave } from "./PrivateFiles";
import { useAuth } from "@/components/AuthProvider";
import { ToolPresetPanel } from "@/components/ToolPresetPanel";
import type {
  ImageCompressorPresetSettings,
  SavedPresetRecord,
} from "@/lib/api";
import {
  parseImageCompressorPresetSettings,
  recordToolHistorySafe,
} from "@/lib/workspaceApi";
import {
  QUALITY_STOPS,
  TARGET_SIZE_PRESETS,
  buildCompressedImageFilename,
  compressImageFile,
  createCompressedZipBlob,
  extensionForMimeType,
  formatBytes,
  inspectImageFile,
  parseTargetSizeInput,
  type CompressionMode,
  type ImageDimensions,
  type OutputFormatOption,
  type QualityStop,
  type TargetSizeUnit,
} from "@/lib/imageCompress";

interface ImageResultState {
  mode: CompressionMode;
  isSmaller: boolean;
  targetSizeKb?: number;
  targetSizeBytes?: number;
  targetSizeLabel?: string;
  targetReached?: boolean;
  downloadUrl: string;
  previewUrl: string;
  downloadFilename: string;
  downloadBlob: Blob;
  originalSize: number;
  outputSize: number;
  savedBytes: number;
  reductionPercent: number;
  outputDimensions: ImageDimensions;
  outputMimeType: string;
}

interface StagedImageItem {
  id: string;
  file: File;
  name: string;
  size: number;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  dimensions: ImageDimensions;
  previewUrl: string;
  status: "ready" | "compressing" | "done" | "error";
  progress: number;
  errorMessage?: string;
  result?: ImageResultState;
}

const FORMAT_OPTIONS: Array<{
  value: OutputFormatOption;
  label: string;
  hint: string;
}> = [
  {
    value: "original",
    label: "Original format",
    hint: "Preserves PNG transparency",
  },
  {
    value: "image/jpeg",
    label: "JPEG",
    hint: "Best for photographs",
  },
  {
    value: "image/webp",
    label: "WebP",
    hint: "Smaller web output with transparency",
  },
];

function parseOptionalPixelInput(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return undefined;
  }
  return parsed;
}

export function ImageCompressorWorkbench() {
  const { authenticated, user } = useAuth();
  const privateFiles = usePrivateSave(user?.id);
  const [items, setItems] = useState<StagedImageItem[]>([]);
  const [mode, setMode] = useState<CompressionMode>("quality");
  const [quality, setQuality] = useState<QualityStop>(80);
  const [targetSizeInput, setTargetSizeInput] = useState("100");
  const [targetUnit, setTargetUnit] = useState<TargetSizeUnit>("KB");
  const [outputFormat, setOutputFormat] =
    useState<OutputFormatOption>("original");
  const [maxWidthInput, setMaxWidthInput] = useState("");
  const [maxHeightInput, setMaxHeightInput] = useState("");
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isInspecting, setIsInspecting] = useState(false);
  const [isCompressingBatch, setIsCompressingBatch] = useState(false);
  const [isBuildingZip, setIsBuildingZip] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const managedUrlsRef = useRef<Set<string>>(new Set());

  const createManagedUrl = useCallback((blob: Blob): string => {
    const url = URL.createObjectURL(blob);
    managedUrlsRef.current.add(url);
    return url;
  }, []);

  const revokeManagedUrl = useCallback((url: string | undefined) => {
    if (!url) {
      return;
    }
    if (managedUrlsRef.current.has(url)) {
      URL.revokeObjectURL(url);
      managedUrlsRef.current.delete(url);
    }
  }, []);

  useEffect(() => {
    const urls = managedUrlsRef.current;
    return () => {
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
      urls.clear();
    };
  }, []);

  const totalOriginalBytes = useMemo(
    () => items.reduce((sum, item) => sum + item.size, 0),
    [items]
  );

  const completedItems = useMemo(
    () => items.filter((item) => item.status === "done" && item.result),
    [items]
  );

  const hasPotentiallyTransparentSource = useMemo(
    () =>
      items.some(
        (item) => item.mimeType === "image/png" || item.mimeType === "image/webp"
      ),
    [items]
  );

  const hasPngSource = useMemo(
    () => items.some((item) => item.mimeType === "image/png"),
    [items]
  );

  const parsedTarget = useMemo(
    () => parseTargetSizeInput(targetSizeInput, targetUnit),
    [targetSizeInput, targetUnit]
  );

  const batchSummary = useMemo(() => {
    if (completedItems.length === 0) {
      return null;
    }
    let originalSum = 0;
    let finalSum = 0;
    for (const item of completedItems) {
      const res = item.result!;
      originalSum += res.originalSize;
      finalSum += res.isSmaller ? res.outputSize : res.originalSize;
    }
    const saved = Math.max(0, originalSum - finalSum);
    const percent =
      originalSum > 0 && saved > 0
        ? Number(((saved / originalSum) * 100).toFixed(1))
        : 0;
    return { originalSum, finalSum, saved, percent };
  }, [completedItems]);

  const invalidateResults = useCallback(() => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.result) {
          revokeManagedUrl(item.result.previewUrl);
          if (item.result.downloadUrl !== item.result.previewUrl) {
            revokeManagedUrl(item.result.downloadUrl);
          }
        }
        return {
          ...item,
          status: "ready",
          progress: 0,
          errorMessage: undefined,
          result: undefined,
        };
      })
    );
  }, [revokeManagedUrl]);

  const addImages = useCallback(
    async (incoming: FileList | File[]) => {
      const fileArray = Array.from(incoming);
      if (fileArray.length === 0) {
        return;
      }

      setIsInspecting(true);
      setErrors([]);

      const nextItems: StagedImageItem[] = [];
      const nextErrors: string[] = [];

      for (const file of fileArray) {
        try {
          const inspected = await inspectImageFile(file);
          const previewUrl = createManagedUrl(file);
          nextItems.push({
            id: `${file.name}-${file.size}-${crypto.randomUUID()}`,
            file,
            name: file.name,
            size: file.size,
            mimeType: inspected.mimeType,
            dimensions: inspected.dimensions,
            previewUrl,
            status: "ready",
            progress: 0,
          });
        } catch (err) {
          nextErrors.push(
            err instanceof Error ? err.message : `Unable to load "${file.name}".`
          );
        }
      }

      if (nextItems.length > 0) {
        setItems((prev) => [...prev, ...nextItems]);
      }
      if (nextErrors.length > 0) {
        setErrors(nextErrors);
      }
      setIsInspecting(false);
    },
    [createManagedUrl]
  );

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
      await addImages(event.target.files);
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

    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      await addImages(event.dataTransfer.files);
    }
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) {
        revokeManagedUrl(target.previewUrl);
        if (target.result) {
          revokeManagedUrl(target.result.previewUrl);
          if (target.result.downloadUrl !== target.result.previewUrl) {
            revokeManagedUrl(target.result.downloadUrl);
          }
        }
      }
      return prev.filter((item) => item.id !== id);
    });
  };

  const clearAll = () => {
    for (const item of items) {
      revokeManagedUrl(item.previewUrl);
      if (item.result) {
        revokeManagedUrl(item.result.previewUrl);
        if (item.result.downloadUrl !== item.result.previewUrl) {
          revokeManagedUrl(item.result.downloadUrl);
        }
      }
    }
    setItems([]);
    setErrors([]);
  };

  const handleCompressAll = async () => {
    if (items.length === 0) {
      setErrors(["Upload at least one JPG, PNG, or WebP image first."]);
      return;
    }

    if (mode === "target-size" && !parsedTarget) {
      setErrors([
        "Enter a valid positive target size between 1 KB and 100 MB.",
      ]);
      return;
    }

    setErrors([]);
    setIsCompressingBatch(true);

    const parsedMaxW = parseOptionalPixelInput(maxWidthInput);
    const parsedMaxH = parseOptionalPixelInput(maxHeightInput);

    // Clear previous outputs cleanly before running batch
    const snapshot = items.map((item) => {
      if (item.result) {
        revokeManagedUrl(item.result.previewUrl);
        if (item.result.downloadUrl !== item.result.previewUrl) {
          revokeManagedUrl(item.result.downloadUrl);
        }
      }
      return {
        ...item,
        status: "ready" as const,
        progress: 0,
        errorMessage: undefined,
        result: undefined,
      };
    });
    setItems(snapshot);

    let successCount = 0;
    let totalOriginalSum = 0;
    let totalFinalSum = 0;
    let lastFormat: string = outputFormat;

    for (const target of snapshot) {
      setItems((prev) =>
        prev.map((item) =>
          item.id === target.id
            ? { ...item, status: "compressing", progress: 5 }
            : item
        )
      );

      try {
        const compressed = await compressImageFile(
          target.file,
          target.mimeType,
          target.dimensions,
          {
            mode,
            quality,
            targetSizeBytes: parsedTarget?.bytes ?? 100 * 1024,
            targetSizeKb: parsedTarget
              ? Number((parsedTarget.bytes / 1024).toFixed(2))
              : 100,
            targetSizeLabel: parsedTarget?.label ?? "100 KB",
            outputFormat,
            maxWidth: parsedMaxW,
            maxHeight: parsedMaxH,
          },
          (percent) => {
            setItems((prev) =>
              prev.map((item) =>
                item.id === target.id ? { ...item, progress: percent } : item
              )
            );
          }
        );

        const isSmaller = compressed.metrics.isSmaller;
        const compressedPreviewUrl =
          compressed.blob === target.file
            ? target.previewUrl
            : createManagedUrl(compressed.blob);
        const downloadBlob = isSmaller ? compressed.blob : target.file;
        const downloadUrl = isSmaller
          ? compressedPreviewUrl
          : target.previewUrl;
        const downloadFilename = isSmaller
          ? buildCompressedImageFilename(target.name, compressed.outputMimeType)
          : target.name;

        await privateFiles.save(downloadBlob, downloadFilename);
        const resultState: ImageResultState = {
          mode,
          isSmaller,
          targetSizeKb: compressed.targetSizeKb,
          targetSizeBytes: compressed.targetSizeBytes,
          targetSizeLabel: compressed.targetSizeLabel,
          targetReached: compressed.targetReached,
          downloadUrl,
          previewUrl: compressedPreviewUrl,
          downloadFilename,
          downloadBlob,
          originalSize: compressed.originalSize,
          outputSize: compressed.outputSize,
          savedBytes: compressed.metrics.savedBytes,
          reductionPercent: compressed.metrics.reductionPercent,
          outputDimensions: compressed.outputDimensions,
          outputMimeType: compressed.outputMimeType,
        };

        successCount += 1;
        totalOriginalSum += compressed.originalSize;
        totalFinalSum += isSmaller ? compressed.outputSize : compressed.originalSize;
        lastFormat = compressed.outputMimeType;

        setItems((prev) =>
          prev.map((item) =>
            item.id === target.id
              ? { ...item, status: "done", progress: 100, result: resultState }
              : item
          )
        );
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : `Failed to compress "${target.name}".`;
        setItems((prev) =>
          prev.map((item) =>
            item.id === target.id
              ? { ...item, status: "error", progress: 0, errorMessage: message }
              : item
          )
        );
      }
    }

    if (authenticated && successCount > 0) {
      const savedBytes = Math.max(0, totalOriginalSum - totalFinalSum);
      const pct =
        totalOriginalSum > 0 && savedBytes > 0
          ? Number(((savedBytes / totalOriginalSum) * 100).toFixed(1))
          : 0;
      void recordToolHistorySafe({
        toolId: "image-compressor",
        action: "compress-image",
        itemCount: successCount,
        presetId: activePresetId,
        summary: {
          mode,
          outputFormat:
            outputFormat === "original"
              ? "original"
              : successCount > 1 && lastFormat !== outputFormat
                ? "mixed"
                : outputFormat,
          targetLabel:
            mode === "target-size" ? (parsedTarget?.label ?? "100 KB") : undefined,
          totalOriginalBytes: totalOriginalSum,
          totalOutputBytes: totalFinalSum,
          reductionPercent: pct,
        },
      });
    }

    setIsCompressingBatch(false);
  };

  const handleDownloadZip = async () => {
    if (completedItems.length === 0) {
      return;
    }

    setIsBuildingZip(true);
    setErrors([]);

    try {
      const zipBlob = await createCompressedZipBlob(
        completedItems.map((item) => ({
          filename: item.result!.downloadFilename,
          blob: item.result!.downloadBlob,
        }))
      );
      const zipUrl = URL.createObjectURL(zipBlob);
      const anchor = document.createElement("a");
      anchor.href = zipUrl;
      anchor.download = "toolnest-compressed-images.zip";
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setTimeout(() => URL.revokeObjectURL(zipUrl), 1000);
    } catch (err) {
      setErrors([
        err instanceof Error
          ? err.message
          : "Unable to create ZIP archive for download.",
      ]);
    } finally {
      setIsBuildingZip(false);
    }
  };

  const qualityIndex = QUALITY_STOPS.indexOf(quality);
  const canStartCompression =
    items.length > 0 &&
    !isCompressingBatch &&
    (mode === "quality" || parsedTarget !== null);

  return (
    <div className="space-y-6">
      {authenticated && <p role="status">{privateFiles.message || "Results save privately to your dashboard."}</p>}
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
        {/* Left Bench: Upload Area + Image Queue & Results */}
        <div className="min-w-0 space-y-6 lg:col-span-8">
          <div
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`rounded-2xl border-[1.5px] border-dashed transition-colors duration-150 ${
              isDragging
                ? "border-[#A56041] bg-[#EAE2D2]"
                : "border-[#B3AFA4] bg-[#FAF9F6] hover:border-[#614035]/65"
            } ${items.length > 0 ? "px-5 py-5" : "px-6 py-12 sm:py-16"}`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/jpg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              multiple
              onChange={handleFileChange}
              className="sr-only"
              aria-label="Browse image files to compress"
            />

            {items.length === 0 ? (
              <div className="mx-auto flex max-w-md flex-col items-center text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#B3AFA4]/65 bg-[#F2ECE0] text-[#614035]">
                  {isInspecting ? (
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </div>
                <h2 className="mt-4 font-serif text-2xl font-normal tracking-[-0.02em] text-[#0A0908]">
                  {isDragging
                    ? "Release to add images"
                    : "Drag & drop images here"}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-[#57524B]">
                  Upload one or multiple images to compress locally in your browser.
                </p>

                <div className="mt-6">
                  <button
                    type="button"
                    disabled={isInspecting}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-full bg-[#0A0908] px-5 py-2.5 text-sm font-medium text-[#F4F4EF] transition-colors hover:bg-[#614035] disabled:opacity-60"
                  >
                    <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                    Browse Images
                  </button>
                </div>

                <p className="mt-5 font-mono text-[11px] text-[#5F778A]">
                  Supports JPG, JPEG, PNG, WebP ·{" "}
                  Large files supported · limited by device memory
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
                      {isDragging
                        ? "Release to add more images"
                        : "Drop more images here"}
                    </p>
                    <p className="font-mono text-[11px] text-[#5F778A]">
                      JPG, JPEG, PNG, WebP ·{" "}
                      Large files supported · limited by device memory
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isInspecting || isCompressingBatch}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#B3AFA4]/75 bg-[#F2ECE0] px-4 py-2 text-xs font-medium text-[#0A0908] transition-colors hover:border-[#614035] disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  Browse Images
                </button>
              </div>
            )}
          </div>

          {/* Staged Image List & Results */}
          {items.length > 0 ? (
            <section
              aria-label="Uploaded images"
              className="rounded-2xl border border-[#B3AFA4]/60 bg-[#FAF9F6] p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#B3AFA4]/45 pb-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-sm font-semibold tracking-[-0.01em] text-[#0A0908]">
                    Image Queue
                  </h2>
                  <span className="rounded border border-[#5F778A]/30 bg-[#5F778A]/10 px-2 py-0.5 font-mono text-[11px] font-medium text-[#5F778A]">
                    {items.length} {items.length === 1 ? "image" : "images"} ·{" "}
                    {formatBytes(totalOriginalBytes)}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={isCompressingBatch}
                  onClick={clearAll}
                  className="inline-flex items-center gap-1 rounded-full border border-[#B3AFA4]/65 bg-[#F2ECE0] px-3 py-1 text-xs font-medium text-[#57524B] transition-colors hover:border-[#9C1F12]/50 hover:text-[#9C1F12] disabled:opacity-50"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  Clear All
                </button>
              </div>

              <ul className="mt-5 space-y-4">
                {items.map((item) => {
                  const res = item.result;

                  return (
                    <li
                      key={item.id}
                      className="rounded-xl border border-[#B3AFA4]/55 bg-[#F4F4EF] p-4 sm:p-5"
                    >
                      {/* Top File Row */}
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3.5">
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#B3AFA4]/55 bg-[#F2ECE0] p-1">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={item.previewUrl}
                              alt={`Thumbnail of ${item.name}`}
                              className="h-full w-full rounded-[3px] object-contain"
                            />
                          </div>

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p
                                title={item.name}
                                className="max-w-[220px] truncate text-sm font-semibold text-[#0A0908] sm:max-w-xs"
                              >
                                {item.name}
                              </p>
                              <span className="rounded bg-[#5F778A]/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#5F778A] uppercase">
                                {extensionForMimeType(item.mimeType)}
                              </span>
                            </div>
                            <p className="mt-1 font-mono text-xs text-[#57524B]">
                              {formatBytes(item.size)} · {item.dimensions.width} ×{" "}
                              {item.dimensions.height} px
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={isCompressingBatch}
                          onClick={() => removeItem(item.id)}
                          aria-label={`Remove ${item.name}`}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#B3AFA4]/55 bg-[#FAF9F6] text-[#57524B] transition-colors hover:border-[#9C1F12]/50 hover:bg-[#9C1F12]/8 hover:text-[#9C1F12] disabled:opacity-40"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {/* Individual Progress Bar */}
                      {item.status === "compressing" ? (
                        <div className="mt-4 rounded-lg border border-[#B3AFA4]/45 bg-[#FAF9F6] p-3">
                          <div className="flex items-center justify-between text-xs text-[#0A0908]">
                            <span>
                              {mode === "target-size"
                                ? `Optimizing under ${parsedTarget?.label ?? "100 KB"}...`
                                : "Compressing locally..."}
                            </span>
                            <span className="font-mono text-[#614035]">
                              {item.progress}%
                            </span>
                          </div>
                          <div
                            role="progressbar"
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={item.progress}
                            className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E3DDD0]"
                          >
                            <div
                              className="h-full rounded-full bg-[#A56041] transition-all duration-150"
                              style={{ width: `${item.progress}%` }}
                            />
                          </div>
                        </div>
                      ) : null}

                      {/* Individual Error */}
                      {item.status === "error" && item.errorMessage ? (
                        <p className="mt-3 rounded-lg border border-[#9C1F12]/35 bg-[#9C1F12]/6 px-3 py-2 text-xs text-[#9C1F12]">
                          {item.errorMessage}
                        </p>
                      ) : null}

                      {/* Individual Result Comparison */}
                      {item.status === "done" && res ? (
                        <div className="mt-4 space-y-4 border-t border-[#B3AFA4]/40 pt-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {res.mode === "target-size" ? (
                              res.targetReached ? (
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0A0908]">
                                  <CheckCircle2
                                    className="h-4 w-4 text-[#614035]"
                                    aria-hidden="true"
                                  />
                                  {res.isSmaller
                                    ? `Compressed cleanly under your ${res.targetSizeLabel ?? `${res.targetSizeKb} KB`} limit.`
                                    : `Already under your ${res.targetSizeLabel ?? `${res.targetSizeKb} KB`} max limit—original file kept.`}
                                </span>
                              ) : (
                                <span className="inline-flex items-start gap-1.5 text-xs font-medium text-[#9C1F12]">
                                  <AlertTriangle
                                    className="mt-0.5 h-4 w-4 shrink-0"
                                    aria-hidden="true"
                                  />
                                  Could not fit under {res.targetSizeLabel ?? `${res.targetSizeKb} KB`} at acceptable quality. Kept closest result—try a slightly higher limit.
                                </span>
                              )
                            ) : res.isSmaller ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0A0908]">
                                <CheckCircle2
                                  className="h-4 w-4 text-[#614035]"
                                  aria-hidden="true"
                                />
                                Image compressed successfully!
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#614035]">
                                <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
                                This image is already optimized. Your original file is
                                smaller.
                              </span>
                            )}

                            {res.isSmaller ? (
                              <span className="rounded bg-[#9C1F12]/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#9C1F12]">
                                -{res.reductionPercent}% saved
                              </span>
                            ) : null}
                          </div>

                          {/* Target Size Metrics Strip */}
                          {res.mode === "target-size" ? (
                            <dl className="grid grid-cols-2 gap-2.5 rounded-lg border border-[#B3AFA4]/50 bg-[#FAF9F6] p-3 sm:grid-cols-4">
                              <div>
                                <dt className="font-mono text-[10px] text-[#5F778A] uppercase">
                                  Original Size
                                </dt>
                                <dd className="mt-0.5 font-mono text-xs font-semibold text-[#0A0908]">
                                  {formatBytes(res.originalSize)}
                                </dd>
                              </div>
                              <div>
                                <dt className="font-mono text-[10px] text-[#5F778A] uppercase">
                                  Max Target Limit
                                </dt>
                                <dd className="mt-0.5 font-mono text-xs font-semibold text-[#614035]">
                                  {res.targetSizeLabel ?? `${res.targetSizeKb} KB`}
                                </dd>
                              </div>
                              <div>
                                <dt className="font-mono text-[10px] text-[#5F778A] uppercase">
                                  Actual Output Size
                                </dt>
                                <dd className="mt-0.5 font-mono text-xs font-semibold text-[#0A0908]">
                                  {formatBytes(res.outputSize)}
                                </dd>
                              </div>
                              <div>
                                <dt className="font-mono text-[10px] text-[#5F778A] uppercase">
                                  Dimensions
                                </dt>
                                <dd className="mt-0.5 font-mono text-xs font-semibold text-[#0A0908]">
                                  {res.outputDimensions.width} ×{" "}
                                  {res.outputDimensions.height} px
                                </dd>
                              </div>
                            </dl>
                          ) : null}

                          {/* Original vs Compressed Previews */}
                          <div className="grid gap-3 sm:grid-cols-2">
                            <div className="rounded-lg border border-[#B3AFA4]/50 bg-[#FAF9F6] p-3">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-mono text-[#5F778A] uppercase">
                                  Original
                                </span>
                                <span className="font-mono font-medium text-[#0A0908]">
                                  {formatBytes(res.originalSize)}
                                </span>
                              </div>
                              <div className="mt-2 flex h-36 items-center justify-center overflow-hidden rounded border border-[#B3AFA4]/35 bg-[#F2ECE0] p-2">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={item.previewUrl}
                                  alt={`Original ${item.name}`}
                                  className="max-h-full max-w-full object-contain"
                                />
                              </div>
                              <p className="mt-2 font-mono text-[11px] text-[#57524B]">
                                {item.dimensions.width} × {item.dimensions.height} px
                              </p>
                            </div>

                            <div className="rounded-lg border border-[#B3AFA4]/50 bg-[#FAF9F6] p-3">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-mono text-[#614035] uppercase">
                                  {res.isSmaller
                                    ? "Compressed"
                                    : res.mode === "target-size" && res.targetReached
                                      ? "Kept Original"
                                      : "Attempted"}
                                </span>
                                <span className="font-mono font-medium text-[#0A0908]">
                                  {formatBytes(res.outputSize)}
                                </span>
                              </div>
                              <div className="mt-2 flex h-36 items-center justify-center overflow-hidden rounded border border-[#B3AFA4]/35 bg-[#F2ECE0] p-2">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={res.previewUrl}
                                  alt={`Compressed ${item.name}`}
                                  className="max-h-full max-w-full object-contain"
                                />
                              </div>
                              <p className="mt-2 font-mono text-[11px] text-[#57524B]">
                                {res.outputDimensions.width} ×{" "}
                                {res.outputDimensions.height} px ·{" "}
                                {extensionForMimeType(res.outputMimeType).toUpperCase()}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <p
                              title={res.downloadFilename}
                              className="max-w-xs truncate font-mono text-[11px] text-[#57524B]"
                            >
                              {res.downloadFilename}
                            </p>
                            <ImagePreview url={res.downloadUrl} name={res.downloadFilename} />
                            <a
                              href={res.downloadUrl}
                              download={res.downloadFilename}
                              className="inline-flex items-center gap-1.5 rounded-full bg-[#0A0908] px-4 py-2 text-xs font-medium text-[#F4F4EF] transition-colors hover:bg-[#614035]"
                            >
                              <Download className="h-3.5 w-3.5" aria-hidden="true" />
                              {res.isSmaller
                                ? "Download Image"
                                : "Download Original"}
                            </a>
                          </div>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </div>

        {/* Right Settings Dock */}
        <aside className="min-w-0 space-y-5 lg:sticky lg:top-24 lg:col-span-4">
          <div className="rounded-2xl border border-[#B3AFA4]/65 bg-[#FAF9F6] p-6">
            <div className="border-b border-[#B3AFA4]/40 pb-4">
              <p className="font-mono text-[11px] font-medium tracking-[0.09em] text-[#5F778A] uppercase">
                Compression Settings
              </p>
              <h2 className="mt-1 font-serif text-xl font-normal text-[#0A0908]">
                Mode, size & output format
              </h2>
            </div>

            {/* Mode Switcher */}
            <div className="mt-5">
              <p className="text-xs font-medium text-[#0A0908]">
                Compression mode
              </p>
              <div
                role="tablist"
                aria-label="Compression mode"
                className="mt-2 grid grid-cols-2 gap-1 rounded-xl border border-[#B3AFA4]/55 bg-[#F2ECE0] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  disabled={isCompressingBatch}
                  aria-selected={mode === "quality"}
                  onClick={() => {
                    setMode("quality");
                    invalidateResults();
                  }}
                  className={`rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
                    mode === "quality"
                      ? "bg-[#FAF9F6] text-[#0A0908] shadow-xs"
                      : "text-[#57524B] hover:text-[#0A0908]"
                  }`}
                >
                  Quality Based
                </button>
                <button
                  type="button"
                  role="tab"
                  disabled={isCompressingBatch}
                  aria-selected={mode === "target-size"}
                  onClick={() => {
                    setMode("target-size");
                    invalidateResults();
                  }}
                  className={`rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
                    mode === "target-size"
                      ? "bg-[#FAF9F6] text-[#0A0908] shadow-xs"
                      : "text-[#57524B] hover:text-[#0A0908]"
                  }`}
                >
                  Target File Size
                </button>
              </div>
            </div>

            {mode === "quality" ? (
              /* Quality Slider */
              <div className="mt-5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="quality-slider"
                    className="text-xs font-medium text-[#0A0908]"
                  >
                    Compression quality
                  </label>
                  <span className="rounded bg-[#A56041]/12 px-2 py-0.5 font-mono text-xs font-semibold text-[#A56041]">
                    {quality}%
                  </span>
                </div>

                <input
                  id="quality-slider"
                  type="range"
                  min={0}
                  max={QUALITY_STOPS.length - 1}
                  step={1}
                  disabled={isCompressingBatch}
                  value={qualityIndex === -1 ? 3 : qualityIndex}
                  onChange={(event) => {
                    const stop = QUALITY_STOPS[Number(event.target.value)] ?? 80;
                    setQuality(stop);
                    invalidateResults();
                  }}
                  className="mt-3 w-full cursor-pointer accent-[#A56041] disabled:cursor-not-allowed"
                />

                <div className="mt-2 grid grid-cols-6 gap-1">
                  {QUALITY_STOPS.map((stop) => {
                    const active = quality === stop;
                    return (
                      <button
                        key={stop}
                        type="button"
                        disabled={isCompressingBatch}
                        onClick={() => {
                          setQuality(stop);
                          invalidateResults();
                        }}
                        className={`rounded-md border py-1 font-mono text-[11px] transition-colors ${
                          active
                            ? "border-[#A56041] bg-[#A56041] font-semibold text-[#F4F4EF]"
                            : "border-[#B3AFA4]/55 bg-[#F4F4EF] text-[#57524B] hover:border-[#614035]/60 hover:text-[#0A0908]"
                        }`}
                      >
                        {stop}%
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={isCompressingBatch}
                  onClick={() => {
                    setMode("target-size");
                    invalidateResults();
                  }}
                  className="mt-4 flex w-full items-center justify-between gap-2 rounded-xl border border-[#A56041]/40 bg-[#F2ECE0]/75 px-3 py-2.5 text-left transition-colors hover:border-[#A56041] hover:bg-[#F2ECE0]"
                >
                  <div>
                    <span className="block text-xs font-semibold text-[#0A0908]">
                      Compress to your desired size
                    </span>
                    <span className="block text-[11px] text-[#57524B]">
                      Set any custom limit in KB or MB (e.g. 50 KB, 250 KB, 1 MB)
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] font-semibold text-[#A56041]">
                    Configure →
                  </span>
                </button>
              </div>
            ) : (
              /* Custom Desired Target Size + Quick Presets */
              <div className="mt-5 rounded-xl border border-[#A56041]/45 bg-[#F2ECE0]/55 p-3.5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-[#0A0908]">
                      Compress to your desired size
                    </h3>
                    <p className="mt-0.5 text-[11px] text-[#57524B]">
                      Enter any custom size or pick a preset below.
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded px-2 py-0.5 font-mono text-[11px] font-semibold ${
                      parsedTarget
                        ? "bg-[#A56041]/14 text-[#A56041]"
                        : "bg-[#9C1F12]/12 text-[#9C1F12]"
                    }`}
                  >
                    {parsedTarget ? `Max ${parsedTarget.label}` : "Invalid"}
                  </span>
                </div>

                <div>
                  <label
                    htmlFor="target-size-value"
                    className="block font-mono text-[10px] text-[#5F778A] uppercase"
                  >
                    Maximum Output Size
                  </label>
                  <div className="mt-1.5 flex items-center gap-1.5 rounded-xl border border-[#B3AFA4]/80 bg-[#F4F4EF] p-1 pl-3 focus-within:border-[#A56041] focus-within:ring-2 focus-within:ring-[#A56041]/20">
                    <input
                      id="target-size-value"
                      type="number"
                      min={0.01}
                      step="any"
                      inputMode="decimal"
                      disabled={isCompressingBatch}
                      value={targetSizeInput}
                      onChange={(event) => {
                        setTargetSizeInput(event.target.value);
                        invalidateResults();
                      }}
                      placeholder={targetUnit === "MB" ? "e.g. 1.5" : "e.g. 75"}
                      className="min-w-0 flex-1 bg-transparent py-1.5 font-mono text-sm font-medium text-[#0A0908] placeholder:text-[#B3AFA4] focus:outline-none"
                    />
                    <div
                      role="group"
                      aria-label="Target size unit"
                      className="inline-flex shrink-0 rounded-lg border border-[#B3AFA4]/60 bg-[#F2ECE0] p-0.5"
                    >
                      {(["KB", "MB"] as const).map((unit) => {
                        const active = targetUnit === unit;
                        return (
                          <button
                            key={unit}
                            type="button"
                            disabled={isCompressingBatch}
                            onClick={() => {
                              if (targetUnit !== unit) {
                                setTargetUnit(unit);
                                invalidateResults();
                              }
                            }}
                            aria-pressed={active}
                            className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                              active
                                ? "bg-[#614035] text-[#F4F4EF]"
                                : "text-[#57524B] hover:text-[#0A0908]"
                            }`}
                          >
                            {unit}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {parsedTarget === null ? (
                    <p className="mt-1.5 text-[11px] text-[#9C1F12]">
                      Enter any valid positive target size between 1 KB and 100 MB (e.g. 35 KB, 75 KB, 1.5 MB).
                    </p>
                  ) : (
                    <p className="mt-1.5 text-[11px] leading-relaxed text-[#57524B]">
                      Tries <span className="font-mono font-medium text-[#0A0908]">{parsedTarget.label}</span>{" "}
                      {targetUnit === "MB" ? `(${formatBytes(parsedTarget.bytes)}) ` : ""}
                      max limit—examples: 35 KB, 75 KB, 120 KB, 250 KB, 1 MB, 2 MB.
                    </p>
                  )}
                </div>

                <div>
                  <span className="block font-mono text-[10px] text-[#5F778A] uppercase">
                    Quick Presets
                  </span>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {TARGET_SIZE_PRESETS.map((preset) => {
                      const presetBytes =
                        preset.value * (preset.unit === "MB" ? 1024 * 1024 : 1024);
                      const active = parsedTarget?.bytes === presetBytes;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          disabled={isCompressingBatch}
                          onClick={() => {
                            setTargetSizeInput(String(preset.value));
                            setTargetUnit(preset.unit);
                            invalidateResults();
                          }}
                          className={`rounded-md border px-2.5 py-1.5 font-mono text-[11px] transition-colors ${
                            active
                              ? "border-[#A56041] bg-[#A56041] font-semibold text-[#F4F4EF]"
                              : "border-[#B3AFA4]/60 bg-[#F4F4EF] text-[#57524B] hover:border-[#614035]/60 hover:text-[#0A0908]"
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <p className="rounded-lg border border-[#B3AFA4]/50 bg-[#F4F4EF]/85 px-2.5 py-2 text-[11px] leading-relaxed text-[#57524B]">
                  <strong className="font-medium text-[#0A0908]">Maximum size rule:</strong>{" "}
                  Your chosen size is an upper limit, not a fixed exact output—files already smaller keep full quality, and larger images adjust quality first then dimensions proportionally until under the limit.
                </p>
              </div>
            )}

            {/* Output Format */}
            <fieldset className="mt-6 space-y-2" disabled={isCompressingBatch}>
              <legend className="text-xs font-medium text-[#0A0908]">
                Output format
              </legend>
              <div className="mt-2 space-y-2">
                {FORMAT_OPTIONS.map((option) => {
                  const selected = outputFormat === option.value;
                  return (
                    <label
                      key={option.value}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors ${
                        selected
                          ? "border-[#A56041] bg-[#F2ECE0]/80"
                          : "border-[#B3AFA4]/55 bg-[#F4F4EF] hover:border-[#614035]/60"
                      }`}
                    >
                      <input
                        type="radio"
                        name="output-format"
                        value={option.value}
                        checked={selected}
                        onChange={() => {
                          setOutputFormat(option.value);
                          invalidateResults();
                        }}
                        className="mt-0.5 h-4 w-4 accent-[#A56041]"
                      />
                      <div>
                        <span className="block text-xs font-semibold text-[#0A0908]">
                          {option.label}
                        </span>
                        <span className="block text-[11px] text-[#57524B]">
                          {option.hint}
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {/* Transparency & Format Warnings */}
            <div className="mt-4 space-y-2.5">
              {outputFormat === "image/jpeg" && hasPotentiallyTransparentSource ? (
                <div
                  role="note"
                  className="flex items-start gap-2.5 rounded-xl border border-[#9C1F12]/35 bg-[#9C1F12]/6 p-3 text-xs leading-relaxed text-[#9C1F12]"
                >
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <p>
                    You have a PNG or WebP queued. Converting transparent images to
                    JPEG removes transparency and fills transparent pixels with white.
                  </p>
                </div>
              ) : null}

              <div className="flex items-start gap-2.5 rounded-xl border border-[#B3AFA4]/55 bg-[#F2ECE0]/70 p-3 text-xs leading-relaxed text-[#57524B]">
                <Info
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#614035]"
                  aria-hidden="true"
                />
                <div className="space-y-1.5">
                  <p>
                    PNG transparency is preserved when retaining PNG output or choosing
                    WebP. Converting transparent images to JPEG removes transparency.
                  </p>
                  {mode === "target-size" &&
                  outputFormat === "original" &&
                  (hasPngSource || items.length === 0) ? (
                    <p className="font-medium text-[#0A0908]">
                      Note: PNG files keep lossless structure and may not reach very
                      small target sizes without switching output format to WebP or
                      JPEG.
                    </p>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Optional Max Width & Height */}
            <div className="mt-5 border-t border-[#B3AFA4]/40 pt-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-[#0A0908]">
                  Optional max dimensions
                </p>
                {maxWidthInput || maxHeightInput ? (
                  <button
                    type="button"
                    disabled={isCompressingBatch}
                    onClick={() => {
                      setMaxWidthInput("");
                      setMaxHeightInput("");
                      invalidateResults();
                    }}
                    className="text-[11px] font-medium text-[#614035] underline decoration-[#A56041] underline-offset-2"
                  >
                    Reset
                  </button>
                ) : null}
              </div>
              <p className="mt-1 text-[11px] text-[#57524B]">
                Leave blank to preserve original dimensions.
              </p>

              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="max-width-input"
                    className="block font-mono text-[10px] text-[#5F778A] uppercase"
                  >
                    Max Width (px)
                  </label>
                  <input
                    id="max-width-input"
                    type="number"
                    min={1}
                    max={20000}
                    disabled={isCompressingBatch}
                    value={maxWidthInput}
                    onChange={(event) => {
                      setMaxWidthInput(event.target.value);
                      invalidateResults();
                    }}
                    placeholder="Auto"
                    className="mt-1 w-full rounded-lg border border-[#B3AFA4]/75 bg-[#F4F4EF] px-3 py-2 font-mono text-xs text-[#0A0908] placeholder:text-[#B3AFA4] focus:border-[#A56041] focus:ring-2 focus:ring-[#A56041]/20 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="max-height-input"
                    className="block font-mono text-[10px] text-[#5F778A] uppercase"
                  >
                    Max Height (px)
                  </label>
                  <input
                    id="max-height-input"
                    type="number"
                    min={1}
                    max={20000}
                    disabled={isCompressingBatch}
                    value={maxHeightInput}
                    onChange={(event) => {
                      setMaxHeightInput(event.target.value);
                      invalidateResults();
                    }}
                    placeholder="Auto"
                    className="mt-1 w-full rounded-lg border border-[#B3AFA4]/75 bg-[#F4F4EF] px-3 py-2 font-mono text-xs text-[#0A0908] placeholder:text-[#B3AFA4] focus:border-[#A56041] focus:ring-2 focus:ring-[#A56041]/20 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={!canStartCompression}
              onClick={handleCompressAll}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#A56041] px-5 py-3 text-sm font-semibold text-[#F4F4EF] transition-colors hover:bg-[#8E4F33] disabled:cursor-not-allowed disabled:bg-[#B3AFA4]/55 disabled:text-[#57524B]"
            >
              {isCompressingBatch ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Compressing {items.length}{" "}
                  {items.length === 1 ? "image" : "images"}...
                </>
              ) : (
                <>
                  <ImageIcon className="h-4 w-4" aria-hidden="true" />
                  {items.length > 1
                    ? mode === "target-size" && parsedTarget
                      ? `Compress All ≤ ${parsedTarget.label}`
                      : `Compress All (${items.length})`
                    : mode === "target-size" && parsedTarget
                      ? `Compress ≤ ${parsedTarget.label}`
                      : "Compress Image"}
                </>
              )}
            </button>
          </div>

          <Suspense fallback={null}>
            <ToolPresetPanel
              toolId="image-compressor"
              activePresetId={activePresetId}
              disabled={isCompressingBatch}
              currentSettings={
                {
                  mode,
                  quality,
                  targetSizeValue: parsedTarget?.value ?? 100,
                  targetSizeUnit: parsedTarget?.unit ?? targetUnit,
                  outputFormat,
                  maxWidth: parseOptionalPixelInput(maxWidthInput) ?? null,
                  maxHeight: parseOptionalPixelInput(maxHeightInput) ?? null,
                } satisfies ImageCompressorPresetSettings
              }
              onSelectPresetId={setActivePresetId}
              onApplyPreset={(preset: SavedPresetRecord) => {
                const parsed = parseImageCompressorPresetSettings(preset.settings);
                if (!parsed) return;
                setMode(parsed.mode);
                setQuality(parsed.quality);
                setTargetSizeInput(String(parsed.targetSizeValue));
                setTargetUnit(parsed.targetSizeUnit);
                setOutputFormat(parsed.outputFormat);
                setMaxWidthInput(
                  parsed.maxWidth ? String(parsed.maxWidth) : ""
                );
                setMaxHeightInput(
                  parsed.maxHeight ? String(parsed.maxHeight) : ""
                );
                invalidateResults();
              }}
            />
          </Suspense>

          {/* Batch Summary & ZIP Download Card */}
          {!isCompressingBatch && batchSummary && completedItems.length > 0 ? (
            <section
              aria-label="Batch compression summary"
              className="rounded-2xl border border-[#614035]/45 bg-[#FAF9F6] p-6 shadow-[0_14px_32px_-20px_rgba(10,9,8,0.2)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded bg-[#5F778A]/14 px-2 py-0.5 font-mono text-[11px] font-medium text-[#5F778A]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  BATCH READY
                </span>
                {batchSummary.saved > 0 ? (
                  <span className="rounded bg-[#9C1F12]/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#9C1F12]">
                    -{batchSummary.percent}% total
                  </span>
                ) : null}
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-[#B3AFA4]/50 bg-[#F4F4EF] p-3.5">
                <div>
                  <dt className="font-mono text-[10px] text-[#5F778A] uppercase">
                    Original Total
                  </dt>
                  <dd className="mt-0.5 font-mono text-sm font-semibold text-[#0A0908]">
                    {formatBytes(batchSummary.originalSum)}
                  </dd>
                </div>
                <div>
                  <dt className="font-mono text-[10px] text-[#5F778A] uppercase">
                    Final Total
                  </dt>
                  <dd className="mt-0.5 font-mono text-sm font-semibold text-[#0A0908]">
                    {formatBytes(batchSummary.finalSum)}
                  </dd>
                </div>
              </dl>

              <p className="mt-3 text-xs text-[#57524B]">
                {batchSummary.saved > 0
                  ? `Saved ${formatBytes(batchSummary.saved)} across ${completedItems.length} ${completedItems.length === 1 ? "image" : "images"}.`
                  : `${completedItems.length} ${completedItems.length === 1 ? "image" : "images"} ready to download.`}
              </p>

              <div className="mt-4 space-y-2.5">
                <button
                  type="button"
                  disabled={isBuildingZip}
                  onClick={handleDownloadZip}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#0A0908] px-4 py-2.5 text-sm font-medium text-[#F4F4EF] transition-colors hover:bg-[#614035] disabled:opacity-60"
                >
                  {isBuildingZip ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Creating ZIP...
                    </>
                  ) : (
                    <>
                      <Archive className="h-4 w-4" aria-hidden="true" />
                      Download All as ZIP
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={clearAll}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-[#B3AFA4]/65 bg-[#F2ECE0] px-4 py-2 text-xs font-medium text-[#0A0908] transition-colors hover:border-[#614035]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Compress Another Batch
                </button>
              </div>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
