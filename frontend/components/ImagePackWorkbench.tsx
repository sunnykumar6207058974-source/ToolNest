"use client";

import { ImagePreview } from "./OutputPreview";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Download, FolderArchive, ImagePlus, Save, X } from "lucide-react";
import { useAuth } from "./AuthProvider";
import { usePrivateSave } from "./PrivateFiles";
import { ProWorkspace } from "./ProWorkspace";
import { formatBytes } from "@/lib/imageCompress";
import {
  createImagePackZip,
  defaultPackSettings,
  generateImagePack,
  MAX_PACK_FILES,
  PACK_STORAGE_KEY,
  PACK_TEMPLATES,
  validatePackSettings,
  type PackFailure,
  type PackOutput,
  type PackSettings,
} from "@/lib/imagePack";

interface Recipe {
  id: string;
  name: string;
  settings: PackSettings;
}

type Preview = PackOutput & { url: string };

function subscribeRecipes(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("toolnest-recipes-changed", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("toolnest-recipes-changed", callback);
  };
}

function readRecipes() {
  try {
    return localStorage.getItem(PACK_STORAGE_KEY) || "[]";
  } catch {
    return "[]";
  }
}

function notifyRecipes() {
  window.dispatchEvent(new Event("toolnest-recipes-changed"));
}

function parseRecipes(raw: string): Recipe[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: Recipe[] = [];
    for (const item of parsed.slice(0, 10)) {
      try {
        if (
          typeof item?.id === "string" &&
          typeof item?.name === "string" &&
          item.name.length <= 60
        ) {
          valid.push({
            id: item.id,
            name: item.name,
            settings: validatePackSettings(item.settings),
          });
        }
      } catch {
        // Skip obsolete or invalid recipes.
      }
    }
    return valid;
  } catch {
    return [];
  }
}

const inputStyle =
  "mt-2 w-full min-w-0 rounded-xl border border-[#B3AFA4] bg-[#FAF9F6] px-3 py-2.5 text-base text-[#0A0908]";
