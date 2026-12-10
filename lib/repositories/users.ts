import { apiClient } from "@/lib/api/client";
import { setSession } from "@/lib/auth/session";
import type { AuthUser } from "@/types";

export async function createUser(params: {
  name: string;
  username: string;
  password: string;
}): Promise<AuthUser> {
  const { token, user } = await apiClient.post<{ token: string; user: AuthUser }>(
    "/auth/signup",
    params
  );
  await setSession(token);
  return user;
}

export async function verifyLogin(username: string, password: string): Promise<AuthUser> {
  const { token, user } = await apiClient.post<{ token: string; user: AuthUser }>("/auth/login", {
    username,
    password,
  });
  await setSession(token);
  return user;
}

// Called on cold start when a token is already stored — there's no local
// userId to look up anymore (the session holds a JWT, not an id), so this
// hits the server instead of a local table. A 401 (expired/invalid token,
// already cleared by lib/api/client.ts) or a 404 (the account behind that
// token was deleted server-side) both just mean "not logged in" — any
// other failure (network down, server error) is a real bootstrap error and
// should propagate so AppStateContext can surface it (see bootstrapError).
export async function getCurrentUser(): Promise<AuthUser | null> {
  try {
    return await apiClient.get<AuthUser>("/auth/me");
  } catch (err) {
    const status = err instanceof Error ? (err as { status?: number }).status : undefined;
    if (status === 401 || status === 404) {
      return null;
    }
    throw err;
  }
}

export async function setCalendarPrivacy(_userId: string, isPrivate: boolean): Promise<void> {
  await apiClient.patch("/me/calendar-privacy", { isPrivate });
}
