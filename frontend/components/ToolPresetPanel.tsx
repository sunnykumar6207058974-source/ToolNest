"use client";

import { useCallback, useEffect, useEffectEvent, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Bookmark,
  Check,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import {
  ApiError,
  type PresetSettings,
  type PresetToolId,
  type SavedPresetRecord,
} from "@/lib/api";
import {
  createPreset,
  deletePreset,
  describePresetSummary,
  getPresetById,
  listPresets,
  markPresetUsed,
  parseImageCompressorPresetSettings,
  parseImageResizerPresetSettings,
  updatePreset,
} from "@/lib/workspaceApi";

interface ToolPresetPanelProps {
  toolId: PresetToolId;
  currentSettings: PresetSettings;
  activePresetId: string | null;
  disabled?: boolean;
  onApplyPreset: (preset: SavedPresetRecord) => void;
  onSelectPresetId: (id: string | null) => void;
}

export function ToolPresetPanel(props: ToolPresetPanelProps) {
  const { user, loading } = useAuth();
  const preset = useSearchParams().get("preset");
  return <PresetPanel key={JSON.stringify([user?.id, props.toolId, preset])}
    {...props} authenticated={Boolean(user)} authLoading={loading} urlPresetId={preset} />;
}

function PresetPanel({
  authenticated, authLoading, urlPresetId,
  toolId,
  currentSettings,
  activePresetId,
  disabled = false,
  onApplyPreset,
  onSelectPresetId,
}: ToolPresetPanelProps & { authenticated: boolean; authLoading: boolean; urlPresetId: string | null }) {
  const [presets, setPresets] = useState<SavedPresetRecord[]>([]);
  const [loadingList, setLoadingList] = useState(authenticated);
  const [presetNameInput, setPresetNameInput] = useState("");
  const [busyAction, setBusyAction] = useState<
    "save" | "update" | "delete" | "apply" | null
  >(authenticated && urlPresetId ? "apply" : null);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error" | "info";
    message: string;
  } | null>(!authenticated && urlPresetId ? { kind: "info", message: "Sign in to load your saved preset link." } : null);

  const applyLinkedPreset = useEffectEvent((preset: SavedPresetRecord) => {
    onApplyPreset(preset);
    onSelectPresetId(preset.id);
  });

  const isValidPresetForTool = useCallback(
    (preset: SavedPresetRecord) => {
      if (preset.toolId !== toolId || preset.schemaVersion !== 1) {
        return false;
      }
      if (toolId === "image-compressor") {
        return parseImageCompressorPresetSettings(preset.settings) !== null;
      }
      return parseImageResizerPresetSettings(preset.settings) !== null;
    },
    [toolId]
  );

  useEffect(() => {
    if (!authenticated) return;
    let active = true;
    listPresets({ toolId })
      .then(items => { if (active) setPresets(items); })
      .catch(() => {
        if (active) setFeedback({ kind: "error", message: "Unable to load your saved presets right now." });
      })
      .finally(() => { if (active) setLoadingList(false); });
    return () => { active = false; };
  }, [authenticated, toolId]);

  useEffect(() => {
    if (!authenticated || !urlPresetId) return;
    let cancelled = false;
    getPresetById(urlPresetId)
      .then((preset) => {
        if (cancelled) return;
        if (!isValidPresetForTool(preset)) {
          setFeedback({
            kind: "error",
            message:
              "This preset does not match this tool or uses an unsupported format.",
          });
          return;
        }
        applyLinkedPreset(preset);
        setFeedback({
          kind: "success",
          message: `Loaded preset "${preset.name}". Ready when you upload or run files.`,
        });
        void markPresetUsed(preset.id)
          .then((updated) => {
            if (!cancelled) {
              setPresets((prev) =>
                prev.map((item) => (item.id === updated.id ? updated : item))
              );
            }
          })
          .catch(() => {});
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) {
          setFeedback({
            kind: "error",
            message: "Requested preset was not found or may have been deleted.",
          });
        } else if (err instanceof ApiError && err.status === 403) {
          setFeedback({
            kind: "error",
            message: "You do not have permission to open that preset.",
          });
        } else {
          setFeedback({
            kind: "error",
            message: "Could not load the requested preset.",
          });
        }
      })
      .finally(() => {
        if (!cancelled) {
          setBusyAction(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authenticated, urlPresetId, isValidPresetForTool]);

  const handleSaveNew = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = presetNameInput.trim();
    if (!name) {
      setFeedback({
        kind: "error",
        message: "Enter a preset name before saving.",
      });
      return;
    }

    setBusyAction("save");
    setFeedback(null);
    try {
      const created = await createPreset({
        toolId,
        name,
        settings: currentSettings,
      });
      setPresets((prev) => [created, ...prev]);
      onSelectPresetId(created.id);
      setPresetNameInput("");
      setFeedback({
        kind: "success",
        message: `Saved preset "${created.name}".`,
      });
    } catch (err) {
      setFeedback({
        kind: "error",
        message:
          err instanceof ApiError ? err.message : "Could not save preset.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleApplySelected = async (preset: SavedPresetRecord) => {
    if (!isValidPresetForTool(preset)) {
      setFeedback({
        kind: "error",
        message: "Preset settings could not be validated cleanly.",
      });
      return;
    }
    onApplyPreset(preset);
    onSelectPresetId(preset.id);
    setFeedback({
      kind: "success",
      message: `Applied "${preset.name}". Adjust or run whenever ready.`,
    });
    try {
      const updated = await markPresetUsed(preset.id);
      setPresets((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
    } catch {
      // Non-blocking
    }
  };

  const handleUpdateActive = async () => {
    if (!activePresetId) return;
    setBusyAction("update");
    setFeedback(null);
    try {
      const updated = await updatePreset(activePresetId, {
        settings: currentSettings,
      });
      setPresets((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setFeedback({
        kind: "success",
        message: `Updated "${updated.name}" with current settings.`,
      });
    } catch (err) {
      setFeedback({
        kind: "error",
        message:
          err instanceof ApiError ? err.message : "Could not update preset.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteSelected = async (preset: SavedPresetRecord) => {
    setBusyAction("delete");
    setFeedback(null);
    try {
      await deletePreset(preset.id);
      setPresets((prev) => prev.filter((item) => item.id !== preset.id));
      if (activePresetId === preset.id) {
        onSelectPresetId(null);
      }
      setFeedback({
        kind: "info",
        message: `Deleted preset "${preset.name}".`,
      });
    } catch (err) {
      setFeedback({
        kind: "error",
        message:
          err instanceof ApiError ? err.message : "Could not delete preset.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const activePreset = presets.find((p) => p.id === activePresetId) ?? null;

  const loginReturnUrl = urlPresetId
    ? `/tools/${toolId}?preset=${encodeURIComponent(urlPresetId)}`
    : `/tools/${toolId}`;

  return (
    <section
      aria-label="Saved workspace presets"
      className="rounded-2xl border border-[#B3AFA4]/65 bg-[#FAF9F6] p-5"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[#B3AFA4]/40 pb-3">
        <div className="flex items-center gap-2">
          <Bookmark className="h-3.5 w-3.5 text-[#A56041]" aria-hidden="true" />
          <h3 className="text-xs font-semibold text-[#0A0908]">
            Saved Presets
          </h3>
        </div>
        {authenticated ? (
          <Link
            href="/dashboard"
            className="font-mono text-[10px] text-[#614035] underline decoration-[#A56041] underline-offset-2 hover:text-[#0A0908]"
          >
            Dashboard
          </Link>
        ) : null}
      </div>

      {feedback ? (
        <div
          role={feedback.kind === "error" ? "alert" : "status"}
          className={`mt-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px] leading-relaxed ${
            feedback.kind === "error"
              ? "border-[#9C1F12]/40 bg-[#9C1F12]/6 text-[#9C1F12]"
              : feedback.kind === "success"
                ? "border-[#614035]/35 bg-[#F2ECE0] text-[#0A0908]"
                : "border-[#5F778A]/35 bg-[#F4F4EF] text-[#57524B]"
          }`}
        >
          {feedback.kind === "error" ? (
            <AlertCircle
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              aria-hidden="true"
            />
          ) : (
            <Check
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#614035]"
              aria-hidden="true"
            />
          )}
          <span>{feedback.message}</span>
        </div>
      ) : null}

      {authLoading ? (
        <div className="mt-3 flex items-center gap-2 text-xs text-[#57524B]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          Checking workspace session...
        </div>
      ) : !authenticated ? (
        <div className="mt-3 space-y-2.5">
          <p className="text-[11px] leading-relaxed text-[#57524B]">
            Guests can process all files freely right here. Sign in to save and
            reuse named presets across sessions.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/login?next=${encodeURIComponent(loginReturnUrl)}`}
              className="inline-flex items-center rounded-full border border-[#B3AFA4]/75 bg-[#F2ECE0] px-3 py-1.5 text-[11px] font-medium text-[#0A0908] transition-colors hover:border-[#614035]"
            >
              Sign in to Save Presets
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-3.5 space-y-3.5">
          {/* Save Current Form */}
          <form onSubmit={handleSaveNew} className="flex gap-1.5">
            <label htmlFor={`new-preset-${toolId}`} className="sr-only">
              New preset name
            </label>
            <input
              id={`new-preset-${toolId}`}
              type="text"
              maxLength={60}
              disabled={disabled || busyAction !== null}
              value={presetNameInput}
              onChange={(event) => setPresetNameInput(event.target.value)}
              placeholder="Preset name (e.g. WebP 100 KB)"
              className="min-w-0 flex-1 rounded-lg border border-[#B3AFA4]/75 bg-[#F4F4EF] px-2.5 py-1.5 text-xs text-[#0A0908] placeholder:text-[#B3AFA4] focus:border-[#A56041] focus:outline-none"
            />
            <button
              type="submit"
              disabled={disabled || busyAction !== null}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#0A0908] px-3 py-1.5 text-xs font-medium text-[#F4F4EF] transition-colors hover:bg-[#614035] disabled:opacity-50"
            >
              {busyAction === "save" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Save
            </button>
          </form>

          {activePreset ? (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-[#A56041]/40 bg-[#F2ECE0]/75 px-2.5 py-2 text-[11px]">
              <span className="truncate font-medium text-[#0A0908]">
                Active: {activePreset.name}
              </span>
              <button
                type="button"
                disabled={disabled || busyAction !== null}
                onClick={handleUpdateActive}
                className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] font-semibold text-[#614035] hover:text-[#0A0908] disabled:opacity-50"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Update
              </button>
            </div>
          ) : null}

          {loadingList ? (
            <div className="flex items-center gap-2 py-2 text-xs text-[#57524B]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              Loading presets...
            </div>
          ) : presets.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[#B3AFA4]/65 bg-[#F4F4EF] px-3 py-3 text-center text-[11px] text-[#57524B]">
              No saved presets yet. Configure settings above and click Save.
            </p>
          ) : (
            <ul className="max-h-52 space-y-1.5 overflow-y-auto pr-0.5">
              {presets.map((preset) => {
                const isActive = activePresetId === preset.id;
                return (
                  <li
                    key={preset.id}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition-colors ${
                      isActive
                        ? "border-[#A56041] bg-[#F2ECE0]/80"
                        : "border-[#B3AFA4]/50 bg-[#F4F4EF]"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-[#0A0908]">
                        {preset.name}
                      </p>
                      <p className="truncate font-mono text-[10px] text-[#57524B]">
                        {describePresetSummary(preset)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={disabled || busyAction !== null}
                        onClick={() => handleApplySelected(preset)}
                        className="rounded-md border border-[#B3AFA4]/70 bg-[#FAF9F6] px-2 py-1 font-mono text-[10px] font-medium text-[#0A0908] transition-colors hover:border-[#A56041] hover:text-[#614035] disabled:opacity-45"
                      >
                        Apply
                      </button>
                      <button
                        type="button"
                        disabled={disabled || busyAction !== null}
                        onClick={() => handleDeleteSelected(preset)}
                        aria-label={`Delete preset ${preset.name}`}
                        className="rounded-md p-1 text-[#57524B] transition-colors hover:bg-[#9C1F12]/10 hover:text-[#9C1F12] disabled:opacity-45"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
