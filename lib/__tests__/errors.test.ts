import {
  AppError,
  DEFAULT_ERROR_MESSAGES,
  isConnectivityError,
  toAppError,
} from "@/lib/errors";

describe("AppError", () => {
  it("preserves backwards-compatible 1-argument construction with sensible defaults", () => {
    const err = new AppError("That username is already taken.");

    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(AppError);
    expect(err.name).toBe("AppError");
    expect(err.message).toBe("That username is already taken.");
    expect(err.code).toBe("VALIDATION");
    expect(err.retryable).toBe(false);
    expect(err.status).toBeUndefined();
  });

  it("supports explicit code, retryable override, status, and cause", () => {
    const cause = new Error("socket closed");
    const err = new AppError("Server busy", {
      code: "SERVER_ERROR",
      status: 503,
      cause,
    });

    expect(err.code).toBe("SERVER_ERROR");
    expect(err.retryable).toBe(true);
    expect(err.status).toBe(503);
    expect(err.cause).toBe(cause);

    const nonRetryable = new AppError("Custom", {
      code: "NETWORK_OFFLINE",
      retryable: false,
    });
    expect(nonRetryable.retryable).toBe(false);
  });

  it("falls back to a safe default message when constructed with a blank string", () => {
    const err = new AppError("   ", { code: "UNAUTHORIZED" });
    expect(err.message).toBe(DEFAULT_ERROR_MESSAGES.UNAUTHORIZED);
  });
});

describe("toAppError", () => {
  it("returns existing AppError instances unchanged", () => {
    const original = new AppError("Invalid username or password.", {
      code: "UNAUTHORIZED",
    });

    expect(toAppError(original, "Ignored fallback")).toBe(original);
  });

  it("classifies network/offline errors as retryable NETWORK_OFFLINE", () => {
    for (const msg of [
      "Network request failed",
      "TypeError: Failed to fetch",
      "Load failed",
      "The Internet connection appears to be offline.",
      "connect ECONNREFUSED 127.0.0.1:3000",
    ]) {
      const result = toAppError(new Error(msg));
      expect(result).toBeInstanceOf(AppError);
      expect(result.code).toBe("NETWORK_OFFLINE");
      expect(result.retryable).toBe(true);
      expect(result.message).toBe(DEFAULT_ERROR_MESSAGES.NETWORK_OFFLINE);
    }
  });

  it("classifies abort and timeout errors as retryable TIMEOUT", () => {
    const abortErr = new Error("The operation was aborted.");
    abortErr.name = "AbortError";

    const timeoutNameErr = new Error("Deadline exceeded");
    timeoutNameErr.name = "TimeoutError";

    const timeoutMsgErr = new Error("Request timed out after 10000ms");

    for (const raw of [abortErr, timeoutNameErr, timeoutMsgErr]) {
      const result = toAppError(raw);
      expect(result.code).toBe("TIMEOUT");
      expect(result.retryable).toBe(true);
      expect(result.message).toBe(DEFAULT_ERROR_MESSAGES.TIMEOUT);
    }
  });

  it("maps HTTP status codes to structured AppError codes without leaking internals", () => {
    expect(toAppError({ status: 400 })).toMatchObject({
      code: "VALIDATION",
      retryable: false,
      status: 400,
    });
    expect(toAppError({ status: 401 })).toMatchObject({
      code: "UNAUTHORIZED",
      retryable: false,
      status: 401,
    });
    expect(toAppError({ status: 403 })).toMatchObject({
      code: "FORBIDDEN",
      retryable: false,
      status: 403,
    });
    expect(toAppError({ status: 404 })).toMatchObject({
      code: "NOT_FOUND",
      retryable: false,
      status: 404,
    });
    expect(toAppError({ status: 408 })).toMatchObject({
      code: "TIMEOUT",
      retryable: true,
      status: 408,
    });
    expect(toAppError({ status: 409 })).toMatchObject({
      code: "CONFLICT",
      retryable: false,
      status: 409,
    });
    expect(toAppError({ status: 422 })).toMatchObject({
      code: "VALIDATION",
      retryable: false,
      status: 422,
    });
    expect(toAppError({ status: 429 })).toMatchObject({
      code: "SERVER_ERROR",
      retryable: true,
      status: 429,
    });
    expect(toAppError({ statusCode: 502 })).toMatchObject({
      code: "SERVER_ERROR",
      retryable: true,
      status: 502,
      message: DEFAULT_ERROR_MESSAGES.SERVER_ERROR,
    });
  });

  it("hides raw SQLite / storage error details behind STORAGE_ERROR", () => {
    const raw = new Error("SQLITE_CONSTRAINT: UNIQUE constraint failed: users.username");
    const result = toAppError(raw);

    expect(result.code).toBe("STORAGE_ERROR");
    expect(result.retryable).toBe(true);
    expect(result.message).toBe(DEFAULT_ERROR_MESSAGES.STORAGE_ERROR);
    expect(result.message).not.toContain("SQLITE");
    expect(result.cause).toBe(raw);
  });

  it("maps unknown errors and non-Error values to safe fallback messages", () => {
    const fromError = toAppError(new TypeError("Cannot read properties of undefined"), "Couldn't log you in.");
    expect(fromError.code).toBe("UNKNOWN");
    expect(fromError.retryable).toBe(true);
    expect(fromError.message).toBe("Couldn't log you in.");

    const fromString = toAppError("raw string failure");
    expect(fromString.code).toBe("UNKNOWN");
    expect(fromString.message).toBe(DEFAULT_ERROR_MESSAGES.UNKNOWN);

    const fromNull = toAppError(null, "   ");
    expect(fromNull.code).toBe("UNKNOWN");
    expect(fromNull.message).toBe(DEFAULT_ERROR_MESSAGES.UNKNOWN);
  });
});

describe("isConnectivityError", () => {
  it("identifies offline, timeout, and server errors as connectivity errors", () => {
    expect(isConnectivityError(new AppError("x", { code: "NETWORK_OFFLINE" }))).toBe(true);
    expect(isConnectivityError(new AppError("x", { code: "TIMEOUT" }))).toBe(true);
    expect(isConnectivityError(new AppError("x", { code: "SERVER_ERROR" }))).toBe(true);

    expect(isConnectivityError(new AppError("x", { code: "VALIDATION" }))).toBe(false);
    expect(isConnectivityError(new AppError("x", { code: "UNAUTHORIZED" }))).toBe(false);
    expect(isConnectivityError(new AppError("x", { code: "STORAGE_ERROR" }))).toBe(false);
  });
});
