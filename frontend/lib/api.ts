export interface PublicUser {
  id: string;
  name: string;
  email: string;
  emailVerified?: boolean;
  planTier: "free";
  createdAt: string;
}

export interface SessionResponse {
  authenticated: boolean;
  user: PublicUser | null;
  entitlements: {
    planTier: "free";
    proAvailable: boolean;
  };
  csrfToken?: string;
}

export type PresetToolId = "image-compressor" | "image-resizer";
export type HistoryToolId =
  | "pdf-merger"
  | "pdf-compressor"
  | "image-compressor"
  | "image-resizer"
  | "word-counter";

export interface ImageCompressorPresetSettings {
  mode: "quality" | "target-size";
  quality: 30 | 50 | 70 | 80 | 90 | 100;
  targetSizeValue: number;
  targetSizeUnit: "KB" | "MB";
  outputFormat: "original" | "image/jpeg" | "image/webp";
  maxWidth: number | null;
  maxHeight: number | null;
}

export interface ImageResizerPresetSettings {
  method: "dimensions" | "percentage" | "preset";
  width: number | null;
  height: number | null;
  lockAspectRatio: boolean;
  aspectAnchor: "width" | "height";
  fitMode: "exact" | "cover";
  percentage: number | null;
  presetId: string | null;
  outputFormat: "original" | "image/jpeg" | "image/png" | "image/webp";
  jpegBackgroundColor: string;
  targetSizeBytes?: number;
}

export type PresetSettings =
  | ImageCompressorPresetSettings
  | ImageResizerPresetSettings;

export interface SavedPresetRecord {
  id: string;
  toolId: PresetToolId;
  name: string;
  schemaVersion: number;
  settings: PresetSettings;
  lastUsedAt: string | null;
  useCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceHistoryEntry {
  id: string;
  toolId: HistoryToolId;
  action: string;
  itemCount: number;
  summary: Record<string, string | number | boolean>;
  presetId: string | null;
  presetName: string | null;
  createdAt: string;
}

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/+$/, "");

export interface ProPlanDetails {
  planId: string;
  name: string;
  amount: number;
  currency: string;
  period: string;
  interval: number;
  durationSeconds: number;
  testMode?: boolean;
  totalCycles?: number;
}

export interface ProPlanResponse {
  enabled: boolean;
  seats: number;
  plan: ProPlanDetails | null;
}

export function formatCurrencyAmount(
  amountInSmallestUnit: number,
  currency: string
): string {
  const zeroDecimal = new Set(["JPY", "KRW", "VND"]);
  const major = zeroDecimal.has(currency)
    ? amountInSmallestUnit
    : amountInSmallestUnit / 100;
  const locale = currency === "INR" ? "en-IN" : "en-US";
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      maximumFractionDigits: Number.isInteger(major) ? 0 : 2,
    }).format(major);
  } catch {
    return `${currency} ${major}`;
  }
}

export function formatBillingInterval(period: string, interval: number): string {
  const unit =
    period === "daily"
      ? "day"
      : period === "weekly"
        ? "week"
        : period === "yearly"
          ? "year"
          : "month";
  return interval > 1 ? `${interval} ${unit}s` : unit;
}

// Kept strictly in runtime memory (never localStorage) for double-submit CSRF header
let cachedCsrfToken = "";

export function setCachedCsrfToken(token?: string | null) {
  if (typeof token === "string" && token.length > 0) {
    cachedCsrfToken = token;
  }
}

function readCsrfCookieFromDocument(): string {
  if (typeof document === "undefined") {
    return "";
  }
  const cookies = document.cookie.split(";");
  for (const part of cookies) {
    const trimmed = part.trim();
    if (trimmed.startsWith("toolnest_csrf=")) {
      return decodeURIComponent(trimmed.slice("toolnest_csrf=".length));
    }
  }
  return "";
}

async function ensureCsrfToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh) {
    if (cachedCsrfToken) {
      return cachedCsrfToken;
    }
    const fromCookie = readCsrfCookieFromDocument();
    if (fromCookie) {
      cachedCsrfToken = fromCookie;
      return fromCookie;
    }
  }

  const res = await fetch(`${API_BASE}/api/auth/csrf`, {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });
  const payload = await res.json().catch(() => null);
  const token = payload?.csrfToken || readCsrfCookieFromDocument();
  if (typeof token === "string" && token.length > 0) {
    cachedCsrfToken = token;
    return token;
  }
  return "";
}

export async function apiFetch<T>(
  urlPath: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
    retryOnCsrf?: boolean;
  } = {}
): Promise<T> {
  const method = options.method || "GET";
  const isMutation = !["GET", "HEAD"].includes(method);
  const headers: Record<string, string> = {};

  if (options.body !== undefined) {
    headers["Content-Type"] = options.body instanceof Blob ? "application/octet-stream" : "application/json";
  }

  if (isMutation) {
    const csrf = await ensureCsrfToken(false);
    if (csrf) {
      headers["X-CSRF-Token"] = csrf;
    }
  }

  const res = await fetch(`${API_BASE}${urlPath}`, {
    method,
    credentials: "include",
    cache: "no-store",
    headers,
    body: options.body instanceof Blob ? options.body : options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const payload = await res.json().catch(() => null);

  if (payload && typeof payload.csrfToken === "string") {
    setCachedCsrfToken(payload.csrfToken);
  }

  if (!res.ok) {
    const errorCode = payload?.error?.code || "REQUEST_FAILED";
    const errorMessage =
      payload?.error?.message || `Request failed with status ${res.status}.`;

    if (
      isMutation &&
      res.status === 403 &&
      errorCode === "CSRF_INVALID" &&
      options.retryOnCsrf !== false
    ) {
      const freshToken = await ensureCsrfToken(true);
      if (freshToken) {
        return apiFetch<T>(urlPath, { ...options, retryOnCsrf: false });
      }
    }

    throw new ApiError(res.status, errorCode, errorMessage);
  }

  return payload as T;
}

/**
 * Validates post-auth redirect paths so only safe internal App Router paths are followed.
 */
export function sanitizeReturnTo(
  raw: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (!raw || typeof raw !== "string") {
    return fallback;
  }
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    trimmed.includes("\0")
  ) {
    return fallback;
  }
  // Prevent loops back into auth screens
  if (trimmed === "/login" || trimmed === "/signup") {
    return fallback;
  }
  return trimmed;
}
