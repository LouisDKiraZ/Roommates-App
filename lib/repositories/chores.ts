import { apiClient } from "@/lib/api/client";
import type { CleaningTask, TaskFrequency } from "@/types";

export async function listChoresForApartment(apartmentId: string): Promise<CleaningTask[]> {
  return apiClient.get<CleaningTask[]>(`/apartments/${apartmentId}/chores`);
}

export async function createChore(params: {
  apartmentId: string;
  title: string;
  assigneeId: string;
  frequency: TaskFrequency;
  frequencyDays?: number;
  isRecurring?: boolean;
  rotationPool?: string[];
  icon: string;
  dueLabel: string;
}): Promise<CleaningTask> {
  return apiClient.post<CleaningTask>("/chores", params);
}

export async function setChoreDone(choreId: string, done: boolean): Promise<void> {
  await apiClient.patch(`/chores/${choreId}/done`, { done });
}

export async function reassignChores(
  assignments: { id: string; assigneeId: string }[]
): Promise<void> {
  await apiClient.post("/chores/reassign", { assignments });
}

export async function deleteChore(choreId: string): Promise<void> {
  await apiClient.delete(`/chores/${choreId}`);
}
