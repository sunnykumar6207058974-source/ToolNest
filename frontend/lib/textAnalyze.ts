export const DEFAULT_READING_WPM = 200;
export const DEFAULT_SPEAKING_WPM = 130;
export const MIN_READING_WPM = 50;
export const MAX_READING_WPM = 1000;
export const MIN_SPEAKING_WPM = 50;
export const MAX_SPEAKING_WPM = 600;
export const DEFAULT_KEYWORD_LIMIT = 15;

export const READING_SPEED_PRESETS = [150, 200, 250, 300] as const;
export const SPEAKING_SPEED_PRESETS = [100, 130, 160] as const;

export const COMMON_ENGLISH_STOP_WORDS = new Set<string>([
  "a",
  "about",
  "above",
  "after",
  "again",
  "against",
  "all",
  "am",
  "an",
  "and",
  "any",
  "are",
  "aren't",
  "as",
  "at",
  "be",
  "because",
  "been",
  "before",
  "being",
  "below",
  "between",
  "both",
  "but",
  "by",
  "can",
  "can't",
  "cannot",
  "could",
  "couldn't",
  "did",
  "didn't",
  "do",
  "does",
  "doesn't",
  "doing",
  "don't",
  "down",
  "during",
  "each",
  "few",
  "for",
  "from",
  "further",
  "had",
  "hadn't",
  "has",
  "hasn't",
  "have",
  "haven't",
  "having",
  "he",
  "he'd",
  "he'll",
  "he's",
  "her",
  "here",
  "hers",
  "herself",
  "him",
  "himself",
  "his",
  "how",
  "i",
  "i'd",
  "i'll",
  "i'm",
  "i've",
  "if",
  "in",
  "into",
  "is",
  "isn't",
  "it",
  "it's",
  "its",
  "itself",
  "just",
  "me",
  "might",
  "more",
  "most",
  "must",
  "my",
  "myself",
  "no",
  "nor",
  "not",
  "now",
  "of",
  "off",
  "on",
  "once",
  "only",
  "or",
  "other",
  "ought",
  "our",
  "ours",
  "ourselves",
  "out",
  "over",
  "own",
  "same",
  "shall",
  "she",
  "she'd",
  "she'll",
  "she's",
  "should",
  "shouldn't",
  "so",
  "some",
  "such",
  "than",
  "that",
  "that's",
  "the",
  "their",
  "theirs",
  "them",
  "themselves",
  "then",
  "there",
  "there's",
  "these",
  "they",
  "they'd",
  "they'll",
  "they're",
  "they've",
  "this",
  "those",
  "through",
  "to",
  "too",
  "under",
  "until",
  "up",
  "very",
  "was",
  "wasn't",
  "we",
  "we'd",
  "we'll",
  "we're",
  "we've",
  "were",
  "weren't",
  "what",
  "what's",
  "when",
  "where",
  "which",
  "while",
  "who",
  "whom",
  "why",
  "will",
  "with",
  "won't",
  "would",
  "wouldn't",
  "you",
  "you'd",
  "you'll",
  "you're",
  "you've",
  "your",
  "yours",
  "yourself",
  "yourselves",
]);

export interface DurationEstimate {
  totalSeconds: number;
  minutes: number;
  seconds: number;
  wpm: number;
  formatted: string;
}

export interface KeywordFrequencyItem {
  word: string;
  count: number;
  percentage: number;
}

export interface TextAnalysisOptions {
  readingWpm?: number;
  speakingWpm?: number;
  includeStopWords?: boolean;
  keywordLimit?: number;
}

export interface TextAnalysisResult {
  wordCount: number;
  characterCount: number;
  charactersWithoutSpaces: number;
  sentenceCount: number;
  paragraphCount: number;
  averageWordLength: number;
  uniqueWordCount: number;
  readingTime: DurationEstimate;
  speakingTime: DurationEstimate;
  keywords: KeywordFrequencyItem[];
}

const WORD_TOKEN_REGEX =
  /\p{N}+(?:[.,]\p{N}+)+|[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu;
const LETTER_REGEX = /\p{L}/u;
const WORD_CHAR_STRIP_REGEX = /[^\p{L}\p{N}]/gu;
const DECIMAL_DOT_REGEX = /(\d)\.(\d)/g;
const SENTENCE_SPLIT_REGEX = /[.!?]+|\n{2,}/;
const HAS_ALNUM_REGEX = /[\p{L}\p{N}]/u;

export function clampWpm(
  value: number | undefined,
  min: number,
  max: number,
  fallback: number
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function computeDurationFromWords(
  wordCount: number,
  wpm: number
): DurationEstimate {
  const safeWpm = Math.max(1, Math.round(wpm));
  if (wordCount <= 0) {
    return {
      totalSeconds: 0,
      minutes: 0,
      seconds: 0,
      wpm: safeWpm,
      formatted: "0m 0s",
    };
  }

  const totalSeconds = Math.max(1, Math.round((wordCount / safeWpm) * 60));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return {
    totalSeconds,
    minutes,
    seconds,
    wpm: safeWpm,
    formatted: `${minutes}m ${seconds}s`,
  };
}

function countNonWhitespaceAndParagraphs(text: string): {
  charactersWithoutSpaces: number;
  paragraphCount: number;
} {
  let charactersWithoutSpaces = 0;
  let paragraphCount = 0;
  let currentLineHasContent = false;

  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code === 10 || code === 13) {
      if (currentLineHasContent) {
        paragraphCount += 1;
        currentLineHasContent = false;
      }
      if (code === 13 && i + 1 < text.length && text.charCodeAt(i + 1) === 10) {
        i += 1;
      }
      continue;
    }

    const ch = text[i];
    if (ch.trim().length > 0) {
      charactersWithoutSpaces += 1;
      currentLineHasContent = true;
    }
  }

  if (currentLineHasContent) {
    paragraphCount += 1;
  }

  return { charactersWithoutSpaces, paragraphCount };
}

