import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_READING_WPM,
  DEFAULT_SPEAKING_WPM,
  analyzeText,
  clampWpm,
  computeDurationFromWords,
  formatStatsReport,
} from "../lib/textAnalyze.ts";

test("handles empty and whitespace-only input cleanly", () => {
  for (const blank of ["", "   ", "\n\t\r\n  "]) {
    const res = analyzeText(blank);
    assert.equal(res.wordCount, 0);
    assert.equal(res.characterCount, blank.length);
    assert.equal(res.charactersWithoutSpaces, 0);
    assert.equal(res.sentenceCount, 0);
    assert.equal(res.paragraphCount, 0);
    assert.equal(res.averageWordLength, 0);
    assert.equal(res.readingTime.formatted, "0m 0s");
    assert.equal(res.speakingTime.formatted, "0m 0s");
    assert.deepEqual(res.keywords, []);
  }
});

test("handles single words, multiple paragraphs, and line endings accurately", () => {
  const single = analyzeText("Editorial");
  assert.equal(single.wordCount, 1);
  assert.equal(single.characterCount, 9);
  assert.equal(single.charactersWithoutSpaces, 9);
  assert.equal(single.sentenceCount, 1);
  assert.equal(single.paragraphCount, 1);
  assert.equal(single.averageWordLength, 9);

  const multiPara = analyzeText(
    "First paragraph starts here.\n\nSecond paragraph has more text!\r\n\r\nThird line."
  );
  assert.equal(multiPara.wordCount, 11);
  assert.equal(multiPara.sentenceCount, 3);
  assert.equal(multiPara.paragraphCount, 3);
});

test("handles punctuation, contractions, numbers, decimals, and special characters", () => {
  // Standalone punctuation and symbols must not inflate word or sentence count
  const symbolsOnly = analyzeText("--- ... ?! @#$%^&*()");
  assert.equal(symbolsOnly.wordCount, 0);
  assert.equal(symbolsOnly.sentenceCount, 0);

  // Numbers & decimals must not falsely split one sentence into two
  const mixed = analyzeText("Order 42 costs $19.95 in 2026! Wait... really?!");
  assert.equal(mixed.wordCount, 8);
  assert.equal(mixed.sentenceCount, 3);

  // "Don't" (1), "stop" (2), "well-known" (3), "café" (4), "tools" (5), "work" (6)
  const contractions = analyzeText("Don't stop—well-known café tools work.");
  assert.equal(contractions.wordCount, 6);
  assert.equal(contractions.sentenceCount, 1);
});

test("computes reading time (200 WPM) and speaking time (130 WPM) in minutes and seconds", () => {
  assert.equal(DEFAULT_READING_WPM, 200);
  assert.equal(DEFAULT_SPEAKING_WPM, 130);

  assert.equal(computeDurationFromWords(250, 200).formatted, "1m 15s");
  assert.equal(computeDurationFromWords(130, 130).formatted, "1m 0s");
  assert.equal(computeDurationFromWords(50, 200).formatted, "0m 15s");
  assert.equal(computeDurationFromWords(1, 200).formatted, "0m 1s");

  // Adjustable speed calculation + clamping
  assert.equal(clampWpm(300, 50, 1000, 200), 300);
  assert.equal(clampWpm(10, 50, 1000, 200), 50);

  const words100 = Array.from({ length: 100 }, () => "toolnest").join(" ");
  const fast = analyzeText(words100, { readingWpm: 300, speakingWpm: 100 });
  assert.equal(fast.readingTime.formatted, "0m 20s");
  assert.equal(fast.speakingTime.formatted, "1m 0s");
});

test("computes keyword frequency and percentage of total words with stop-word toggle", () => {
  const sample =
    "The quick editor counts the quick words and the clean editor checks counts.";
  // Total words: 13 ("the":3, "quick":2, "editor":2, "counts":2, "words":1, "and":1, "clean":1, "checks":1)

  const filtered = analyzeText(sample, { includeStopWords: false });
  assert.equal(filtered.wordCount, 13);
  assert.deepEqual(
    filtered.keywords.slice(0, 3).map((k) => k.word),
    ["counts", "editor", "quick"]
  );
  // "counts": 2 / 13 = 15.4%
  assert.equal(filtered.keywords[0].count, 2);
  assert.equal(filtered.keywords[0].percentage, 15.4);

  const unfiltered = analyzeText(sample, { includeStopWords: true });
  assert.equal(unfiltered.keywords[0].word, "the");
  assert.equal(unfiltered.keywords[0].count, 3);
  assert.equal(unfiltered.keywords[0].percentage, 23.1);
});

test("generates readable statistics report and processes very large text efficiently", () => {
  const reportInput = analyzeText(
    "ToolNest keeps your text private.\n\nSecond paragraph for summary verification."
  );
  const report = formatStatsReport(reportInput);
  assert.match(report, /Total Words: 10/);
  assert.match(report, /Sentences: 2/);
  assert.match(report, /Paragraphs: 2/);
  assert.match(report, /Reading Time \(200 WPM\): 0m 3s/);
  assert.match(report, /Speaking Time \(130 WPM\): 0m 5s/);
  assert.match(report, /Top Keywords:/);

  // Stress test: 25,000 words (~165 KB) must run rapidly without choking
  const largeBlock = Array.from(
    { length: 2500 },
    () => "Alpha beta gamma delta epsilon zeta eta theta iota kappa."
  ).join("\n\n");

  const start = performance.now();
  const largeResult = analyzeText(largeBlock);
  const elapsedMs = performance.now() - start;

  assert.equal(largeResult.wordCount, 25000);
  assert.equal(largeResult.paragraphCount, 2500);
  assert.equal(largeResult.sentenceCount, 2500);
  assert.equal(largeResult.readingTime.formatted, "125m 0s");
  assert.ok(elapsedMs < 500, `Expected <500ms, got ${elapsedMs.toFixed(1)}ms`);
});
