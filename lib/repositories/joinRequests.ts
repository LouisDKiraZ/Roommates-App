import { apiClient } from "@/lib/api/client";
import type { IncomingJoinRequest, MyJoinRequest } from "@/types";

// Entering a code creates a request rather than joining immediately — the
// apartment's owner has to accept it (see respondToJoinRequest below).
export async function createJoinRequest(code: string, _userId: string): Promise<MyJoinRequest> {
  return apiClient.post<MyJoinRequest>("/join-requests", { code });
}

export async function getMyPendingJoinRequest(_userId: string): Promise<MyJoinRequest | null> {
  return apiClient.get<MyJoinRequest | null>("/join-requests/mine");
}

export async function cancelJoinRequest(requestId: string, _userId: string): Promise<void> {
  await apiClient.delete(`/join-requests/${requestId}`);
}

export async function listJoinRequestsForApartment(
  apartmentId: string
): Promise<IncomingJoinRequest[]> {
  return apiClient.get<IncomingJoinRequest[]>(`/apartments/${apartmentId}/join-requests`);
}

export async function respondToJoinRequest(
  requestId: string,
  _ownerId: string,
  accept: boolean
): Promise<void> {
  await apiClient.post(`/join-requests/${requestId}/respond`, { accept });
}
