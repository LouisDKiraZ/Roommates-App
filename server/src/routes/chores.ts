import { Router } from "express";
import { z } from "zod";

import { db, withTransaction } from "../db";
import { AppError, asyncHandler } from "../errors";
import { requireAuth } from "../middleware/auth";
import { nowIso, requireMembership, uuid } from "../shared";

interface ChoreRow {
  id: string;
  apartment_id: string;
  title: string;
  icon: string;
  assignee_id: string;
  frequency: string;
  frequency_days: number | null;
  due_label: string;
  done: number;
  is_recurring: number;
  rotation_pool: string | null;
}

function toChore(row: ChoreRow) {
  return {
    id: row.id,
    title: row.title,
    icon: row.icon,
    assigneeId: row.assignee_id,
    frequency: row.frequency,
    dueLabel: row.due_label,
    done: !!row.done,
    frequencyDays: row.frequency_days ?? undefined,
    isRecurring: !!row.is_recurring,
    rotationPool: row.rotation_pool ? JSON.parse(row.rotation_pool) : undefined,
  };
}

const createSchema = z.object({
  apartmentId: z.string(),
  title: z.string(),
  assigneeId: z.string(),
  frequency: z.enum(["daily", "weekly", "biweekly", "monthly"]),
  frequencyDays: z.number().optional(),
  isRecurring: z.boolean().optional(),
  rotationPool: z.array(z.string()).optional(),
  icon: z.string(),
  dueLabel: z.string(),
});

const doneSchema = z.object({ done: z.boolean() });

const reassignSchema = z.object({
  assignments: z.array(z.object({ id: z.string(), assigneeId: z.string() })),
});

export const choresRouter = Router();

choresRouter.get(
  "/apartments/:apartmentId/chores",
  requireAuth,
  asyncHandler(async (req, res) => {
    requireMembership(req.userId!, req.params.apartmentId);
    const rows = db
      .prepare("SELECT * FROM chores WHERE apartment_id = ? ORDER BY created_at DESC")
      .all(req.params.apartmentId) as unknown as ChoreRow[];
    res.json(rows.map(toChore));
  })
);

choresRouter.post(
  "/chores",
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body);
    requireMembership(req.userId!, input.apartmentId);

    const title = input.title.trim();
    if (!title) throw new AppError("Give the chore a title.");
    if (!input.assigneeId) throw new AppError("Assign the chore to a roommate.");

    const id = uuid();
    const createdAt = nowIso();
    const isRecurring = input.isRecurring ?? true;
    const rotationPool =
      input.rotationPool && input.rotationPool.length > 0 ? input.rotationPool : null;

    db.prepare(
      `INSERT INTO chores
        (id, apartment_id, title, icon, assignee_id, frequency, frequency_days, due_label, done, is_recurring, rotation_pool, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
    ).run(
      id,
      input.apartmentId,
      title,
      input.icon,
      input.assigneeId,
      input.frequency,
      input.frequencyDays ?? null,
      input.dueLabel,
      isRecurring ? 1 : 0,
      rotationPool ? JSON.stringify(rotationPool) : null,
      createdAt,
      createdAt
    );

    res.status(201).json({
      id,
      title,
      icon: input.icon,
      assigneeId: input.assigneeId,
      frequency: input.frequency,
      dueLabel: input.dueLabel,
      done: false,
      frequencyDays: input.frequencyDays,
      isRecurring,
      rotationPool: rotationPool ?? undefined,
    });
  })
);

choresRouter.patch(
  "/chores/:id/done",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { done } = doneSchema.parse(req.body);
    const chore = db.prepare("SELECT apartment_id FROM chores WHERE id = ?").get(req.params.id) as
      | { apartment_id: string }
      | undefined;
    if (!chore) throw new AppError("That chore no longer exists.", 404);
    requireMembership(req.userId!, chore.apartment_id);

    db.prepare("UPDATE chores SET done = ?, updated_at = ? WHERE id = ?").run(
      done ? 1 : 0,
      nowIso(),
      req.params.id
    );
    res.status(204).end();
  })
);

choresRouter.post(
  "/chores/reassign",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { assignments } = reassignSchema.parse(req.body);
    const now = nowIso();
    const update = db.prepare("UPDATE chores SET assignee_id = ?, updated_at = ? WHERE id = ?");

    withTransaction(() => {
      for (const { id, assigneeId } of assignments) {
        const chore = db.prepare("SELECT apartment_id FROM chores WHERE id = ?").get(id) as
          | { apartment_id: string }
          | undefined;
        if (!chore) continue;
        requireMembership(req.userId!, chore.apartment_id);
        update.run(assigneeId, now, id);
      }
    });

    res.status(204).end();
  })
);

choresRouter.delete(
  "/chores/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const chore = db.prepare("SELECT apartment_id FROM chores WHERE id = ?").get(req.params.id) as
      | { apartment_id: string }
      | undefined;
    if (!chore) throw new AppError("That chore no longer exists.", 404);
    requireMembership(req.userId!, chore.apartment_id);

    db.prepare("DELETE FROM chores WHERE id = ?").run(req.params.id);
    res.status(204).end();
  })
);
