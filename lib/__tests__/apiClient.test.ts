import { apiClient } from "@/lib/api/client";
import { clearSession, getSession } from "@/lib/auth/session";
import { AppError, DEFAULT_ERROR_MESSAGES, toAppError } from "@/lib/errors";

jest.mock("@/lib/auth/session", () => ({
  getSession: jest.fn(),
  clearSession: jest.fn(),
}));

const mockedGetSession = getSession as jest.MockedFunction<typeof getSession>;
const mockedClearSession = clearSession as jest.MockedFunction<typeof clearSession>;

describe("apiClient error handling", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    jest.resetAllMocks();
    mockedGetSession.mockResolvedValue("fake-jwt");
    mockedClearSession.mockResolvedValue();
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it("preserves user-safe 4xx server error messages as AppError", async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ error: "This join request has already been handled." }),
    }) as unknown as typeof fetch;

    await expect(apiClient.post("/join-requests/123/respond", { accept: true })).rejects.toMatchObject(
      {
        name: "AppError",
        code: "CONFLICT",
        status: 409,
        retryable: false,
        message: "This join request has already been handled.",
      }
    );

    try {
      await apiClient.post("/join-requests/123/respond", { accept: true });
    } catch (err) {
      expect(toAppError(err).message).toBe("This join request has already been handled.");
    }
  });

  it("hides 5xx internal error details behind SERVER_ERROR", async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ error: "SQLITE_BUSY: database is locked" }),
    }) as unknown as typeof fetch;

    await expect(apiClient.get("/apartments/mine")).rejects.toMatchObject({
      code: "SERVER_ERROR",
      status: 500,
      retryable: true,
      message: DEFAULT_ERROR_MESSAGES.SERVER_ERROR,
    });
  });

  it("clears session on 401 Unauthorized", async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ error: "Unauthorized" }),
    }) as unknown as typeof fetch;

    await expect(apiClient.get("/auth/me")).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      status: 401,
    });
    expect(mockedClearSession).toHaveBeenCalledTimes(1);
  });

  it("maps fetch failures to retryable NETWORK_OFFLINE AppError", async () => {
    globalThis.fetch = jest.fn().mockRejectedValue(new TypeError("Failed to fetch")) as unknown as typeof fetch;

    try {
      await apiClient.get("/apartments/mine");
      fail("Expected apiClient.get to reject");
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe("NETWORK_OFFLINE");
      expect((err as AppError).retryable).toBe(true);
    }
  });
});
