import { apiClient } from "@/lib/api/client";
import type { EventRecurrence, EventSource, ScheduleEvent } from "@/types";

export async function listEventsForApartment(apartmentId: string): Promise<ScheduleEvent[]> {
  return apiClient.get<ScheduleEvent[]>(`/apartments/${apartmentId}/calendar-events`);
}

export async function createEvent(params: {
  apartmentId: string;
  userId: string;
  title: string;
  description: string;
  startDate: string;
  startTime: string;
  endTime: string;
  recurrence: EventRecurrence;
  source?: EventSource;
}): Promise<ScheduleEvent> {
  return apiClient.post<ScheduleEvent>("/calendar-events", params);
}

export async function deleteEvent(eventId: string, _userId: string): Promise<void> {
  await apiClient.delete(`/calendar-events/${eventId}`);
}
