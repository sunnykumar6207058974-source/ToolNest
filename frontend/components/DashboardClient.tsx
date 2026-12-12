"use client";

import { useEffect, useState } from "react";
import { EmailStatus } from "./AccountLinks";
import { PrivateFiles } from "./PrivateFiles";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Check,
  Clock,
  Edit3,
  History,
  Loader2,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { ToolIcon } from "@/components/ToolIcon";
import {
  ApiError,
  type PresetToolId,
  type SavedPresetRecord,
  type WorkspaceHistoryEntry,
} from "@/lib/api";
import { TOOLS } from "@/lib/tools";
import {
  clearHistory,
  deleteHistoryEntry,
  deletePreset,
  describeHistoryEntry,
  describePresetSummary,
  listHistory,
  listPresets,
  updatePreset,
} from "@/lib/workspaceApi";

function formatShortTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function DashboardClient() {
  const session = useAuth();
  return <DashboardWorkspace key={session.user?.id ?? "guest"} session={session} />;
}

function DashboardWorkspace({ session }: { session: ReturnType<typeof useAuth> }) {
  const { user, authenticated, loading: authLoading } = session;

  const [presets, setPresets] = useState<SavedPresetRecord[]>([]);
  const [recentPresets, setRecentPresets] = useState<SavedPresetRecord[]>([]);
  const [history, setHistory] = useState<WorkspaceHistoryEntry[]>([]);
  const [loadingWorkspace, setLoadingWorkspace] = useState(authenticated);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  const [toolFilter, setToolFilter] = useState<PresetToolId | "all">("all");
  const [editingPresetId, setEditingPresetId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!authenticated) return;
    let active = true;
    Promise.all([
      listPresets({ limit: 50 }),
      listPresets({ sort: "recent", limit: 6 }),
      listHistory(25),
    ])
      .then(([all, recent, entries]) => {
        if (!active) return;
        setPresets(all);
        setRecentPresets(recent);
        setHistory(entries);
      })
      .catch((err) => {
        if (active) setWorkspaceError(err instanceof ApiError ? err.message : "Unable to load your saved presets and workspace history.");
      })
      .finally(() => {
        if (active) setLoadingWorkspace(false);
      });
    return () => { active = false; };
  }, [authenticated]);

  const handleRenameSubmit = async (presetId: string) => {
    const trimmed = editingName.trim();
    if (!trimmed) return;
    setBusyId(presetId);
    try {
      const updated = await updatePreset(presetId, { name: trimmed });
      setPresets((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setRecentPresets((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setEditingPresetId(null);
    } catch (err) {
      setWorkspaceError(
        err instanceof ApiError ? err.message : "Could not rename preset."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeletePreset = async (presetId: string) => {
    setBusyId(presetId);
    try {
      await deletePreset(presetId);
      setPresets((prev) => prev.filter((item) => item.id !== presetId));
      setRecentPresets((prev) => prev.filter((item) => item.id !== presetId));
    } catch (err) {
      setWorkspaceError(
        err instanceof ApiError ? err.message : "Could not delete preset."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteHistoryItem = async (entryId: string) => {
    setBusyId(entryId);
    try {
      await deleteHistoryEntry(entryId);
      setHistory((prev) => prev.filter((entry) => entry.id !== entryId));
    } catch (err) {
      setWorkspaceError(
        err instanceof ApiError ? err.message : "Could not remove history item."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleClearHistory = async () => {
    setBusyId("clear-history");
    try {
      await clearHistory();
      setHistory([]);
    } catch (err) {
      setWorkspaceError(
        err instanceof ApiError ? err.message : "Could not clear history."
      );
    } finally {
      setBusyId(null);
    }
  };

  const filteredPresets =
    toolFilter === "all"
      ? presets
      : presets.filter((item) => item.toolId === toolFilter);

  return (
    <div className="space-y-8">
      {user && <EmailStatus key={user.id} />}
      {user && <PrivateFiles key={user.id} owner={user.id} />}
      {/* Guest Sign-In Callout or Authenticated Banner */}
      {authLoading ? (
        <div className="flex items-center gap-2.5 rounded-2xl border border-[#B3AFA4]/55 bg-[#FAF9F6] p-6 text-sm text-[#57524B]">
          <Loader2 className="h-4 w-4 animate-spin text-[#614035]" aria-hidden="true" />
          Loading workspace session...
        </div>
      ) : !authenticated ? (
        <section
          aria-label="Guest workspace information"
          className="flex flex-col justify-between gap-6 rounded-2xl border border-[#A56041]/45 bg-[#F2ECE0] p-6 sm:flex-row sm:items-center sm:p-8"
        >
          <div className="max-w-xl">
            <span className="inline-flex items-center rounded-full border border-[#B3AFA4]/70 bg-[#FAF9F6] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#614035] uppercase">
              Guest Mode Active
            </span>
            <h2 className="mt-3 font-serif text-2xl font-normal tracking-[-0.02em] text-[#0A0908]">
              Use every tool immediately, or sign in to save presets
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#57524B]">
              The browser utilities work without an account. Signing in adds
              reusable Image Compressor & Resizer presets plus privacy-safe
              activity metadata across sessions.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/login?next=%2Fdashboard"
              className="rounded-full border border-[#B3AFA4]/75 bg-[#FAF9F6] px-5 py-2.5 text-sm font-medium text-[#0A0908] transition-colors hover:border-[#614035]"
            >
              Sign in
            </Link>
            <Link
              href="/signup?next=%2Fdashboard"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0A0908] px-5 py-2.5 text-sm font-medium text-[#F4F4EF] transition-colors hover:bg-[#614035]"
            >
              Create Free Account
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      ) : (
        <section
          aria-label="Workspace overview"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#B3AFA4]/60 bg-[#FAF9F6] px-6 py-5"
        >
          <div>
            <p className="font-mono text-[11px] font-medium tracking-[0.08em] text-[#5F778A] uppercase">
              Signed-in Workspace · Free Plan
            </p>
            <h2 className="mt-1 font-serif text-2xl font-normal text-[#0A0908]">
              Welcome back, {user?.name}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-[#57524B]">
            <span className="rounded-lg border border-[#B3AFA4]/55 bg-[#F4F4EF] px-3 py-1.5">
              {presets.length} saved {presets.length === 1 ? "preset" : "presets"}
            </span>
            <span className="rounded-lg border border-[#B3AFA4]/55 bg-[#F4F4EF] px-3 py-1.5">
              {history.length} recent {history.length === 1 ? "job" : "jobs"}
            </span>
          </div>
        </section>
      )}

      {workspaceError ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-[#9C1F12]/40 bg-[#9C1F12]/6 px-4 py-3 text-sm text-[#9C1F12]"
        >
          <span className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {workspaceError}
          </span>
          <button
            type="button"
            onClick={() => setWorkspaceError(null)}
            aria-label="Dismiss error"
            className="rounded p-1 hover:bg-[#9C1F12]/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left 7 Cols: Quick Launch + Saved Presets */}
        <div className="space-y-6 lg:col-span-7">
          <section aria-label="Quick launch tools">
            <h2 className="font-mono text-xs font-medium tracking-[0.08em] text-[#614035] uppercase">
              Quick Launch
            </h2>
            <div className="mt-3 grid gap-3.5 sm:grid-cols-2">
              {TOOLS.map((tool) => (
                <Link
                  key={tool.id}
                  href={tool.href}
                  className="group flex items-start justify-between rounded-xl border border-[#B3AFA4]/55 bg-[#FAF9F6] p-4 transition-colors hover:border-[#A56041]"
                >
                  <div className="flex items-start gap-3">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#F4F4EF]"
                      style={{ backgroundColor: tool.badgeColor }}
                    >
                      <ToolIcon icon={tool.icon} className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-[#0A0908]">
                        {tool.name}
                      </p>
                      <p className="mt-0.5 text-xs text-[#57524B]">
                        {tool.categoryLabel}
                      </p>
                    </div>
                  </div>
                  <ArrowUpRight
                    className="h-4 w-4 shrink-0 text-[#57524B] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#A56041]"
                    aria-hidden="true"
                  />
                </Link>
              ))}
            </div>
          </section>

          {/* Saved Presets Management */}
          {authenticated ? (
            <section
              aria-label="Saved tool presets"
              className="rounded-2xl border border-[#B3AFA4]/60 bg-[#FAF9F6] p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#B3AFA4]/40 pb-4">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal
                    className="h-4 w-4 text-[#A56041]"
                    aria-hidden="true"
                  />
                  <h2 className="text-sm font-semibold text-[#0A0908]">
                    Saved Presets
                  </h2>
                </div>

                <div
                  role="tablist"
                  aria-label="Filter saved presets by tool"
                  className="inline-flex rounded-lg border border-[#B3AFA4]/55 bg-[#F2ECE0] p-0.5 text-[11px]"
                >
                  {(
                    [
                      { value: "all", label: "All" },
                      { value: "image-compressor", label: "Compressor" },
                      { value: "image-resizer", label: "Resizer" },
                    ] as const
                  ).map((tab) => {
                    const active = toolFilter === tab.value;
                    return (
                      <button
                        key={tab.value}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setToolFilter(tab.value)}
                        className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                          active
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

              {loadingWorkspace ? (
                <div className="mt-6 flex items-center justify-center gap-2 py-8 text-xs text-[#57524B]">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Loading saved presets...
                </div>
              ) : filteredPresets.length === 0 ? (
                <div className="mt-5 rounded-xl border border-dashed border-[#B3AFA4]/70 bg-[#F4F4EF] p-6 text-center">
                  <p className="text-sm font-medium text-[#0A0908]">
                    No saved presets found
                  </p>
                  <p className="mt-1 text-xs text-[#57524B]">
                    Configure custom compression targets or resize dimensions inside
                    Image Compressor or Image Resizer to save presets here.
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <Link
                      href="/tools/image-compressor"
                      className="rounded-full bg-[#0A0908] px-4 py-1.5 text-xs font-medium text-[#F4F4EF] hover:bg-[#614035]"
                    >
                      Open Image Compressor
                    </Link>
                    <Link
                      href="/tools/image-resizer"
                      className="rounded-full border border-[#B3AFA4]/75 bg-[#FAF9F6] px-4 py-1.5 text-xs font-medium text-[#0A0908] hover:border-[#614035]"
                    >
                      Open Image Resizer
                    </Link>
                  </div>
                </div>
              ) : (
                <ul className="mt-4 space-y-2.5">
                  {filteredPresets.map((preset) => {
                    const isEditing = editingPresetId === preset.id;
                    const launchHref = `/tools/${preset.toolId}?preset=${encodeURIComponent(
                      preset.id
                    )}`;

                    return (
                      <li
                        key={preset.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#B3AFA4]/50 bg-[#F4F4EF] p-3.5"
                      >
                        <div className="min-w-0 flex-1">
                          {isEditing ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                maxLength={60}
                                value={editingName}
                                onChange={(event) =>
                                  setEditingName(event.target.value)
                                }
                                aria-label="Rename preset"
                                className="w-full max-w-xs rounded border border-[#A56041] bg-[#FAF9F6] px-2.5 py-1 text-xs text-[#0A0908] focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={busyId === preset.id}
                                onClick={() => handleRenameSubmit(preset.id)}
                                aria-label="Confirm rename"
                                className="rounded bg-[#614035] p-1.5 text-[#F4F4EF]"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingPresetId(null)}
                                aria-label="Cancel rename"
                                className="rounded border border-[#B3AFA4] bg-[#FAF9F6] p-1.5 text-[#57524B]"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-semibold text-[#0A0908]">
                                  {preset.name}
                                </p>
                                <span className="rounded bg-[#5F778A]/12 px-1.5 py-0.5 font-mono text-[10px] text-[#5F778A]">
                                  {preset.toolId === "image-compressor"
                                    ? "Image Compressor"
                                    : "Image Resizer"}
                                </span>
                              </div>
                              <p className="mt-0.5 font-mono text-[11px] text-[#57524B]">
                                {describePresetSummary(preset)}
                              </p>
                            </>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <Link
                            href={launchHref}
                            className="inline-flex items-center gap-1 rounded-full bg-[#0A0908] px-3 py-1.5 text-xs font-medium text-[#F4F4EF] transition-colors hover:bg-[#614035]"
                          >
                            Launch
                            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPresetId(preset.id);
                              setEditingName(preset.name);
                            }}
                            aria-label={`Rename ${preset.name}`}
                            className="rounded-lg border border-[#B3AFA4]/60 bg-[#FAF9F6] p-1.5 text-[#57524B] hover:border-[#614035] hover:text-[#0A0908]"
                          >
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === preset.id}
                            onClick={() => handleDeletePreset(preset.id)}
                            aria-label={`Delete ${preset.name}`}
                            className="rounded-lg border border-[#B3AFA4]/60 bg-[#FAF9F6] p-1.5 text-[#57524B] hover:border-[#9C1F12]/50 hover:text-[#9C1F12]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ) : null}
        </div>

        {/* Right 5 Cols: Recently Used Presets + Privacy-Safe History */}
        <aside className="space-y-6 lg:col-span-5">
          {authenticated ? (
            <>
              <section
                aria-label="Recently used presets"
                className="rounded-2xl border border-[#B3AFA4]/60 bg-[#FAF9F6] p-6"
              >
                <div className="flex items-center justify-between border-b border-[#B3AFA4]/40 pb-3.5">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-[#0A0908]">
                    <Bookmark
                      className="h-4 w-4 text-[#A56041]"
                      aria-hidden="true"
                    />
                    Recently Used Presets
                  </h2>
                </div>

                {recentPresets.length === 0 ? (
                  <p className="mt-4 text-xs leading-relaxed text-[#57524B]">
                    Presets you apply inside Image Compressor or Image Resizer appear
                    here for one-click relaunch.
                  </p>
                ) : (
                  <ul className="mt-4 space-y-2">
                    {recentPresets.map((preset) => (
                      <li key={preset.id}>
                        <Link
                          href={`/tools/${preset.toolId}?preset=${encodeURIComponent(
                            preset.id
                          )}`}
                          className="group flex items-center justify-between gap-2 rounded-xl border border-[#B3AFA4]/50 bg-[#F4F4EF] px-3 py-2.5 transition-colors hover:border-[#A56041]"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-[#0A0908]">
                              {preset.name}
                            </p>
                            <p className="truncate font-mono text-[10px] text-[#57524B]">
                              {describePresetSummary(preset)}
                            </p>
                          </div>
                          <ArrowUpRight
                            className="h-3.5 w-3.5 shrink-0 text-[#57524B] group-hover:text-[#A56041]"
                            aria-hidden="true"
                          />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section
                aria-label="Workspace history"
                className="rounded-2xl border border-[#B3AFA4]/60 bg-[#FAF9F6] p-6"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#B3AFA4]/40 pb-3.5">
                  <div>
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-[#0A0908]">
                      <History
                        className="h-4 w-4 text-[#614035]"
                        aria-hidden="true"
                      />
                      Activity History
                    </h2>
                    <p className="mt-0.5 text-[11px] text-[#57524B]">
                      Lightweight counts & settings only—no filenames or text stored.
                    </p>
                  </div>
                  {history.length > 0 ? (
                    <button
                      type="button"
                      disabled={busyId === "clear-history"}
                      onClick={handleClearHistory}
                      className="rounded-full border border-[#B3AFA4]/70 bg-[#F2ECE0] px-2.5 py-1 text-[11px] font-medium text-[#57524B] hover:border-[#9C1F12]/50 hover:text-[#9C1F12] disabled:opacity-50"
                    >
                      Clear
                    </button>
                  ) : null}
                </div>

                {loadingWorkspace ? (
                  <div className="mt-4 flex items-center gap-2 text-xs text-[#57524B]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Loading activity...
                  </div>
                ) : history.length === 0 ? (
                  <p className="mt-4 rounded-xl border border-dashed border-[#B3AFA4]/65 bg-[#F4F4EF] px-4 py-5 text-center text-xs text-[#57524B]">
                    No tool operations recorded yet. Merge a PDF, compress an image,
                    resize assets, or export text stats to see summaries here.
                  </p>
                ) : (
                  <ul className="mt-4 max-h-96 space-y-2.5 overflow-y-auto pr-0.5">
                    {history.map((entry) => (
                      <li
                        key={entry.id}
                        className="flex items-start justify-between gap-2.5 rounded-xl border border-[#B3AFA4]/45 bg-[#F4F4EF] p-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[#0A0908]">
                            {describeHistoryEntry(entry)}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[10px] text-[#57524B]">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              {formatShortTimestamp(entry.createdAt)}
                            </span>
                            {entry.presetName ? (
                              <span className="rounded bg-[#A56041]/12 px-1.5 py-0.5 text-[#614035]">
                                {entry.presetName}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busyId === entry.id}
                          onClick={() => handleDeleteHistoryItem(entry.id)}
                          aria-label="Delete history entry"
                          className="shrink-0 rounded p-1 text-[#57524B] hover:bg-[#9C1F12]/10 hover:text-[#9C1F12] disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : (
            <section
              aria-label="Workspace privacy overview"
              className="rounded-2xl border border-[#B3AFA4]/60 bg-[#FAF9F6] p-6"
            >
              <h2 className="text-sm font-semibold text-[#0A0908]">
                Saved Presets & Activity
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-[#57524B]">
                Sign in with a free ToolNest account to keep named Image
                Compressor and Image Resizer presets ready for one-click launch,
                along with lightweight count/dimension history.
              </p>
              <Link
                href="/pricing"
                className="mt-5 inline-flex rounded-full border border-[#B3AFA4]/70 bg-[#F2ECE0] px-4 py-2 text-xs font-medium text-[#0A0908] transition-colors hover:border-[#614035]"
              >
                Compare Free &amp; Pro Plans
              </Link>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
