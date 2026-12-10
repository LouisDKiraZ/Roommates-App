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
// hits the server instead of a local table.
export async function getCurrentUser(): Promise<AuthUser | null> {
  try {
    return await apiClient.get<AuthUser>("/auth/me");
  } catch {
    return null;
  }
}

export async function setCalendarPrivacy(_userId: string, isPrivate: boolean): Promise<void> {
  await apiClient.patch("/me/calendar-privacy", { isPrivate });
}
