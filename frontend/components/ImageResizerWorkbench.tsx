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
  Lock,
  Maximize2,
  Plus,
  RotateCcw,
  Trash2,
  Unlock,
  Upload,
  X,
} from "lucide-react";
import { usePrivateSave } from "./PrivateFiles";
import { useAuth } from "@/components/AuthProvider";
import { ToolPresetPanel } from "@/components/ToolPresetPanel";
import type {
  ImageResizerPresetSettings,
  SavedPresetRecord,
} from "@/lib/api";
import {
  parseImageResizerPresetSettings,
  recordToolHistorySafe,
} from "@/lib/workspaceApi";
import {
  DEFAULT_JPEG_BACKGROUND,
  JPEG_BACKGROUND_SWATCHES,
  MAX_RESIZE_DIMENSION,
  MAX_RESIZE_PERCENTAGE,
  MIN_RESIZE_DIMENSION,
  MIN_RESIZE_PERCENTAGE,
  PERCENTAGE_PRESETS,
  RESIZE_DIMENSION_PRESETS,
  buildResizedImageFilename,
  calculateLinkedDimension,
  createResizedZipBlob,
  extensionForMimeType,
  formatBytes,
  inspectImageFile,
  normalizeHexColor,
  parsePositiveIntegerInput,
  parsePositiveNumberInput,
  resizeImageFile,
  resolveResizePlan,
  type AspectAnchor,
  type ImageDimensions,
  type ResizeFitMode,
  type ResizeMethod,
  type ResizeOutputFormat,
  type ResizeSettings,
  type ResizeSizeDelta,
} from "@/lib/imageResize";

import { parseTargetSizeInput, type TargetSizeUnit } from "@/lib/imageCompress";

interface ImageResizeResultState {
  downloadUrl: string;
  previewUrl: string;
  downloadFilename: string;
  downloadBlob: Blob;
  originalSize: number;
  outputSize: number;
  originalDimensions: ImageDimensions;
  outputDimensions: ImageDimensions;
  outputMimeType: string;
  sizeDelta: ResizeSizeDelta;
  targetSizeBytes?: number;
  targetReached?: boolean;
}

interface StagedResizeItem {
  id: string;
  file: File;
  name: string;
  size: number;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  dimensions: ImageDimensions;
  previewUrl: string;
  status: "ready" | "resizing" | "done" | "error";
  progress: number;
  errorMessage?: string;
  result?: ImageResizeResultState;
}

const FORMAT_OPTIONS: Array<{
  value: ResizeOutputFormat;
  label: string;
  hint: string;
}> = [
  {
    value: "original",
    label: "Original format",
    hint: "Preserves PNG & WebP transparency",
  },
  {
    value: "image/jpeg",
    label: "JPEG",
    hint: "Ideal for photos with solid background",
  },
  {
    value: "image/png",
    label: "PNG",
    hint: "Lossless sharp edges & transparency",
  },
  {
    value: "image/webp",
    label: "WebP",
    hint: "Modern web format with transparency",
  },
];

const METHOD_TABS: Array<{ value: ResizeMethod; label: string }> = [
  { value: "dimensions", label: "Dimensions" },
  { value: "percentage", label: "Percentage" },
  { value: "preset", label: "Presets" },
];