function countSentences(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) {
    return 0;
  }

  // Normalize line endings & collapse decimal dots (e.g. 19.95) before splitting sentences
  const normalizedDecimals = trimmed
    .replace(/\r\n/g, "\n")
    .replace(DECIMAL_DOT_REGEX, "$1$2");
  const segments = normalizedDecimals.split(SENTENCE_SPLIT_REGEX);
  let count = 0;

  for (const segment of segments) {
    if (HAS_ALNUM_REGEX.test(segment)) {
      count += 1;
    }
  }

  return count;
}

export function analyzeText(
  text: string,
  options: TextAnalysisOptions = {}
): TextAnalysisResult {
  const readingWpm = clampWpm(
    options.readingWpm,
    MIN_READING_WPM,
    MAX_READING_WPM,
    DEFAULT_READING_WPM
  );
  const speakingWpm = clampWpm(
    options.speakingWpm,
    MIN_SPEAKING_WPM,
    MAX_SPEAKING_WPM,
    DEFAULT_SPEAKING_WPM
  );
  const includeStopWords = options.includeStopWords ?? false;
  const keywordLimit = Math.max(1, options.keywordLimit ?? DEFAULT_KEYWORD_LIMIT);

  const characterCount = text.length;

  if (characterCount === 0) {
    return {
      wordCount: 0,
      characterCount: 0,
      charactersWithoutSpaces: 0,
      sentenceCount: 0,
      paragraphCount: 0,
      averageWordLength: 0,
      uniqueWordCount: 0,
      readingTime: computeDurationFromWords(0, readingWpm),
      speakingTime: computeDurationFromWords(0, speakingWpm),
      keywords: [],
    };
  }

  const { charactersWithoutSpaces, paragraphCount } =
    countNonWhitespaceAndParagraphs(text);
  const sentenceCount = countSentences(text);

  let wordCount = 0;
  let totalWordChars = 0;
  const keywordCounts = new Map<string, number>();

  for (const match of text.matchAll(WORD_TOKEN_REGEX)) {
    const rawToken = match[0];
    wordCount += 1;

    const stripped = rawToken.replace(WORD_CHAR_STRIP_REGEX, "");
    totalWordChars += stripped.length > 0 ? stripped.length : rawToken.length;

    const normalized = rawToken.toLowerCase().replace(/’/g, "'");
    if (!LETTER_REGEX.test(normalized)) {
      continue;
    }
    if (!includeStopWords && COMMON_ENGLISH_STOP_WORDS.has(normalized)) {
      continue;
    }
    keywordCounts.set(normalized, (keywordCounts.get(normalized) ?? 0) + 1);
  }

  const averageWordLength =
    wordCount > 0 ? Number((totalWordChars / wordCount).toFixed(1)) : 0;

  const sortedKeywords: KeywordFrequencyItem[] = Array.from(
    keywordCounts.entries()
  )
    .sort((a, b) => {
      if (b[1] !== a[1]) {
        return b[1] - a[1];
      }
      return a[0].localeCompare(b[0]);
    })
    .slice(0, keywordLimit)
    .map(([word, count]) => ({
      word,
      count,
      percentage:
        wordCount > 0 ? Number(((count / wordCount) * 100).toFixed(1)) : 0,
    }));

  return {
    wordCount,
    characterCount,
    charactersWithoutSpaces,
    sentenceCount,
    paragraphCount,
    averageWordLength,
    uniqueWordCount: keywordCounts.size,
    readingTime: computeDurationFromWords(wordCount, readingWpm),
    speakingTime: computeDurationFromWords(wordCount, speakingWpm),
    keywords: sortedKeywords,
  };
}

export function formatStatsReport(analysis: TextAnalysisResult): string {
  const lines = [
    "ToolNest — Text Analysis Summary",
    "--------------------------------",
    `Total Words: ${analysis.wordCount.toLocaleString()}`,
    `Characters: ${analysis.characterCount.toLocaleString()}`,
    `Characters (no spaces): ${analysis.charactersWithoutSpaces.toLocaleString()}`,
    `Sentences: ${analysis.sentenceCount.toLocaleString()}`,
    `Paragraphs: ${analysis.paragraphCount.toLocaleString()}`,
    `Average Word Length: ${analysis.averageWordLength} chars`,
    `Reading Time (${analysis.readingTime.wpm} WPM): ${analysis.readingTime.formatted}`,
    `Speaking Time (${analysis.speakingTime.wpm} WPM): ${analysis.speakingTime.formatted}`,
  ];

  if (analysis.keywords.length > 0) {
    lines.push("", "Top Keywords:");
    for (const item of analysis.keywords) {
      lines.push(`- ${item.word}: ${item.count} (${item.percentage}%)`);
    }
  }

  return lines.join("\n");
}