const smallButton =
  "rounded-full border border-[#B3AFA4] bg-[#FAF9F6] px-4 py-2 text-sm font-medium hover:border-[#614035] disabled:opacity-50";

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function ImagePackWorkbench({
  initialTemplate = "shop",
}: {
  initialTemplate?: string;
}) {
  const { user } = useAuth();
  const privateFiles = usePrivateSave(user?.id);
  const [settings, setSettings] = useState<PackSettings>(() =>
    defaultPackSettings(initialTemplate)
  );
  const [brandLogo, setBrandLogo] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [outputs, setOutputs] = useState<Preview[]>([]);
  const [failures, setFailures] = useState<PackFailure[]>([]);
  const recipesRaw = useSyncExternalStore(
    subscribeRecipes,
    readRecipes,
    () => "[]"
  );
  const recipes = useMemo(() => parseRecipes(recipesRaw), [recipesRaw]);
  const [recipeName, setRecipeName] = useState("");
  const [customWidth, setCustomWidth] = useState("1200");
  const [customHeight, setCustomHeight] = useState("800");
  const [busy, setBusy] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [stale, setStale] = useState(false);

  const abort = useRef<AbortController | null>(null);
  const urls = useRef<string[]>([]);
  const alive = useRef(true);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      abort.current?.abort();
      urls.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const clearResults = () => {
    urls.current.forEach((url) => URL.revokeObjectURL(url));
    urls.current = [];
    setOutputs([]);
    setFailures([]);
    setProgress(0);
    setStale(false);
  };

  const change = (next: PackSettings) => {
    setSettings(next);
    setStale(outputs.length > 0);
    setError("");
    setNotice("");
  };

  const chooseFiles = (next: File[]) => {
    if (busy) return;
    if (next.length > MAX_PACK_FILES) {
      setError(`Choose up to ${MAX_PACK_FILES} images per batch.`);
      return;
    }
    if (next.reduce((sum, file) => sum + file.size, 0) > 200 * 1024 * 1024) {
      setError("Keep your batch under 200 MB.");
      return;
    }
    clearResults();
    setFiles(next);
    setError("");
    setNotice("");
  };

  const useSample = async () => {
    setBusy(true);
    setError("");
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 900;
      canvas.height = 650;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Sample images are unavailable in this browser.");
      }
      ctx.fillStyle = "#F2ECE0";
      ctx.fillRect(0, 0, 900, 650);
      ctx.fillStyle = "#A56041";
      ctx.beginPath();
      ctx.roundRect(290, 120, 320, 410, 32);
      ctx.fill();
      ctx.fillStyle = "#614035";
      ctx.fillRect(390, 70, 120, 70);
      ctx.fillStyle = "#FAF9F6";
      ctx.font = "32px Georgia";
      ctx.textAlign = "center";
      ctx.fillText("THE DAILY", 450, 310);
      ctx.font = "20px sans-serif";
      ctx.fillText("Sample product", 450, 350);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png")
      );
      canvas.width = 0;
      canvas.height = 0;
      if (!blob) {
        throw new Error("Could not create the sample image.");
      }
      clearResults();
      setFiles([
        new File([blob], "sample-product.png", { type: "image/png" }),
      ]);
      setNotice(
        "Sample image created on your device. Choose your outputs and generate a pack."
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create sample."
      );
    } finally {
      setBusy(false);
    }
  };

  const run = async () => {
    if (busy) return;
    setError("");
    setNotice("");
    try {
      validatePackSettings(settings);
    } catch (err) {
      setError((err as Error).message);
      return;
    }
    clearResults();
    setBusy(true);
    const controller = new AbortController();
    abort.current = controller;

    try {
      const result = await generateImagePack(
        files,
        settings,
        controller.signal,
        (done, total) => {
          if (alive.current) {
            setProgress(Math.round((done / total) * 100));
          }
        },
        brandLogo
      );
      if (!alive.current) return;

      const previews = result.outputs.map((output) => ({
        ...output,
        url: URL.createObjectURL(output.blob),
      }));
      urls.current = previews.map((output) => output.url);

      for (const output of previews) {
        await privateFiles.save(
          output.blob,
          output.path.split("/").pop() || output.path
        );
      }
      if (!alive.current) return;

      setOutputs(previews);
      setFailures(result.failures);
      setStale(false);
      if (!previews.length) {
        setError(
          "No images were exported. Check the file errors below and try again."
        );
      } else {
        setNotice(
          `${previews.length} images ready. Review the previews before downloading.`
        );
      }
    } catch (err) {
      if (alive.current) {
        setError(
          controller.signal.aborted
            ? "Export cancelled. Your source files are unchanged."
            : err instanceof Error
              ? err.message
              : "Export failed. Please try again."
        );
      }
    } finally {
      if (alive.current) setBusy(false);
      abort.current = null;
    }
  };

  const saveRecipe = () => {
    const name = recipeName.trim();
    if (!name) {
      setError("Name your recipe before saving.");
      return;
    }
    if (recipes.length >= 10) {
      setError(
        "This browser has 10 recipes. Delete one before saving another."
      );
      return;
    }
    try {
      const next = [
        ...recipes,
        {
          id: crypto.randomUUID(),
          name,
          settings: validatePackSettings(settings),
        },
      ];
      localStorage.setItem(PACK_STORAGE_KEY, JSON.stringify(next));
      notifyRecipes();
      setRecipeName("");
      setError("");
      setNotice(
        "Recipe saved on this device. It contains settings only, never your images."
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Browser storage is unavailable."
      );
    }
  };

  const deleteRecipe = (id: string) => {
    try {
      const next = recipes.filter((recipe) => recipe.id !== id);
      localStorage.setItem(PACK_STORAGE_KEY, JSON.stringify(next));
      notifyRecipes();
      setNotice("Recipe removed from this device.");
    } catch {
      setError("Your browser could not update saved recipes.");
    }
  };

  const addSize = () => {
    const width = Number(customWidth);
    const height = Number(customHeight);
    if (
      settings.sizes.some(
        (size) => size.width === width && size.height === height
      )
    ) {
      setError("That size is already in your pack.");
      return;
    }
    const next: PackSettings = {
      ...settings,
      sizes: [
        ...settings.sizes,
        { id: `custom-${width}-${height}`, label: "Custom", width, height },
      ],
    };
    try {
      change(validatePackSettings(next));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const downloadAll = async () => {
    setZipping(true);
    setError("");
    try {
      download(
        await createImagePackZip(outputs),
        "toolnest-image-pack.zip"
      );
    } catch {
      setError(
        "The ZIP could not be created. Download individual images or try a smaller batch."
      );
    } finally {
      setZipping(false);
    }
  };

  const totalSourceBytes = files.reduce((sum, file) => sum + file.size, 0);

  return (
    <div className="space-y-7">
      <div className="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="space-y-6">
          <section className="rounded-2xl border border-[#B3AFA4]/60 bg-[#FAF9F6] p-6 sm:p-8">
            <div className="mb-5 flex items-center gap-3">
              <ImagePlus
                className="h-6 w-6 text-[#A56041]"
                aria-hidden="true"
              />
              <h2 className="font-serif text-3xl">Start with your images</h2>
            </div>

            <div
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                chooseFiles(Array.from(event.dataTransfer.files));
              }}
              className="rounded-xl border border-dashed border-[#A56041] bg-[#F2ECE0] px-5 py-8 text-center"
            >
              <p className="text-base">Drop JPG, PNG, or WebP images here.</p>
              <p className="mt-2 text-sm leading-relaxed text-[#57524B]">
                Up to 20 images · 50 MB each · 200 MB per batch
              </p>
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                aria-label="Choose images for your pack"
                className="sr-only"
                disabled={busy}
                onChange={(event) => {
                  chooseFiles(Array.from(event.target.files || []));
                  event.target.value = "";
                }}
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInput.current?.click()}
                className="mt-5 rounded-full bg-[#0A0908] px-6 py-3 text-sm font-medium text-[#FAF9F6] hover:bg-[#614035] disabled:opacity-50"
              >
                Choose images
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={useSample}
                className="mx-auto mt-4 block text-sm font-medium text-[#614035] underline underline-offset-4 disabled:opacity-50"
              >
                Try a sample image
              </button>
            </div>

            {files.length > 0 && (
              <div className="mt-5">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-medium">
                    {files.length} source{" "}
                    {files.length === 1 ? "image" : "images"} ·{" "}
                    {formatBytes(totalSourceBytes)}
                  </p>
                  <button
                    type="button"
                    onClick={() => chooseFiles([])}
                    disabled={busy}
                    className="text-sm text-[#9C1F12] underline"
                  >
                    Clear
                  </button>
                </div>
                <ul className="mt-3 max-h-44 space-y-2 overflow-y-auto text-sm text-[#57524B]">
                  {files.map((file, i) => (
                    <li className="break-all" key={`${file.name}-${i}`}>
                      {file.name}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <p className="mt-5 text-sm leading-relaxed text-[#57524B]">
              {user
                ? privateFiles.message ||
                  "Exported images save privately to your dashboard."
                : "Guest images and results stay on this device."}{" "}
              Animated images export as a still frame.
            </p>
          </section>

          <section className="rounded-2xl border border-[#B3AFA4]/60 bg-[#FAF9F6] p-6 sm:p-8">
            <h2 className="font-serif text-2xl">Your repeatable recipes</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#57524B]">
              Save up to 10 recipes in this browser. These are separate from your
              account’s compressor and resizer presets.
            </p>
            <fieldset disabled={busy} className="mt-4">
              <label htmlFor="pack-recipe-name" className="text-sm font-medium">
                Recipe name
              </label>
              <input
                id="pack-recipe-name"
                maxLength={60}
                value={recipeName}
                onChange={(event) => setRecipeName(event.target.value)}
                placeholder="e.g. Summer product launch"
                className={inputStyle}
              />
              <button
                type="button"
                onClick={saveRecipe}
                className={`${smallButton} mt-3 inline-flex items-center gap-2`}
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                Save recipe
              </button>

              <ul className="mt-4 space-y-2">
                {recipes.map((recipe) => (
                  <li
                    key={recipe.id}
                    className="flex items-center gap-2 rounded-xl bg-[#F2ECE0] p-3"
                  >
                    <button
                      type="button"
                      className="min-w-0 flex-1 break-words text-left text-sm font-medium underline underline-offset-4"
                      onClick={() => {
                        change(recipe.settings);
                        setNotice(
                          `Loaded ${recipe.name}. Generate a new pack to apply it.`
                        );
                      }}
                    >
                      {recipe.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteRecipe(recipe.id)}
                      aria-label={`Delete recipe ${recipe.name}`}
                      className="rounded-lg p-2 text-[#9C1F12]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </fieldset>
          </section>
        </div>

        <section className="rounded-2xl border border-[#B3AFA4]/60 bg-[#FAF9F6] p-6 sm:p-8">
          <h2 className="font-serif text-3xl">Build your export pack</h2>
          <fieldset
            disabled={busy || zipping}
            className="mt-5 space-y-6 disabled:opacity-70"
          >
            <div
              className="grid gap-2 sm:grid-cols-3"
              aria-label="Starter recipes"
            >
              {PACK_TEMPLATES.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  onClick={() =>
                    change({
                      ...settings,
                      sizes: template.sizes.map((size) => ({ ...size })),
                    })
                  }
                  className="rounded-xl border border-[#B3AFA4]/60 bg-[#F2ECE0] p-3 text-left text-sm font-medium hover:border-[#A56041]"
                >
                  {template.name}
                  <span className="mt-1 block font-normal text-[#57524B]">
                    {template.sizes.length} sizes
                  </span>
                </button>
              ))}
            </div>

            <div>
              <h3 className="text-sm font-medium">Output sizes</h3>
              <ul className="mt-3 space-y-2">
                {settings.sizes.map((size) => (
                  <li
                    key={size.id}
                    className="flex items-center justify-between gap-3 rounded-xl bg-[#F4F4EF] px-4 py-3"
                  >
                    <div>
                      <span className="text-sm font-medium">{size.label}</span>
                      <span className="ml-2 text-sm text-[#57524B]">
                        {size.width} × {size.height}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={settings.sizes.length === 1}
                      aria-label={`Remove ${size.label} size`}
                      onClick={() =>
                        change({
                          ...settings,
                          sizes: settings.sizes.filter(
                            (entry) => entry.id !== size.id
                          ),
                        })
                      }
                      className="p-2 text-[#9C1F12] disabled:opacity-30"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>

              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="text-sm">
                  Custom width (px)
                  <input
                    type="number"
                    min="16"
                    max="4096"
                    value={customWidth}
                    onChange={(event) => setCustomWidth(event.target.value)}
                    className={inputStyle}
                  />
                </label>
                <label className="text-sm">
                  Custom height (px)
                  <input
                    type="number"
                    min="16"
                    max="4096"
                    value={customHeight}
                    onChange={(event) => setCustomHeight(event.target.value)}
                    className={inputStyle}
                  />
                </label>
              </div>
              <button
                type="button"
                onClick={addSize}
                disabled={settings.sizes.length >= 6}
                className={`${smallButton} mt-3`}
              >
                Add size
              </button>
            </div>

            <fieldset>
              <legend className="text-sm font-medium">Fit to each size</legend>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {[
                  {
                    value: "contain",
                    label: "Keep the whole image",
                    note: "Add a background around it.",
                  },
                  {
                    value: "cover",
                    label: "Fill and center crop",
                    note: "Edges may be trimmed.",
                  },
                ].map((option) => (
                  <label
                    key={option.value}
                    className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#B3AFA4]/60 p-3"
                  >
                    <input
                      type="radio"
                      name="pack-fit"
                      value={option.value}
                      checked={settings.fit === option.value}
                      onChange={() =>
                        change({
                          ...settings,
                          fit: option.value as PackSettings["fit"],
                        })
                      }
                      className="mt-1 accent-[#614035]"
                    />
                    <span className="text-sm font-medium">
                      {option.label}
                      <span className="mt-1 block font-normal text-[#57524B]">
                        {option.note}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend className="text-sm font-medium">Export format</legend>
              <div className="mt-3 flex flex-wrap gap-4">
                {[
                  ["image/jpeg", "JPEG"],
                  ["image/webp", "WebP"],
                  ["image/png", "PNG"],
                ].map(([value, label]) => (
                  <label key={value} className="flex items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name="pack-format"
                      checked={settings.format === value}
                      onChange={() =>
                        change({
                          ...settings,
                          format: value as PackSettings["format"],
                        })
                      }
                      className="accent-[#614035]"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>

            {settings.format !== "image/png" && (
              <label className="block text-sm font-medium">
                Quality: {Math.round(settings.quality * 100)}%
                <input
                  type="range"
                  aria-label="Export quality"
                  min="30"
                  max="100"
                  value={Math.round(settings.quality * 100)}
                  onChange={(event) =>
                    change({
                      ...settings,
                      quality: Number(event.target.value) / 100,
                    })
                  }
                  className="mt-3 w-full accent-[#614035]"
                />
                <span className="mt-1 block font-normal text-[#57524B]">
                  Lower quality usually makes smaller files. Review the output
                  before publishing.
                </span>
              </label>
            )}

            <label className="flex items-center justify-between gap-4 text-sm font-medium">
              Background color
              <input
                aria-label="Background color"
                type="color"
                value={settings.background}
                onChange={(event) =>
                  change({ ...settings, background: event.target.value })
                }
                className="h-10 w-16 rounded border border-[#B3AFA4]"
              />
            </label>
            <p className="!mt-2 text-sm text-[#57524B]">
              All exports use a solid background, including transparent source
              images.
            </p>

            <label className="block text-sm font-medium">
              Filename prefix (optional)
              <input
                maxLength={50}
                value={settings.prefix}
                onChange={(event) =>
                  change({ ...settings, prefix: event.target.value })
                }
                placeholder="e.g. summer-collection"
                className={inputStyle}
              />
            </label>

            <label className="block text-sm font-medium">
              Text watermark (optional)
              <input
                maxLength={80}
                value={settings.watermark}
                onChange={(event) =>
                  change({ ...settings, watermark: event.target.value })
                }
                placeholder="e.g. Your studio name"
                className={inputStyle}
              />
              <span className="mt-2 block font-normal text-[#57524B]">
                Placed in the bottom-right corner of every image.
              </span>
            </label>
          </fieldset>

          <div className="mt-7 border-t border-[#B3AFA4]/50 pt-5">
            <p className="mb-4 text-sm text-[#57524B]">
              {files.length} source {files.length === 1 ? "image" : "images"} ×{" "}
              {settings.sizes.length} sizes ={" "}
              <strong className="text-[#0A0908]">
                {files.length * settings.sizes.length} exports
              </strong>
            </p>
            <button
              type="button"
              onClick={run}
              disabled={busy || zipping || !files.length}
              className="w-full rounded-full bg-[#0A0908] px-6 py-3.5 text-base font-medium text-[#FAF9F6] hover:bg-[#614035] disabled:opacity-40"
            >
              {busy ? `Processing… ${progress}%` : "Generate image pack"}
            </button>
            {busy && (
              <button
                type="button"
                onClick={() => abort.current?.abort()}
                className={`${smallButton} mt-3 w-full`}
              >
                Cancel export
              </button>
            )}
          </div>
        </section>
      </div>

      <ProWorkspace
        settings={settings}
        onApply={change}
        onLogo={(logo) => {
          setBrandLogo(logo);
          setStale(outputs.length > 0);
        }}
      />

      {brandLogo && (
        <button
          className={smallButton}
          disabled={busy}
          onClick={() => {
            setBrandLogo("");
            setStale(outputs.length > 0);
          }}
        >
          Remove workspace logo from this run
        </button>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-[#9C1F12]/25 bg-[#FAF9F6] p-4 text-base text-[#9C1F12]"
        >
          {error}
        </p>
      )}

      <p role="status" aria-live="polite" className="text-base text-[#614035]">
        {notice}
      </p>

      {busy && (
        <progress
          aria-label="Image pack progress"
          value={progress}
          max={100}
          className="h-2 w-full accent-[#A56041]"
        />
      )}

      {failures.length > 0 && (
        <section
          aria-label="Export errors"
          className="rounded-xl border border-[#9C1F12]/25 p-5"
        >
          <h2 className="font-medium">Some files could not finish</h2>
          <ul className="mt-3 space-y-2 text-sm text-[#9C1F12]">
            {failures.map((failure, i) => (
              <li key={i} className="break-words">
                {failure.name}: {failure.message}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm">
            Only successful exports are included in the ZIP and report.
          </p>
        </section>
      )}

      {outputs.length > 0 && (
        <section
          aria-label="Generated image pack"
          className="rounded-2xl border border-[#B3AFA4]/60 bg-[#FAF9F6] p-6 sm:p-8"
        >
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div>
              <h2 className="font-serif text-3xl">Your pack is ready</h2>
              <p className="mt-2 text-sm text-[#57524B]">
                {outputs.length} images ·{" "}
                {formatBytes(
                  outputs.reduce((sum, output) => sum + output.blob.size, 0)
                )}{" "}
                · Organized by size + CSV report
              </p>
            </div>
            <button
              type="button"
              onClick={downloadAll}
              disabled={zipping || busy}
              className="inline-flex items-center gap-2 rounded-full bg-[#614035] px-5 py-3 text-sm font-medium text-[#FAF9F6] disabled:opacity-50"
            >
              <FolderArchive className="h-4 w-4" aria-hidden="true" />
              {zipping ? "Preparing ZIP…" : "Download image pack ZIP"}
            </button>
          </div>

          {stale && (
            <p role="status" className="mt-4 rounded-xl bg-[#F2ECE0] p-4 text-sm">
              Settings have changed. These previews and downloads belong to your
              previous run. Generate a new pack to apply your changes.
            </p>
          )}

          {outputs.some((output) => output.upscaled) && (
            <p className="mt-4 text-sm text-[#614035]">
              Some images were enlarged to reach your chosen dimensions.
              Enlarging does not add detail; check the previews for softness.
            </p>
          )}

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {outputs.map((output) => (
              <article
                key={output.path}
                className="min-w-0 overflow-hidden rounded-xl border border-[#B3AFA4]/50"
              >
                {/* Local blob previews cannot use Next image optimization. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={output.url}
                  alt={`Export preview: ${output.path}`}
                  className="aspect-[4/3] w-full bg-[#F4F4EF] object-contain"
                />
                <div className="p-4">
                  <p className="break-all text-sm font-medium">{output.path}</p>
                  <p className="mt-2 text-sm text-[#57524B]">
                    {output.width} × {output.height} ·{" "}
                    {formatBytes(output.blob.size)}
                    {output.upscaled ? " · Enlarged" : ""}
                  </p>
                  <div className="mt-3"><ImagePreview url={output.url} name={output.path.split("/").pop()!} /></div>
                  <button
                    type="button"
                    onClick={() =>
                      download(output.blob, output.path.split("/").pop()!)
                    }
                    className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-[#614035] underline underline-offset-4"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Download image
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