export function ImageResizerWorkbench() {
  const { authenticated, user } = useAuth();
  const privateFiles = usePrivateSave(user?.id);
  const [items, setItems] = useState<StagedResizeItem[]>([]);
  const [method, setMethod] = useState<ResizeMethod>("dimensions");
  const [widthInput, setWidthInput] = useState("1200");
  const [heightInput, setHeightInput] = useState("800");
  const [lockAspectRatio, setLockAspectRatio] = useState(true);
  const [aspectAnchor, setAspectAnchor] = useState<AspectAnchor>("width");
  const [fitMode, setFitMode] = useState<ResizeFitMode>("cover");
  const [percentageInput, setPercentageInput] = useState("50");
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    RESIZE_DIMENSION_PRESETS[0].id
  );
  const [outputFormat, setOutputFormat] =
    useState<ResizeOutputFormat>("original");
  const [jpegBackground, setJpegBackground] = useState<string>(
    DEFAULT_JPEG_BACKGROUND
  );
  const [limitFileSize, setLimitFileSize] = useState(false);
  const [targetSizeInput, setTargetSizeInput] = useState("100");
  const [targetSizeUnit, setTargetSizeUnit] = useState<TargetSizeUnit>("KB");
  const parsedTarget = useMemo(() => parseTargetSizeInput(targetSizeInput, targetSizeUnit), [targetSizeInput, targetSizeUnit]);
  const targetSizeBytes = limitFileSize ? parsedTarget?.bytes : undefined;
  const [activePresetId, setActivePresetId] = useState<string | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [isInspecting, setIsInspecting] = useState(false);
  const [isResizingBatch, setIsResizingBatch] = useState(false);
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

  const referenceDimensions: ImageDimensions | null =
    items.length > 0 ? items[0].dimensions : null;

  const activePreset = useMemo(
    () =>
      RESIZE_DIMENSION_PRESETS.find((preset) => preset.id === selectedPresetId) ??
      RESIZE_DIMENSION_PRESETS[0],
    [selectedPresetId]
  );

  const parsedWidth = useMemo(
    () => parsePositiveIntegerInput(widthInput),
    [widthInput]
  );
  const parsedHeight = useMemo(
    () => parsePositiveIntegerInput(heightInput),
    [heightInput]
  );
  const parsedPercentage = useMemo(
    () => parsePositiveNumberInput(percentageInput),
    [percentageInput]
  );

  const resolvedSettings = useMemo<ResizeSettings>(() => {
    if (method === "percentage") {
      return {
        method: "percentage",
        lockAspectRatio: true,
        percentage: parsedPercentage ?? undefined,
        outputFormat,
        jpegBackgroundColor: jpegBackground,
        targetSizeBytes,
      };
    }

    if (method === "preset") {
      return {
        method: "preset",
        width: activePreset.width,
        height: activePreset.height,
        lockAspectRatio: false,
        fitMode,
        outputFormat,
        jpegBackgroundColor: jpegBackground,
        targetSizeBytes,
      };
    }

    return {
      method: "dimensions",
      width: parsedWidth ?? undefined,
      height: parsedHeight ?? undefined,
      lockAspectRatio,
      aspectAnchor,
      fitMode: lockAspectRatio ? "exact" : fitMode,
      outputFormat,
      jpegBackgroundColor: jpegBackground,
      targetSizeBytes,
    };
  }, [
    method,
    parsedPercentage,
    parsedWidth,
    parsedHeight,
    lockAspectRatio,
    aspectAnchor,
    fitMode,
    activePreset,
    outputFormat,
    jpegBackground,
    targetSizeBytes,
  ]);

  const settingsValidationError = useMemo(() => {
    if (limitFileSize && !parsedTarget) return "Enter a maximum output size between 1 KB and 100 MB.";
    if (method === "percentage") {
      if (
        parsedPercentage === null ||
        parsedPercentage < MIN_RESIZE_PERCENTAGE ||
        parsedPercentage > MAX_RESIZE_PERCENTAGE
      ) {
        return `Enter a percentage between ${MIN_RESIZE_PERCENTAGE}% and ${MAX_RESIZE_PERCENTAGE}%.`;
      }
      return null;
    }

    if (method === "dimensions") {
      if (lockAspectRatio) {
        const primary =
          aspectAnchor === "height"
            ? parsedHeight ?? parsedWidth
            : parsedWidth ?? parsedHeight;
        if (
          primary === null ||
          primary < MIN_RESIZE_DIMENSION ||
          primary > MAX_RESIZE_DIMENSION
        ) {
          return `Enter a target dimension between ${MIN_RESIZE_DIMENSION} and ${MAX_RESIZE_DIMENSION.toLocaleString()} px.`;
        }
        return null;
      }

      if (
        parsedWidth === null ||
        parsedHeight === null ||
        parsedWidth < MIN_RESIZE_DIMENSION ||
        parsedHeight < MIN_RESIZE_DIMENSION ||
        parsedWidth > MAX_RESIZE_DIMENSION ||
        parsedHeight > MAX_RESIZE_DIMENSION
      ) {
        return `Enter both width and height between ${MIN_RESIZE_DIMENSION} and ${MAX_RESIZE_DIMENSION.toLocaleString()} px.`;
      }
    }

    return null;
  }, [
    method,
    parsedPercentage,
    lockAspectRatio,
    aspectAnchor,
    parsedWidth,
    parsedHeight,
    limitFileSize,
    parsedTarget,
  ]);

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

  const batchSummary = useMemo(() => {
    if (completedItems.length === 0) {
      return null;
    }
    let originalSum = 0;
    let finalSum = 0;
    for (const item of completedItems) {
      const res = item.result!;
      originalSum += res.originalSize;
      finalSum += res.outputSize;
    }
    return { originalSum, finalSum };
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

  const syncDimensionsToReference = useCallback(
    (refDims: ImageDimensions) => {
      setWidthInput(String(refDims.width));
      setHeightInput(String(refDims.height));
      setAspectAnchor("width");
    },
    []
  );

  const addImages = useCallback(
    async (incoming: FileList | File[]) => {
      const fileArray = Array.from(incoming);
      if (fileArray.length === 0) {
        return;
      }

      setIsInspecting(true);
      setErrors([]);

      const nextItems: StagedResizeItem[] = [];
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
            err instanceof Error
              ? err.message
              : `Could not read "${file.name}".`
          );
        }
      }

      if (nextItems.length > 0) {
        setItems((prev) => {
          const merged = [...prev, ...nextItems];
          if (prev.length === 0 && !activePresetId) {
            syncDimensionsToReference(nextItems[0].dimensions);
          }
          return merged;
        });
      }

      if (nextErrors.length > 0) {
        setErrors(nextErrors);
      }

      setIsInspecting(false);
    },
    [activePresetId, createManagedUrl, syncDimensionsToReference]
  );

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

  const handleWidthChange = (raw: string) => {
    setWidthInput(raw);
    setAspectAnchor("width");
    invalidateResults();

    if (lockAspectRatio && referenceDimensions) {
      const val = parsePositiveIntegerInput(raw);
      if (val !== null) {
        const linked = calculateLinkedDimension({
          changedAxis: "width",
          value: val,
          originalWidth: referenceDimensions.width,
          originalHeight: referenceDimensions.height,
        });
        if (linked) {
          setHeightInput(String(linked.height));
        }
      }
    }
  };

  const handleHeightChange = (raw: string) => {
    setHeightInput(raw);
    setAspectAnchor("height");
    invalidateResults();

    if (lockAspectRatio && referenceDimensions) {
      const val = parsePositiveIntegerInput(raw);
      if (val !== null) {
        const linked = calculateLinkedDimension({
          changedAxis: "height",
          value: val,
          originalWidth: referenceDimensions.width,
          originalHeight: referenceDimensions.height,
        });
        if (linked) {
          setWidthInput(String(linked.width));
        }
      }
    }
  };

  const handleToggleAspectLock = () => {
    const nextLock = !lockAspectRatio;
    setLockAspectRatio(nextLock);
    invalidateResults();

    if (nextLock && referenceDimensions) {
      const currentW = parsePositiveIntegerInput(widthInput);
      const currentH = parsePositiveIntegerInput(heightInput);
      if (aspectAnchor === "height" && currentH !== null) {
        const linked = calculateLinkedDimension({
          changedAxis: "height",
          value: currentH,
          originalWidth: referenceDimensions.width,
          originalHeight: referenceDimensions.height,
        });
        if (linked) {
          setWidthInput(String(linked.width));
        }
      } else if (currentW !== null) {
        const linked = calculateLinkedDimension({
          changedAxis: "width",
          value: currentW,
          originalWidth: referenceDimensions.width,
          originalHeight: referenceDimensions.height,
        });
        if (linked) {
          setHeightInput(String(linked.height));
        }
      } else {
        syncDimensionsToReference(referenceDimensions);
      }
    }
  };

  const handleResizeAll = async () => {
    if (items.length === 0 || isResizingBatch) {
      return;
    }

    if (settingsValidationError) {
      setErrors([settingsValidationError]);
      return;
    }

    setErrors([]);
    setIsResizingBatch(true);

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
    let totalOriginalBytes = 0;
    let totalOutputBytes = 0;
    let lastOutW: number | undefined;
    let lastOutH: number | undefined;

    for (const target of snapshot) {
      setItems((prev) =>
        prev.map((item) =>
          item.id === target.id
            ? { ...item, status: "resizing", progress: 10 }
            : item
        )
      );

      try {
        const resized = await resizeImageFile(
          target.file,
          target.mimeType,
          target.dimensions,
          resolvedSettings,
          (percent) => {
            setItems((prev) =>
              prev.map((item) =>
                item.id === target.id ? { ...item, progress: percent } : item
              )
            );
          }
        );

        const previewUrl = createManagedUrl(resized.blob);
        const downloadFilename = buildResizedImageFilename(
          target.name,
          resized.outputMimeType,
          resized.outputDimensions
        );

        await privateFiles.save(resized.blob, downloadFilename);
        const resultState: ImageResizeResultState = {
          downloadUrl: previewUrl,
          previewUrl,
          downloadFilename,
          downloadBlob: resized.blob,
          originalSize: resized.originalSize,
          outputSize: resized.outputSize,
          originalDimensions: resized.originalDimensions,
          outputDimensions: resized.outputDimensions,
          outputMimeType: resized.outputMimeType,
          sizeDelta: resized.sizeDelta,
          targetSizeBytes: resized.targetSizeBytes,
          targetReached: resized.targetReached,
        };

        successCount += 1;
        totalOriginalBytes += resized.originalSize;
        totalOutputBytes += resized.outputSize;
        lastOutW = resized.outputDimensions.width;
        lastOutH = resized.outputDimensions.height;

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
            : `Failed to resize "${target.name}".`;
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
      void recordToolHistorySafe({
        toolId: "image-resizer",
        action: "resize-image",
        itemCount: successCount,
        presetId: activePresetId,
        summary: {
          method,
          outputFormat,
          targetWidth: lastOutW,
          targetHeight: lastOutH,
          totalOriginalBytes,
          totalOutputBytes,
        },
      });
    }

    setIsResizingBatch(false);
  };

  const handleDownloadZip = async () => {
    if (completedItems.length === 0) {
      return;
    }

    setIsBuildingZip(true);
    try {
      const zipBlob = await createResizedZipBlob(
        completedItems.map((item) => ({
          filename: item.result!.downloadFilename,
          blob: item.result!.downloadBlob,
        }))
      );
      const url = URL.createObjectURL(zipBlob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "toolnest-resized-images.zip";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setErrors([
        err instanceof Error
          ? err.message
          : "Unable to package resized images into a ZIP archive.",
      ]);
    } finally {
      setIsBuildingZip(false);
    }
  };

  const handleDragEnter = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "copy";
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      void addImages(event.dataTransfer.files);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files.length > 0) {
      void addImages(event.target.files);
    }
    event.target.value = "";
  };

  const canStartResize =
    items.length > 0 && !isResizingBatch && settingsValidationError === null;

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
        {/* Left Bench: Upload Dropzone + Image Queue & Results */}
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
              aria-label="Browse image files to resize"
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
                  Upload one or multiple images to resize cleanly in your browser.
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
                  disabled={isInspecting || isResizingBatch}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#B3AFA4]/75 bg-[#F2ECE0] px-4 py-2 text-xs font-medium text-[#0A0908] transition-colors hover:border-[#614035] disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  Browse Images
                </button>
              </div>
            )}
          </div>

          {/* Staged Image Queue & Results */}
          {items.length > 0 ? (
            <section
              aria-label="Uploaded images to resize"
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
                  disabled={isResizingBatch}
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

                  let plannedLabel: string | null = null;
                  if (!settingsValidationError) {
                    try {
                      const plan = resolveResizePlan(
                        item.dimensions,
                        resolvedSettings
                      );
                      plannedLabel = `${plan.width} × ${plan.height} px`;
                    } catch {
                      plannedLabel = null;
                    }
                  }

                  return (
                    <li
                      key={item.id}
                      className="rounded-xl border border-[#B3AFA4]/55 bg-[#F4F4EF] p-4 sm:p-5"
                    >
                      {/* Top Staged File Header */}
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3.5">
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#B3AFA4]/55 bg-[#F2ECE0] p-1">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={item.previewUrl}
                              alt={`Preview of ${item.name}`}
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
                              {plannedLabel && item.status === "ready" ? (
                                <span className="text-[#A56041]">
                                  {" "}
                                  → {plannedLabel}
                                </span>
                              ) : null}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={isResizingBatch}
                          onClick={() => removeItem(item.id)}
                          aria-label={`Remove ${item.name}`}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#B3AFA4]/55 bg-[#FAF9F6] text-[#57524B] transition-colors hover:border-[#9C1F12]/50 hover:bg-[#9C1F12]/8 hover:text-[#9C1F12] disabled:opacity-40"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {/* Progress Bar */}
                      {item.status === "resizing" ? (
                        <div className="mt-4 rounded-lg border border-[#B3AFA4]/45 bg-[#FAF9F6] p-3">
                          <div className="flex items-center justify-between text-xs text-[#0A0908]">
                            <span>Resizing locally via Canvas...</span>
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

                      {/* Original vs Resized Result Panel */}
                      {item.status === "done" && res ? (
                        <div className="mt-4 space-y-4 border-t border-[#B3AFA4]/40 pt-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0A0908]">
                              <CheckCircle2
                                className="h-4 w-4 text-[#614035]"
                                aria-hidden="true"
                              />
                              Image resized to {res.outputDimensions.width} ×{" "}
                              {res.outputDimensions.height} px
                            </span>

                            {res.sizeDelta.direction === "smaller" ? (
                              <span className="rounded bg-[#614035]/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#614035]">
                                -{res.sizeDelta.percentChange}% smaller
                              </span>
                            ) : res.sizeDelta.direction === "larger" ? (
                              <span className="rounded bg-[#5F778A]/14 px-2 py-0.5 font-mono text-[11px] font-medium text-[#5F778A]">
                                +{res.sizeDelta.percentChange}% size
                              </span>
                            ) : (
                              <span className="rounded bg-[#5F778A]/12 px-2 py-0.5 font-mono text-[11px] font-medium text-[#5F778A]">
                                Same size
                              </span>
                            )}
                          </div>

                          {res.targetSizeBytes !== undefined && <p role="status" className="text-sm">
                            {res.targetReached
                              ? `File size limit met: ${formatBytes(res.outputSize)} (maximum ${formatBytes(res.targetSizeBytes)}).`
                              : `Closest result: ${formatBytes(res.outputSize)}. This exceeds your ${formatBytes(res.targetSizeBytes)} limit. Try JPEG or a higher limit.`}
                          </p>}
                          {/* Dimension & File Size Comparison Grid */}
                          <dl className="grid grid-cols-2 gap-2.5 rounded-lg border border-[#B3AFA4]/50 bg-[#FAF9F6] p-3 sm:grid-cols-4">
                            <div>
                              <dt className="font-mono text-[10px] text-[#5F778A] uppercase">
                                Original Dimensions
                              </dt>
                              <dd className="mt-0.5 font-mono text-xs font-semibold text-[#0A0908]">
                                {res.originalDimensions.width} ×{" "}
                                {res.originalDimensions.height} px
                              </dd>
                            </div>
                            <div>
                              <dt className="font-mono text-[10px] text-[#5F778A] uppercase">
                                New Dimensions
                              </dt>
                              <dd className="mt-0.5 font-mono text-xs font-semibold text-[#A56041]">
                                {res.outputDimensions.width} ×{" "}
                                {res.outputDimensions.height} px
                              </dd>
                            </div>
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
                                Final Size
                              </dt>
                              <dd className="mt-0.5 font-mono text-xs font-semibold text-[#0A0908]">
                                {formatBytes(res.outputSize)}
                              </dd>
                            </div>
                          </dl>

                          {/* Side-by-Side Original & Resized Visual Previews */}
                          <div className="grid gap-3 sm:grid-cols-2">
                            <div className="rounded-lg border border-[#B3AFA4]/50 bg-[#FAF9F6] p-3">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-mono text-[#5F778A] uppercase">
                                  Original Preview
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
                                {res.originalDimensions.width} ×{" "}
                                {res.originalDimensions.height} px ·{" "}
                                {extensionForMimeType(item.mimeType).toUpperCase()}
                              </p>
                            </div>

                            <div className="rounded-lg border border-[#B3AFA4]/50 bg-[#FAF9F6] p-3">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-mono text-[#614035] uppercase">
                                  Resized Preview
                                </span>
                                <span className="font-mono font-medium text-[#0A0908]">
                                  {formatBytes(res.outputSize)}
                                </span>
                              </div>
                              <div className="mt-2 flex h-36 items-center justify-center overflow-hidden rounded border border-[#B3AFA4]/35 bg-[#F2ECE0] p-2">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={res.previewUrl}
                                  alt={`Resized ${item.name}`}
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

                          <div className="flex flex-wrap items-center justify-between gap-2.5">
                            <p
                              title={res.downloadFilename}
                              className="max-w-xs truncate font-mono text-[11px] text-[#57524B]"
                            >
                              {res.downloadFilename}
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              <ImagePreview url={res.downloadUrl} name={res.downloadFilename} />
                              <a
                                href={res.downloadUrl}
                                download={res.downloadFilename}
                                className="inline-flex items-center gap-1.5 rounded-full bg-[#0A0908] px-4 py-2 text-xs font-medium text-[#F4F4EF] transition-colors hover:bg-[#614035]"
                              >
                                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                Download Resized Image
                              </a>
                              <button
                                type="button"
                                onClick={clearAll}
                                className="inline-flex items-center gap-1.5 rounded-full border border-[#B3AFA4]/65 bg-[#F2ECE0] px-3.5 py-2 text-xs font-medium text-[#0A0908] transition-colors hover:border-[#614035]"
                              >
                                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                Resize Another Image
                              </button>
                            </div>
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

        {/* Right Controls Dock */}
        <aside className="min-w-0 space-y-5 lg:sticky lg:top-24 lg:col-span-4">
          <div className="rounded-2xl border border-[#B3AFA4]/65 bg-[#FAF9F6] p-6">
            <div className="border-b border-[#B3AFA4]/40 pb-4">
              <p className="font-mono text-[11px] font-medium tracking-[0.09em] text-[#5F778A] uppercase">
                Resize Settings
              </p>
              <h2 className="mt-1 font-serif text-xl font-normal text-[#0A0908]">
                Dimensions, scale & format
              </h2>
            </div>

            {/* Method Selector */}
            <div className="mt-5">
              <p className="text-xs font-medium text-[#0A0908]">Resize by</p>
              <div
                role="tablist"
                aria-label="Resize method"
                className="mt-2 grid grid-cols-3 gap-1 rounded-xl border border-[#B3AFA4]/55 bg-[#F2ECE0] p-1"
              >
                {METHOD_TABS.map((tab) => {
                  const selected = method === tab.value;
                  return (
                    <button
                      key={tab.value}
                      type="button"
                      role="tab"
                      disabled={isResizingBatch}
                      aria-selected={selected}
                      onClick={() => {
                        setMethod(tab.value);
                        invalidateResults();
                      }}
                      className={`rounded-lg px-2 py-2 text-xs font-medium transition-colors ${
                        selected
                          ? "bg-[#FAF9F6] text-[#0A0908] shadow-xs"
                          : "text-[#57524B] hover:text-[#0A0908]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* A. Custom Pixel Dimensions */}
            {method === "dimensions" ? (
              <div className="mt-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#0A0908]">
                    Custom dimensions (px)
                  </span>
                  {referenceDimensions ? (
                    <button
                      type="button"
                      disabled={isResizingBatch}
                      onClick={() => {
                        syncDimensionsToReference(referenceDimensions);
                        invalidateResults();
                      }}
                      className="font-mono text-[10px] font-medium text-[#614035] underline decoration-[#A56041] underline-offset-2 hover:text-[#0A0908]"
                    >
                      Reset ({referenceDimensions.width}×{referenceDimensions.height})
                    </button>
                  ) : null}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="resize-width-input"
                      className="block font-mono text-[10px] text-[#5F778A] uppercase"
                    >
                      Width (px)
                    </label>
                    <input
                      id="resize-width-input"
                      type="number"
                      min={MIN_RESIZE_DIMENSION}
                      max={MAX_RESIZE_DIMENSION}
                      disabled={isResizingBatch}
                      value={widthInput}
                      onChange={(event) => handleWidthChange(event.target.value)}
                      placeholder="Width"
                      className="mt-1 w-full rounded-lg border border-[#B3AFA4]/75 bg-[#F4F4EF] px-3 py-2 font-mono text-xs text-[#0A0908] placeholder:text-[#B3AFA4] focus:border-[#A56041] focus:ring-2 focus:ring-[#A56041]/20 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="resize-height-input"
                      className="block font-mono text-[10px] text-[#5F778A] uppercase"
                    >
                      Height (px)
                    </label>
                    <input
                      id="resize-height-input"
                      type="number"
                      min={MIN_RESIZE_DIMENSION}
                      max={MAX_RESIZE_DIMENSION}
                      disabled={isResizingBatch}
                      value={heightInput}
                      onChange={(event) => handleHeightChange(event.target.value)}
                      placeholder="Height"
                      className="mt-1 w-full rounded-lg border border-[#B3AFA4]/75 bg-[#F4F4EF] px-3 py-2 font-mono text-xs text-[#0A0908] placeholder:text-[#B3AFA4] focus:border-[#A56041] focus:ring-2 focus:ring-[#A56041]/20 focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isResizingBatch}
                  aria-pressed={lockAspectRatio}
                  onClick={handleToggleAspectLock}
                  className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                    lockAspectRatio
                      ? "border-[#A56041] bg-[#F2ECE0]/85 text-[#0A0908]"
                      : "border-[#B3AFA4]/60 bg-[#F4F4EF] text-[#57524B] hover:border-[#614035]/60"
                  }`}
                >
                  <span className="flex items-center gap-2 text-xs font-medium">
                    {lockAspectRatio ? (
                      <Lock
                        className="h-3.5 w-3.5 text-[#A56041]"
                        aria-hidden="true"
                      />
                    ) : (
                      <Unlock
                        className="h-3.5 w-3.5 text-[#5F778A]"
                        aria-hidden="true"
                      />
                    )}
                    {lockAspectRatio
                      ? "Aspect ratio locked"
                      : "Aspect ratio unlocked"}
                  </span>
                  <span className="font-mono text-[10px] text-[#614035]">
                    {lockAspectRatio ? "Unlock" : "Lock"}
                  </span>
                </button>

                {!lockAspectRatio ? (
                  <div className="rounded-xl border border-[#B3AFA4]/50 bg-[#F4F4EF] p-3">
                    <p className="font-mono text-[10px] text-[#5F778A] uppercase">
                      When Aspect Ratio Differs
                    </p>
                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { value: "cover", label: "Crop to Fit" },
                          { value: "exact", label: "Stretch" },
                        ] as const
                      ).map((opt) => {
                        const active = fitMode === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            disabled={isResizingBatch}
                            onClick={() => {
                              setFitMode(opt.value);
                              invalidateResults();
                            }}
                            className={`rounded-md border py-1.5 text-[11px] font-medium transition-colors ${
                              active
                                ? "border-[#A56041] bg-[#A56041] text-[#F4F4EF]"
                                : "border-[#B3AFA4]/55 bg-[#FAF9F6] text-[#57524B] hover:text-[#0A0908]"
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] leading-relaxed text-[#57524B]">
                    Scales proportionally without distortion. Unlock aspect ratio to
                    enter independent width and height values.
                  </p>
                )}
              </div>
            ) : null}

            {/* B. Resize Percentage */}
            {method === "percentage" ? (
              <div className="mt-5 space-y-3.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="resize-percentage-input"
                    className="text-xs font-medium text-[#0A0908]"
                  >
                    Scale by percentage
                  </label>
                  <span className="rounded bg-[#A56041]/12 px-2 py-0.5 font-mono text-xs font-semibold text-[#A56041]">
                    {parsedPercentage ? `${parsedPercentage}%` : "Custom"}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {PERCENTAGE_PRESETS.map((pct) => {
                    const active = parsedPercentage === pct;
                    return (
                      <button
                        key={pct}
                        type="button"
                        disabled={isResizingBatch}
                        onClick={() => {
                          setPercentageInput(String(pct));
                          invalidateResults();
                        }}
                        className={`rounded-md border py-1.5 font-mono text-[11px] transition-colors ${
                          active
                            ? "border-[#A56041] bg-[#A56041] font-semibold text-[#F4F4EF]"
                            : "border-[#B3AFA4]/55 bg-[#F4F4EF] text-[#57524B] hover:border-[#614035]/60 hover:text-[#0A0908]"
                        }`}
                      >
                        {pct}%
                      </button>
                    );
                  })}
                </div>

                <div>
                  <label
                    htmlFor="resize-percentage-input"
                    className="block font-mono text-[10px] text-[#5F778A] uppercase"
                  >
                    Custom Percentage ({MIN_RESIZE_PERCENTAGE}%–{MAX_RESIZE_PERCENTAGE}%)
                  </label>
                  <div className="mt-1 flex items-center rounded-lg border border-[#B3AFA4]/75 bg-[#F4F4EF] pr-3 focus-within:border-[#A56041] focus-within:ring-2 focus-within:ring-[#A56041]/20">
                    <input
                      id="resize-percentage-input"
                      type="number"
                      min={MIN_RESIZE_PERCENTAGE}
                      max={MAX_RESIZE_PERCENTAGE}
                      step="any"
                      disabled={isResizingBatch}
                      value={percentageInput}
                      onChange={(event) => {
                        setPercentageInput(event.target.value);
                        invalidateResults();
                      }}
                      placeholder="e.g. 75"
                      className="w-full bg-transparent px-3 py-2 font-mono text-xs text-[#0A0908] placeholder:text-[#B3AFA4] focus:outline-none"
                    />
                    <span className="font-mono text-xs font-medium text-[#57524B]">
                      %
                    </span>
                  </div>
                </div>
              </div>
            ) : null}

            {/* C. Preset Dimensions */}
            {method === "preset" ? (
              <div className="mt-5 space-y-3">
                <span className="block text-xs font-medium text-[#0A0908]">
                  Preset dimensions
                </span>
                <div className="space-y-1.5">
                  {RESIZE_DIMENSION_PRESETS.map((preset) => {
                    const active = selectedPresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={isResizingBatch}
                        onClick={() => {
                          setSelectedPresetId(preset.id);
                          setWidthInput(String(preset.width));
                          setHeightInput(String(preset.height));
                          invalidateResults();
                        }}
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors ${
                          active
                            ? "border-[#A56041] bg-[#F2ECE0]/85"
                            : "border-[#B3AFA4]/55 bg-[#F4F4EF] hover:border-[#614035]/60"
                        }`}
                      >
                        <div>
                          <span className="block text-xs font-semibold text-[#0A0908]">
                            {preset.label}
                          </span>
                          <span className="block text-[10px] text-[#57524B]">
                            {preset.note}
                          </span>
                        </div>
                        <span
                          className={`rounded px-2 py-0.5 font-mono text-[11px] font-medium ${
                            active
                              ? "bg-[#A56041] text-[#F4F4EF]"
                              : "bg-[#FAF9F6] text-[#614035]"
                          }`}
                        >
                          {preset.width} × {preset.height}
                        </span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    disabled={isResizingBatch}
                    onClick={() => {
                      setMethod("dimensions");
                      invalidateResults();
                    }}
                    className="flex w-full items-center justify-between rounded-xl border border-dashed border-[#B3AFA4] bg-[#FAF9F6] px-3 py-2 text-left text-xs font-medium text-[#614035] transition-colors hover:border-[#A56041] hover:text-[#0A0908]"
                  >
                    <span>Custom dimensions</span>
                    <span className="font-mono text-[10px] uppercase">Edit W × H →</span>
                  </button>
                </div>

                <div className="rounded-xl border border-[#B3AFA4]/50 bg-[#F4F4EF] p-3">
                  <p className="font-mono text-[10px] text-[#5F778A] uppercase">
                    Preset Framing
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { value: "cover", label: "Center Crop" },
                        { value: "exact", label: "Stretch" },
                      ] as const
                    ).map((opt) => {
                      const active = fitMode === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={isResizingBatch}
                          onClick={() => {
                            setFitMode(opt.value);
                            invalidateResults();
                          }}
                          className={`rounded-md border py-1.5 text-[11px] font-medium transition-colors ${
                            active
                              ? "border-[#A56041] bg-[#A56041] text-[#F4F4EF]"
                              : "border-[#B3AFA4]/55 bg-[#FAF9F6] text-[#57524B] hover:text-[#0A0908]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : null}

            {settingsValidationError ? (
              <p className="mt-3 rounded-lg border border-[#9C1F12]/35 bg-[#9C1F12]/6 px-3 py-2 text-[11px] text-[#9C1F12]">
                {settingsValidationError}
              </p>
            ) : null}

            <fieldset className="mt-6 min-w-0 space-y-3 rounded-xl border border-[#B3AFA4]/60 p-4" disabled={isResizingBatch}>
              <legend className="text-sm font-medium">File size for document uploads</legend>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={limitFileSize} onChange={event => {
                  setLimitFileSize(event.target.checked);
                  invalidateResults();
                }} className="accent-[#A56041]" />
                Limit output file size
              </label>
              {limitFileSize && <>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="min-w-0 flex-1 text-xs">Maximum output size
                    <input type="number" min="0.001" step="any" inputMode="decimal" value={targetSizeInput}
                      onChange={event => { setTargetSizeInput(event.target.value); invalidateResults(); }}
                      className="mt-1 block w-full min-w-0 rounded-lg border border-[#B3AFA4] p-2" />
                  </label>
                  <label className="text-xs">Size unit
                    <select value={targetSizeUnit} onChange={event => {
                      setTargetSizeUnit(event.target.value as TargetSizeUnit); invalidateResults();
                    }} className="mt-1 block rounded-lg border border-[#B3AFA4] p-2">
                      <option value="KB">KB</option><option value="MB">MB</option>
                    </select>
                  </label>
                </div>
                <p className="text-xs leading-relaxed">For example, reduce a 5–10 MB photo to 100 KB or less. JPEG is usually best for upload forms. Quality is reduced first, then dimensions if needed; check the final dimensions before uploading. The original file stays unchanged.</p>
              </>}
            </fieldset>

            {/* D. Output Format */}
            <fieldset className="mt-6 space-y-2" disabled={isResizingBatch}>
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
                        name="resize-output-format"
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

            {/* Optional JPEG Background Color */}
            {outputFormat === "image/jpeg" ? (
              <div className="mt-4 space-y-2.5 rounded-xl border border-[#B3AFA4]/60 bg-[#F2ECE0]/65 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="jpeg-bg-picker"
                    className="text-xs font-medium text-[#0A0908]"
                  >
                    JPEG background fill
                  </label>
                  <span className="font-mono text-[11px] text-[#614035]">
                    {normalizeHexColor(jpegBackground)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {JPEG_BACKGROUND_SWATCHES.map((swatch) => {
                    const active =
                      normalizeHexColor(jpegBackground) === swatch.color;
                    return (
                      <button
                        key={swatch.color}
                        type="button"
                        disabled={isResizingBatch}
                        onClick={() => {
                          setJpegBackground(swatch.color);
                          invalidateResults();
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          active
                            ? "border-[#A56041] bg-[#FAF9F6] text-[#0A0908]"
                            : "border-[#B3AFA4]/60 bg-[#F4F4EF] text-[#57524B] hover:text-[#0A0908]"
                        }`}
                      >
                        <span
                          className="h-3 w-3 rounded-full border border-[#B3AFA4]"
                          style={{ backgroundColor: swatch.color }}
                          aria-hidden="true"
                        />
                        {swatch.label}
                      </button>
                    );
                  })}

                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#B3AFA4]/60 bg-[#F4F4EF] px-2 py-1 text-[11px] font-medium text-[#57524B] hover:text-[#0A0908]">
                    <input
                      id="jpeg-bg-picker"
                      type="color"
                      disabled={isResizingBatch}
                      value={normalizeHexColor(jpegBackground)}
                      onChange={(event) => {
                        setJpegBackground(normalizeHexColor(event.target.value));
                        invalidateResults();
                      }}
                      className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
                    />
                    Custom
                  </label>
                </div>

                {hasPotentiallyTransparentSource ? (
                  <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-[#9C1F12]">
                    <AlertTriangle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    Transparent pixels in PNG/WebP images will be filled with{" "}
                    {normalizeHexColor(jpegBackground)}.
                  </p>
                ) : (
                  <p className="text-[11px] leading-relaxed text-[#57524B]">
                    Used behind transparent regions when converting PNG or WebP files
                    to JPEG.
                  </p>
                )}
              </div>
            ) : (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#B3AFA4]/55 bg-[#F2ECE0]/70 p-3 text-xs leading-relaxed text-[#57524B]">
                <Info
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#614035]"
                  aria-hidden="true"
                />
                <p>
                  High-quality progressive interpolation and EXIF orientation run
                  100% locally in your browser.
                </p>
              </div>
            )}

            <button
              type="button"
              disabled={!canStartResize}
              onClick={handleResizeAll}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#A56041] px-5 py-3 text-sm font-semibold text-[#F4F4EF] transition-colors hover:bg-[#8E4F33] disabled:cursor-not-allowed disabled:bg-[#B3AFA4]/55 disabled:text-[#57524B]"
            >
              {isResizingBatch ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Resizing {items.length}{" "}
                  {items.length === 1 ? "image" : "images"}...
                </>
              ) : (
                <>
                  <Maximize2 className="h-4 w-4" aria-hidden="true" />
                  {items.length > 1
                    ? `Resize All (${items.length})`
                    : "Resize Image"}
                </>
              )}
            </button>
          </div>

          <Suspense fallback={null}>
            <ToolPresetPanel
              toolId="image-resizer"
              activePresetId={activePresetId}
              disabled={isResizingBatch}
              currentSettings={
                {
                  method,
                  width: parsedWidth ?? null,
                  height: parsedHeight ?? null,
                  lockAspectRatio,
                  aspectAnchor,
                  fitMode,
                  percentage: parsedPercentage ?? null,
                  presetId: method === "preset" ? selectedPresetId : null,
                  outputFormat,
                  jpegBackgroundColor: normalizeHexColor(jpegBackground),
                  ...(targetSizeBytes === undefined ? {} : { targetSizeBytes }),
                } satisfies ImageResizerPresetSettings
              }
              onSelectPresetId={setActivePresetId}
              onApplyPreset={(preset: SavedPresetRecord) => {
                const parsed = parseImageResizerPresetSettings(preset.settings);
                if (!parsed) return;
                setMethod(parsed.method);
                if (parsed.width !== null) {
                  setWidthInput(String(parsed.width));
                }
                if (parsed.height !== null) {
                  setHeightInput(String(parsed.height));
                }
                setLockAspectRatio(parsed.lockAspectRatio);
                setAspectAnchor(parsed.aspectAnchor);
                setFitMode(parsed.fitMode);
                if (parsed.percentage !== null) {
                  setPercentageInput(String(parsed.percentage));
                }
                if (parsed.presetId) {
                  setSelectedPresetId(parsed.presetId);
                }
                setOutputFormat(parsed.outputFormat);
                setJpegBackground(parsed.jpegBackgroundColor);
                setLimitFileSize(parsed.targetSizeBytes !== undefined);
                if (parsed.targetSizeBytes !== undefined) {
                  setTargetSizeInput(String(parsed.targetSizeBytes / 1024));
                  setTargetSizeUnit("KB");
                }
                invalidateResults();
              }}
            />
          </Suspense>

          {/* Batch Summary & ZIP Download */}
          {!isResizingBatch && batchSummary && completedItems.length > 0 ? (
            <section
              aria-label="Batch resize summary"
              className="rounded-2xl border border-[#614035]/45 bg-[#FAF9F6] p-6 shadow-[0_14px_32px_-20px_rgba(10,9,8,0.2)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded bg-[#5F778A]/14 px-2 py-0.5 font-mono text-[11px] font-medium text-[#5F778A]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  RESIZE COMPLETE
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#614035]">
                  <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  {completedItems.length}{" "}
                  {completedItems.length === 1 ? "file" : "files"}
                </span>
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

              <div className="mt-4 space-y-2.5">
                {completedItems.length > 1 ? (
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
                ) : (
                  <a
                    href={completedItems[0].result!.downloadUrl}
                    download={completedItems[0].result!.downloadFilename}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#0A0908] px-4 py-2.5 text-sm font-medium text-[#F4F4EF] transition-colors hover:bg-[#614035]"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Download Resized Image
                  </a>
                )}

                <button
                  type="button"
                  onClick={clearAll}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-[#B3AFA4]/65 bg-[#F2ECE0] px-4 py-2 text-xs font-medium text-[#0A0908] transition-colors hover:border-[#614035]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Resize Another Image
                </button>
              </div>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
