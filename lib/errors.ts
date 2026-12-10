// Structured, user-safe application error model and normalizer.
// Repositories, context actions, and future API clients throw `AppError` with
// a machine-readable `code`, `retryable` flag, and a message safe to display
// directly in banners, alerts, or full-screen error states.

export type AppErrorCode =
  | "NETWORK_OFFLINE"
  | "TIMEOUT"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "VALIDATION"
  | "SERVER_ERROR"
  | "STORAGE_ERROR"
  | "UNKNOWN";

export interface AppErrorOptions {
  code?: AppErrorCode;
  retryable?: boolean;
  status?: number;
  cause?: unknown;
}

export const DEFAULT_ERROR_MESSAGES: Record<AppErrorCode, string> = {
  NETWORK_OFFLINE: "You appear to be offline. Check your connection and try again.",
  TIMEOUT: "The request took too long. Please try again.",
  UNAUTHORIZED: "Your session has expired. Please log in again.",
  FORBIDDEN: "You don't have permission to perform this action.",
  NOT_FOUND: "The requested item could not be found.",
  CONFLICT: "This conflicts with existing data. Please review and try again.",
  VALIDATION: "Please check your input and try again.",
  SERVER_ERROR: "We're having trouble reaching the server. Please try again shortly.",
  STORAGE_ERROR: "We couldn't access local app data. Please try again.",
  UNKNOWN: "Something went wrong. Please try again.",
};

const DEFAULT_RETRYABLE: Record<AppErrorCode, boolean> = {
  NETWORK_OFFLINE: true,
  TIMEOUT: true,
  UNAUTHORIZED: false,
  FORBIDDEN: false,
  NOT_FOUND: false,
  CONFLICT: false,
  VALIDATION: false,
  SERVER_ERROR: true,
  STORAGE_ERROR: true,
  UNKNOWN: true,
};

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly retryable: boolean;
  readonly status?: number;
  readonly cause?: unknown;

  constructor(message: string, options: AppErrorOptions = {}) {
    const code: AppErrorCode = options.code ?? "VALIDATION";
    const safeMessage = message.trim() ? message : DEFAULT_ERROR_MESSAGES[code];
    super(safeMessage);

    this.name = "AppError";
    this.code = code;
    this.retryable = options.retryable ?? DEFAULT_RETRYABLE[code];
    this.status = options.status;
    this.cause = options.cause;

    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function isConnectivityError(error: AppError): boolean {
  return (
    error.code === "NETWORK_OFFLINE" ||
    error.code === "TIMEOUT" ||
    error.code === "SERVER_ERROR"
  );
}

const TIMEOUT_PATTERN = /\b(timed?\s*out|timeout|etimedout)\b/i;
const NETWORK_PATTERN =
  /(network request failed|failed to fetch|load failed|networkerror|internet connection appears to be offline|offline|enotfound|econnrefused|econnreset|err_network)/i;
const STORAGE_PATTERN = /(sqlite|database|asyncstorage|storage)/i;

function extractHttpStatus(err: unknown): number | undefined {
  if (typeof err !== "object" || err === null) return undefined;
  const record = err as Record<string, unknown>;
  const candidate = record.status ?? record.statusCode;
  if (typeof candidate === "number" && Number.isInteger(candidate) && candidate >= 100 && candidate <= 599) {
    return candidate;
  }
  return undefined;
}

function codeFromHttpStatus(status: number): AppErrorCode {
  if (status === 401) return "UNAUTHORIZED";
  if (status === 403) return "FORBIDDEN";
  if (status === 404) return "NOT_FOUND";
  if (status === 408) return "TIMEOUT";
  if (status === 409) return "CONFLICT";
  if (status === 400 || status === 422) return "VALIDATION";
  if (status === 429 || status >= 500) return "SERVER_ERROR";
  return "UNKNOWN";
}

/**
 * Normalizes any thrown value into a structured `AppError` with a safe
 * user-facing message. Existing `AppError` instances pass through unchanged.
 */
export function toAppError(err: unknown, fallbackMessage?: string): AppError {
  if (err instanceof AppError) {
    return err;
  }

  const status = extractHttpStatus(err);
  if (status !== undefined) {
    const code = codeFromHttpStatus(status);
    return new AppError(DEFAULT_ERROR_MESSAGES[code], {
      code,
      status,
      cause: err,
    });
  }

  if (err instanceof Error) {
    if (
      err.name === "AbortError" ||
      err.name === "TimeoutError" ||
      TIMEOUT_PATTERN.test(err.message)
    ) {
      return new AppError(DEFAULT_ERROR_MESSAGES.TIMEOUT, {
        code: "TIMEOUT",
        cause: err,
      });
    }

    if (NETWORK_PATTERN.test(err.message)) {
      return new AppError(DEFAULT_ERROR_MESSAGES.NETWORK_OFFLINE, {
        code: "NETWORK_OFFLINE",
        cause: err,
      });
    }

    if (STORAGE_PATTERN.test(err.message)) {
      return new AppError(DEFAULT_ERROR_MESSAGES.STORAGE_ERROR, {
        code: "STORAGE_ERROR",
        cause: err,
      });
    }
  }

  return new AppError(fallbackMessage?.trim() || DEFAULT_ERROR_MESSAGES.UNKNOWN, {
    code: "UNKNOWN",
    cause: err,
  });
}
