import { apiClient } from "@/lib/api/client";
import type { CalendarConnection, CalendarProvider } from "@/types";

// There's no backend-to-provider OAuth here — connecting Google/Apple/
// Outlook/Samsung for real is Axis 2.3 in TODO.md. The server simulates
// the result (stores a connection row, seeds a few recurring events) —
// see server/src/routes/calendarConnections.ts. Screens should make clear
// to the user that this is a simulated demo connection.

export async function listConnectionsForUser(_userId: string): Promise<CalendarConnection[]> {
  return apiClient.get<CalendarConnection[]>("/calendar-connections");
}

export async function connectProvider(params: {
  apartmentId: string;
  userId: string;
  provider: CalendarProvider;
  accountLabel: string;
}): Promise<CalendarConnection> {
  return apiClient.post<CalendarConnection>("/calendar-connections", {
    apartmentId: params.apartmentId,
    provider: params.provider,
    accountLabel: params.accountLabel,
  });
}

export async function disconnectProvider(
  _userId: string,
  provider: CalendarProvider
): Promise<void> {
  await apiClient.delete(`/calendar-connections/${provider}`);
}
