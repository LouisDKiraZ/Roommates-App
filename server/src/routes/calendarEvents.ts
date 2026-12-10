import { Router } from "express";
import { z } from "zod";

import { db } from "../db";
import { AppError } from "../errors";
import { asyncHandler } from "../errors";
import { requireAuth } from "../middleware/auth";
import { nowIso, requireMembership, uuid } from "../shared";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

interface EventRow {
  id: string;
  apartment_id: string;
  user_id: string;
  title: string;
  description: string;
  start_date: string;
  start_time: string;
  end_time: string;
  recurrence: string;
  source: string;
}

function toEvent(row: EventRow) {
  return {
    id: row.id,
    apartmentId: row.apartment_id,
    userId: row.user_id,
    title: row.title,
    description: row.description,
    startDate: row.start_date,
    startTime: row.start_time,
    endTime: row.end_time,
    recurrence: row.recurrence,
    source: row.source,
  };
}

const createSchema = z.object({
  apartmentId: z.string(),
  title: z.string(),
  description: z.string(),
  startDate: z.string(),
  startTime: z.string(),
  endTime: z.string(),
  recurrence: z.enum(["none", "daily", "weekly", "biweekly", "monthly"]),
  source: z.string().optional(),
});

export const calendarEventsRouter = Router();

calendarEventsRouter.get(
  "/apartments/:apartmentId/calendar-events",
  requireAuth,
  asyncHandler(async (req, res) => {
    requireMembership(req.userId!, req.params.apartmentId);
    const rows = db
      .prepare(
        "SELECT * FROM calendar_events WHERE apartment_id = ? ORDER BY start_date ASC, start_time ASC"
      )
      .all(req.params.apartmentId) as unknown as EventRow[];
    res.json(rows.map(toEvent));
  })
);

calendarEventsRouter.post(
  "/calendar-events",
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body);
    requireMembership(req.userId!, input.apartmentId);

    const title = input.title.trim();
    const description = input.description.trim();
    if (!title) throw new AppError("Give the event a title.");
    if (!DATE_RE.test(input.startDate)) throw new AppError("Pick a valid date.");
    if (!TIME_RE.test(input.startTime) || !TIME_RE.test(input.endTime)) {
      throw new AppError("Times must be in HH:MM format.");
    }
    if (input.endTime <= input.startTime) {
      throw new AppError("End time must be after the start time.");
    }

    const id = uuid();
    const createdAt = nowIso();
    const source = input.source ?? "local";

    db.prepare(
      `INSERT INTO calendar_events
        (id, apartment_id, user_id, title, description, start_date, start_time, end_time, recurrence, source, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      input.apartmentId,
      req.userId!,
      title,
      description,
      input.startDate,
      input.startTime,
      input.endTime,
      input.recurrence,
      source,
      createdAt
    );

    res.status(201).json({
      id,
      apartmentId: input.apartmentId,
      userId: req.userId,
      title,
      description,
      startDate: input.startDate,
      startTime: input.startTime,
      endTime: input.endTime,
      recurrence: input.recurrence,
      source,
    });
  })
);

calendarEventsRouter.delete(
  "/calendar-events/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const row = db
      .prepare("SELECT user_id FROM calendar_events WHERE id = ?")
      .get(req.params.id) as { user_id: string } | undefined;
    if (!row || row.user_id !== req.userId) {
      throw new AppError("That event is no longer available.");
    }
    db.prepare("DELETE FROM calendar_events WHERE id = ?").run(req.params.id);
    res.status(204).end();
  })
);

// Used when disconnecting a synced provider — clears the events it seeded.
export function deleteEventsBySource(userId: string, source: string): void {
  db.prepare("DELETE FROM calendar_events WHERE user_id = ? AND source = ?").run(userId, source);
}

export function createEventRow(params: {
  apartmentId: string;
  userId: string;
  title: string;
  description: string;
  startDate: string;
  startTime: string;
  endTime: string;
  recurrence: string;
  source: string;
}): void {
  const id = uuid();
  const createdAt = nowIso();
  db.prepare(
    `INSERT INTO calendar_events
      (id, apartment_id, user_id, title, description, start_date, start_time, end_time, recurrence, source, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.apartmentId,
    params.userId,
    params.title,
    params.description,
    params.startDate,
    params.startTime,
    params.endTime,
    params.recurrence,
    params.source,
    createdAt
  );
}
