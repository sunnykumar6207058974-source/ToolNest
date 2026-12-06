"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  Check,
  ClipboardPaste,
  Copy,
  Download,
  Eraser,
  Mic,
  MousePointerClick,
  RotateCcw,
  Timer,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { recordToolHistorySafe } from "@/lib/workspaceApi";
import {
  DEFAULT_READING_WPM,
  DEFAULT_SPEAKING_WPM,
  MAX_READING_WPM,
  MAX_SPEAKING_WPM,
  MIN_READING_WPM,
  MIN_SPEAKING_WPM,
  READING_SPEED_PRESETS,
  SPEAKING_SPEED_PRESETS,
  analyzeText,
  formatStatsReport,
} from "@/lib/textAnalyze";

export function WordCounterWorkbench() {
  const { authenticated } = useAuth();
  const [text, setText] = useState("");
  const [readingWpmInput, setReadingWpmInput] = useState(
    String(DEFAULT_READING_WPM)
  );
  const [speakingWpmInput, setSpeakingWpmInput] = useState(
    String(DEFAULT_SPEAKING_WPM)
  );
  const [includeStopWords, setIncludeStopWords] = useState(false);

  const [copiedTarget, setCopiedTarget] = useState<"text" | "stats" | null>(
    null
  );
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const showTemporaryFeedback = (
    copied: "text" | "stats" | null,
    note?: string
  ) => {
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
    }
    setCopiedTarget(copied);
    setStatusNote(note ?? null);
    feedbackTimerRef.current = setTimeout(() => {
      setCopiedTarget(null);
      setStatusNote(null);
    }, 2200);
  };

  const readingWpm = useMemo(() => {
    const parsed = Number(readingWpmInput);
    if (!Number.isFinite(parsed) || parsed < MIN_READING_WPM) {
      return DEFAULT_READING_WPM;
    }
    return Math.min(MAX_READING_WPM, Math.round(parsed));
  }, [readingWpmInput]);

  const speakingWpm = useMemo(() => {
    const parsed = Number(speakingWpmInput);
    if (!Number.isFinite(parsed) || parsed < MIN_SPEAKING_WPM) {
      return DEFAULT_SPEAKING_WPM;
    }
    return Math.min(MAX_SPEAKING_WPM, Math.round(parsed));
  }, [speakingWpmInput]);

  const analysis = useMemo(
    () =>
      analyzeText(text, {
        readingWpm,
        speakingWpm,
        includeStopWords,
      }),
    [text, readingWpm, speakingWpm, includeStopWords]
  );

  const statCards = useMemo(
    () => [
      {
        label: "Total Words",
        value: analysis.wordCount.toLocaleString(),
        hint:
          analysis.uniqueWordCount > 0
            ? `${analysis.uniqueWordCount.toLocaleString()} unique`
            : "Live count",
        highlight: false,
      },
      {
        label: "Characters",
        value: analysis.characterCount.toLocaleString(),
        hint: "Including spaces",
        highlight: false,
      },
      {
        label: "No Spaces",
        value: analysis.charactersWithoutSpaces.toLocaleString(),
        hint: "Characters w/o spaces",
        highlight: false,
      },
      {
        label: "Sentences",
        value: analysis.sentenceCount.toLocaleString(),
        hint: "Punctuated clauses",
        highlight: false,
      },
      {
        label: "Paragraphs",
        value: analysis.paragraphCount.toLocaleString(),
        hint: "Line-separated blocks",
        highlight: false,
      },
      {
        label: "Reading Time",
        value: analysis.readingTime.formatted,
        hint: `${analysis.readingTime.wpm} WPM`,
        highlight: true,
      },
      {
        label: "Speaking Time",
        value: analysis.speakingTime.formatted,
        hint: `${analysis.speakingTime.wpm} WPM`,
        highlight: true,
      },
      {
        label: "Avg Word Length",
        value:
          analysis.wordCount > 0 ? `${analysis.averageWordLength} ch` : "0 ch",
        hint: "Characters per word",
        highlight: false,
      },
    ],
    [analysis]
  );

  const handleCopyText = async () => {
    if (!text) {
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      showTemporaryFeedback("text", "Text copied to clipboard.");
    } catch {
      textareaRef.current?.focus();
      textareaRef.current?.select();
      showTemporaryFeedback(
        null,
        "Clipboard access unavailable—text selected so you can copy manually."
      );
    }
  };

  const handleCopyStats = async () => {
    const report = formatStatsReport(analysis);
    try {
      await navigator.clipboard.writeText(report);
      showTemporaryFeedback("stats", "Statistics summary copied to clipboard.");
      if (authenticated && analysis.wordCount > 0) {
        void recordToolHistorySafe({
          toolId: "word-counter",
          action: "copy-stats",
          itemCount: 1,
          summary: {
            wordCount: analysis.wordCount,
            characterCount: analysis.characterCount,
            readingWpm,
            speakingWpm,
          },
        });
      }
    } catch {
      showTemporaryFeedback(
        null,
        "Clipboard access is blocked by your browser."
      );
    }
  };

  const handlePasteText = async () => {
    try {
      const clipboardText = await navigator.clipboard.readText();
      if (!clipboardText) {
        showTemporaryFeedback(null, "Clipboard is empty.");
        return;
      }

      const el = textareaRef.current;
      if (el && typeof el.selectionStart === "number" && text.length > 0) {
        const start = el.selectionStart;
        const end = el.selectionEnd ?? start;
        const nextText =
          text.slice(0, start) + clipboardText + text.slice(end);
        setText(nextText);
        requestAnimationFrame(() => {
          el.focus();
          const caret = start + clipboardText.length;
          el.setSelectionRange(caret, caret);
        });
      } else {
        setText(clipboardText);
        requestAnimationFrame(() => {
          textareaRef.current?.focus();
        });
      }
      showTemporaryFeedback(null, "Pasted text from clipboard.");
    } catch {
      textareaRef.current?.focus();
      showTemporaryFeedback(
        null,
        "Browser blocked clipboard read—press Cmd/Ctrl + V inside the editor."
      );
    }
  };

  const handleSelectAll = () => {
    const el = textareaRef.current;
    if (!el) {
      return;
    }
    el.focus();
    el.select();
  };

  const handleDownloadTxt = () => {
    if (!text) {
      return;
    }
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "toolnest-text.txt";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showTemporaryFeedback(null, "Downloaded toolnest-text.txt.");
    if (authenticated && analysis.wordCount > 0) {
      void recordToolHistorySafe({
        toolId: "word-counter",
        action: "export-txt",
        itemCount: 1,
        summary: {
          wordCount: analysis.wordCount,
          characterCount: analysis.characterCount,
          readingWpm,
          speakingWpm,
        },
      });
    }
  };

  const handleClearText = () => {
    setText("");
    textareaRef.current?.focus();
  };

  const handleResetEditor = () => {
    setText("");
    setReadingWpmInput(String(DEFAULT_READING_WPM));
    setSpeakingWpmInput(String(DEFAULT_SPEAKING_WPM));
    setIncludeStopWords(false);
    setCopiedTarget(null);
    setStatusNote("Editor and speed settings reset.");
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = setTimeout(() => setStatusNote(null), 2000);
    textareaRef.current?.focus();
  };

  const maxKeywordCount =
    analysis.keywords.length > 0 ? analysis.keywords[0].count : 1;

  return (
    <div className="space-y-6">
      {/* Live 8-Metric Statistics Dashboard */}
      <section aria-label="Text statistics dashboard">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-mono text-[11px] font-medium tracking-[0.09em] text-[#5F778A] uppercase">
              Live Statistics
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {statusNote ? (
              <span
                role="status"
                className="rounded-full border border-[#B3AFA4]/60 bg-[#FAF9F6] px-3 py-1 font-mono text-[11px] text-[#614035]"
              >
                {statusNote}
              </span>
            ) : null}
            <button
              type="button"
              onClick={handleCopyStats}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#B3AFA4]/70 bg-[#FAF9F6] px-3.5 py-1.5 text-xs font-medium text-[#0A0908] transition-colors hover:border-[#A56041] hover:text-[#614035]"
            >
              {copiedTarget === "stats" ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#614035]" aria-hidden="true" />
                  Stats Copied
                </>
              ) : (
                <>
                  <BarChart3 className="h-3.5 w-3.5 text-[#614035]" aria-hidden="true" />
                  Copy Statistics
                </>
              )}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {statCards.map((card) => (
            <div
              key={card.label}
              className={`rounded-xl border p-4 transition-colors ${
                card.highlight
                  ? "border-[#A56041]/45 bg-[#F2ECE0]"
                  : "border-[#B3AFA4]/55 bg-[#FAF9F6]"
              }`}
            >
              <p
                className={`font-mono text-[11px] uppercase ${
                  card.highlight ? "text-[#614035]" : "text-[#5F778A]"
                }`}
              >
                {card.label}
              </p>
              <p className="mt-1 font-serif text-2xl font-normal tracking-tight text-[#0A0908] tabular-nums sm:text-3xl">
                {card.value}
              </p>
              <p className="mt-1 font-mono text-[10px] text-[#57524B]">
                {card.hint}
              </p>
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Bench: Large Text Editor & Actions */}
        <section
          aria-label="Text editor"
          className="min-w-0 rounded-2xl border border-[#B3AFA4]/60 bg-[#FAF9F6] p-5 sm:p-6 lg:col-span-8"
        >
          {/* Editor Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#B3AFA4]/45 pb-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold tracking-[-0.01em] text-[#0A0908]">
                Document Editor
              </h2>
              <span className="rounded border border-[#5F778A]/30 bg-[#5F778A]/10 px-2 py-0.5 font-mono text-[11px] font-medium text-[#5F778A] tabular-nums">
                {analysis.wordCount.toLocaleString()}{" "}
                {analysis.wordCount === 1 ? "word" : "words"} ·{" "}
                {analysis.characterCount.toLocaleString()}{" "}
                {analysis.characterCount === 1 ? "char" : "chars"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handlePasteText}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#B3AFA4]/65 bg-[#F2ECE0] px-3 py-1.5 text-xs font-medium text-[#0A0908] transition-colors hover:border-[#614035]"
              >
                <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                Paste
              </button>

              <button
                type="button"
                disabled={!text}
                onClick={handleSelectAll}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#B3AFA4]/65 bg-[#F4F4EF] px-3 py-1.5 text-xs font-medium text-[#0A0908] transition-colors hover:border-[#614035] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <MousePointerClick className="h-3.5 w-3.5" aria-hidden="true" />
                Select All
              </button>

              <button
                type="button"
                disabled={!text}
                onClick={handleCopyText}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#B3AFA4]/65 bg-[#F4F4EF] px-3 py-1.5 text-xs font-medium text-[#0A0908] transition-colors hover:border-[#614035] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {copiedTarget === "text" ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#614035]" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy Text
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={!text}
                onClick={handleClearText}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#B3AFA4]/65 bg-[#F4F4EF] px-3 py-1.5 text-xs font-medium text-[#57524B] transition-colors hover:border-[#9C1F12]/50 hover:text-[#9C1F12] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                Clear Text
              </button>
            </div>
          </div>

          {/* Textarea */}
          <div className="mt-4">
            <label htmlFor="word-counter-input" className="sr-only">
              Enter or paste text to analyze
            </label>
            <textarea
              ref={textareaRef}
              id="word-counter-input"
              rows={15}
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Paste or start typing your text here..."
              spellCheck
              className="min-h-[340px] w-full resize-y rounded-xl border border-[#B3AFA4]/75 bg-[#F4F4EF] p-4 text-sm leading-relaxed text-[#0A0908] placeholder:text-[#57524B]/65 focus:border-[#A56041] focus:ring-2 focus:ring-[#A56041]/20 focus:outline-none sm:p-5 sm:text-[15px]"
            />
          </div>

          {/* Bottom Editor Export & Reset Row */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="font-mono text-[11px] text-[#57524B] tabular-nums">
              {analysis.charactersWithoutSpaces.toLocaleString()} chars without
              spaces · {analysis.sentenceCount.toLocaleString()}{" "}
              {analysis.sentenceCount === 1 ? "sentence" : "sentences"} ·{" "}
              {analysis.paragraphCount.toLocaleString()}{" "}
              {analysis.paragraphCount === 1 ? "paragraph" : "paragraphs"}
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleResetEditor}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#B3AFA4]/70 bg-[#F2ECE0] px-3.5 py-2 text-xs font-medium text-[#0A0908] transition-colors hover:border-[#614035]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset Editor
              </button>

              <button
                type="button"
                disabled={!text}
                onClick={handleDownloadTxt}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#0A0908] px-4 py-2 text-xs font-medium text-[#F4F4EF] transition-colors hover:bg-[#614035] disabled:cursor-not-allowed disabled:bg-[#B3AFA4]/55 disabled:text-[#57524B]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Download TXT
              </button>
            </div>
          </div>
        </section>

        {/* Right Dock: Reading/Speaking Speeds & Keyword Analysis */}
        <aside className="min-w-0 space-y-5 lg:col-span-4">
          {/* Reading & Speaking Time Controls */}
          <section
            aria-label="Reading and speaking speed settings"
            className="rounded-2xl border border-[#B3AFA4]/65 bg-[#FAF9F6] p-6"
          >
            <div className="border-b border-[#B3AFA4]/40 pb-4">
              <p className="font-mono text-[11px] font-medium tracking-[0.09em] text-[#5F778A] uppercase">
                Time Estimates
              </p>
              <h2 className="mt-1 font-serif text-xl font-normal text-[#0A0908]">
                Reading & speaking pace
              </h2>
            </div>

            {/* Reading Speed */}
            <div className="mt-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="reading-wpm-input"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0A0908]"
                >
                  <Timer className="h-3.5 w-3.5 text-[#A56041]" aria-hidden="true" />
                  Reading speed
                </label>
                <span className="rounded bg-[#A56041]/12 px-2 py-0.5 font-mono text-xs font-semibold text-[#A56041] tabular-nums">
                  {analysis.readingTime.formatted}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex flex-1 items-center rounded-lg border border-[#B3AFA4]/75 bg-[#F4F4EF] pr-2.5 focus-within:border-[#A56041] focus-within:ring-2 focus-within:ring-[#A56041]/20">
                  <input
                    id="reading-wpm-input"
                    type="number"
                    min={MIN_READING_WPM}
                    max={MAX_READING_WPM}
                    value={readingWpmInput}
                    onChange={(event) => setReadingWpmInput(event.target.value)}
                    className="w-full bg-transparent px-3 py-1.5 font-mono text-xs text-[#0A0908] focus:outline-none"
                  />
                  <span className="font-mono text-[10px] text-[#57524B]">
                    WPM
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {READING_SPEED_PRESETS.map((preset) => {
                  const active = readingWpm === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setReadingWpmInput(String(preset))}
                      className={`rounded-md border py-1 font-mono text-[11px] transition-colors ${
                        active
                          ? "border-[#A56041] bg-[#A56041] font-semibold text-[#F4F4EF]"
                          : "border-[#B3AFA4]/55 bg-[#F4F4EF] text-[#57524B] hover:border-[#614035]/60 hover:text-[#0A0908]"
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Speaking Speed */}
            <div className="mt-5 space-y-2.5 border-t border-[#B3AFA4]/40 pt-5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="speaking-wpm-input"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0A0908]"
                >
                  <Mic className="h-3.5 w-3.5 text-[#614035]" aria-hidden="true" />
                  Speaking speed
                </label>
                <span className="rounded bg-[#614035]/12 px-2 py-0.5 font-mono text-xs font-semibold text-[#614035] tabular-nums">
                  {analysis.speakingTime.formatted}
                </span>
              </div>

              <div className="flex items-center rounded-lg border border-[#B3AFA4]/75 bg-[#F4F4EF] pr-2.5 focus-within:border-[#A56041] focus-within:ring-2 focus-within:ring-[#A56041]/20">
                <input
                  id="speaking-wpm-input"
                  type="number"
                  min={MIN_SPEAKING_WPM}
                  max={MAX_SPEAKING_WPM}
                  value={speakingWpmInput}
                  onChange={(event) => setSpeakingWpmInput(event.target.value)}
                  className="w-full bg-transparent px-3 py-1.5 font-mono text-xs text-[#0A0908] focus:outline-none"
                />
                <span className="font-mono text-[10px] text-[#57524B]">WPM</span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {SPEAKING_SPEED_PRESETS.map((preset) => {
                  const active = speakingWpm === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setSpeakingWpmInput(String(preset))}
                      className={`rounded-md border py-1 font-mono text-[11px] transition-colors ${
                        active
                          ? "border-[#614035] bg-[#614035] font-semibold text-[#F4F4EF]"
                          : "border-[#B3AFA4]/55 bg-[#F4F4EF] text-[#57524B] hover:border-[#614035]/60 hover:text-[#0A0908]"
                      }`}
                    >
                      {preset} WPM
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Keyword Frequency Analysis */}
          <section
            aria-label="Keyword frequency analysis"
            className="rounded-2xl border border-[#B3AFA4]/65 bg-[#FAF9F6] p-6"
          >
            <div className="border-b border-[#B3AFA4]/40 pb-4">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-[11px] font-medium tracking-[0.09em] text-[#5F778A] uppercase">
                  Keyword Analysis
                </p>
                {analysis.uniqueWordCount > 0 ? (
                  <span className="font-mono text-[10px] text-[#5F778A] tabular-nums">
                    {analysis.uniqueWordCount.toLocaleString()} unique
                  </span>
                ) : null}
              </div>
              <h2 className="mt-1 font-serif text-xl font-normal text-[#0A0908]">
                Most frequent words
              </h2>

              <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#B3AFA4]/55 bg-[#F2ECE0]/70 px-3 py-2 text-xs text-[#0A0908]">
                <span>Include common stop words</span>
                <input
                  type="checkbox"
                  checked={includeStopWords}
                  onChange={(event) => setIncludeStopWords(event.target.checked)}
                  className="h-4 w-4 accent-[#A56041]"
                />
              </label>
            </div>

            {analysis.keywords.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-[#B3AFA4]/65 bg-[#F4F4EF] px-4 py-6 text-center text-xs leading-relaxed text-[#57524B]">
                {analysis.wordCount === 0
                  ? "Start typing or paste text to inspect keyword frequency and density."
                  : "All tokens matched numbers or common English stop words. Enable “Include common stop words” above to inspect them."}
              </p>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {analysis.keywords.map((item, idx) => {
                  const barWidth = Math.max(
                    6,
                    Math.round((item.count / maxKeywordCount) * 100)
                  );
                  return (
                    <li
                      key={item.word}
                      className="rounded-lg border border-[#B3AFA4]/45 bg-[#F4F4EF] px-3 py-2"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="font-mono text-[10px] text-[#5F778A] tabular-nums">
                            {String(idx + 1).padStart(2, "0")}
                          </span>
                          <span className="truncate font-medium text-[#0A0908]">
                            {item.word}
                          </span>
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-[#614035] tabular-nums">
                          {item.count}×{" "}
                          <span className="text-[#57524B]">
                            ({item.percentage}%)
                          </span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E3DDD0]">
                        <div
                          className="h-full rounded-full bg-[#A56041] transition-all duration-150"
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
