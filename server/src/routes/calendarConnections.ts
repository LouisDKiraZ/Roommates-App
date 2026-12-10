import { Router } from "express";
import { z } from "zod";

import { db } from "../db";
import { AppError, asyncHandler } from "../errors";
import { requireAuth } from "../middleware/auth";
import { createEventRow, deleteEventsBySource } from "./calendarEvents";
import { nowIso, requireMembership, uuid } from "../shared";

// There's no real OAuth here — connecting Google/Apple/Outlook/Samsung for
// real is Axis 2.3 in TODO.md. "Connecting" simulates the result: it
// stores a connection record and seeds a few believable recurring events
// tagged with that provider, same spirit as the rest of this app being
// real-but-not-wired-to-a-third-party. Screens should make clear to the
// user that this is a simulated demo connection.

interface ConnectionRow {
  id: string;
  provider: string;
  account_label: string;
  connected_at: string;
}

function toConnection(row: ConnectionRow) {
  return {
    id: row.id,
    provider: row.provider,
    accountLabel: row.account_label,
    connectedAt: row.connected_at,
  };
}

const SIMULATED_EVENTS: Record<
  string,
  { title: string; startTime: string; endTime: string; recurrence: string }[]
> = {
  google: [
    { title: "Work", startTime: "09:00", endTime: "17:30", recurrence: "daily" },
    { title: "Gym", startTime: "18:30", endTime: "20:00", recurrence: "weekly" },
  ],
  apple: [{ title: "Class", startTime: "08:30", endTime: "12:30", recurrence: "weekly" }],
  outlook: [{ title: "Team meeting", startTime: "10:00", endTime: "11:00", recurrence: "weekly" }],
  samsung: [{ title: "Commute", startTime: "07:30", endTime: "08:30", recurrence: "daily" }],
};

const connectSchema = z.object({
  apartmentId: z.string(),
  provider: z.enum(["google", "apple", "outlook", "samsung"]),
  accountLabel: z.string(),
});

export const calendarConnectionsRouter = Router();

calendarConnectionsRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const rows = db
      .prepare("SELECT * FROM calendar_connections WHERE user_id = ?")
      .all(req.userId!) as unknown as ConnectionRow[];
    res.json(rows.map(toConnection));
  })
);

calendarConnectionsRouter.post(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = connectSchema.parse(req.body);
    requireMembership(req.userId!, input.apartmentId);

    const accountLabel = input.accountLabel.trim();
    if (!accountLabel) throw new AppError("Enter the account to simulate connecting.");

    const existing = db
      .prepare("SELECT id FROM calendar_connections WHERE user_id = ? AND provider = ?")
      .get(req.userId!, input.provider);
    if (existing) throw new AppError("That calendar is already connected.");

    const id = uuid();
    const connectedAt = nowIso();
    db.prepare(
      "INSERT INTO calendar_connections (id, user_id, provider, account_label, connected_at) VALUES (?, ?, ?, ?, ?)"
    ).run(id, req.userId!, input.provider, accountLabel, connectedAt);

    const today = new Date();
    const startDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(
      today.getDate()
    ).padStart(2, "0")}`;

    for (const seed of SIMULATED_EVENTS[input.provider]) {
      createEventRow({
        apartmentId: input.apartmentId,
        userId: req.userId!,
        title: seed.title,
        description: `Synced from ${accountLabel} (simulated — no real account was contacted).`,
        startDate,
        startTime: seed.startTime,
        endTime: seed.endTime,
        recurrence: seed.recurrence,
        source: input.provider,
      });
    }

    res.status(201).json({ id, provider: input.provider, accountLabel, connectedAt });
  })
);

calendarConnectionsRouter.delete(
  "/:provider",
  requireAuth,
  asyncHandler(async (req, res) => {
    db.prepare("DELETE FROM calendar_connections WHERE user_id = ? AND provider = ?").run(
      req.userId!,
      req.params.provider
    );
    deleteEventsBySource(req.userId!, req.params.provider);
    res.status(204).end();
  })
);
