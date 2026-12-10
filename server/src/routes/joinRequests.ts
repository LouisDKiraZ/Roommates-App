import { Router } from "express";
import { z } from "zod";

import { db } from "../db";
import { AppError, asyncHandler } from "../errors";
import { requireAuth } from "../middleware/auth";
import { getApartmentRowById } from "./apartments";
import { isUserInAnyApartment, nowIso, uuid } from "../shared";

interface JoinRequestRow {
  id: string;
  apartment_id: string;
  user_id: string;
  status: string;
}

const createSchema = z.object({ code: z.string() });
const respondSchema = z.object({ accept: z.boolean() });

export const joinRequestsRouter = Router();

// Entering a code creates a request rather than joining immediately — the
// apartment's owner has to accept it via POST /:id/respond below.
joinRequestsRouter.post(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { code } = createSchema.parse(req.body);
    const userId = req.userId!;
    if (isUserInAnyApartment(userId)) {
      throw new AppError("You're already in an apartment.");
    }

    const normalized = code.trim().toUpperCase();
    const apartment = db
      .prepare("SELECT * FROM apartments WHERE invite_code = ?")
      .get(normalized) as { id: string; name: string } | undefined;
    if (!apartment) throw new AppError("That invite code doesn't match any apartment.");

    const existing = db
      .prepare("SELECT id FROM join_requests WHERE user_id = ? AND status = 'pending'")
      .get(userId);
    if (existing) throw new AppError("You already have a pending request.");

    const id = uuid();
    const createdAt = nowIso();
    db.prepare(
      `INSERT INTO join_requests (id, apartment_id, user_id, status, created_at)
       VALUES (?, ?, ?, 'pending', ?)`
    ).run(id, apartment.id, userId, createdAt);

    res.status(201).json({
      id,
      apartmentId: apartment.id,
      apartmentName: apartment.name,
      createdAt,
    });
  })
);

joinRequestsRouter.get(
  "/mine",
  requireAuth,
  asyncHandler(async (req, res) => {
    const row = db
      .prepare(
        `SELECT jr.id, jr.apartment_id, a.name AS apartment_name, jr.created_at
         FROM join_requests jr
         JOIN apartments a ON a.id = jr.apartment_id
         WHERE jr.user_id = ? AND jr.status = 'pending'`
      )
      .get(req.userId!) as
      | { id: string; apartment_id: string; apartment_name: string; created_at: string }
      | undefined;
    if (!row) {
      res.json(null);
      return;
    }
    res.json({
      id: row.id,
      apartmentId: row.apartment_id,
      apartmentName: row.apartment_name,
      createdAt: row.created_at,
    });
  })
);

joinRequestsRouter.delete(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const row = db.prepare("SELECT * FROM join_requests WHERE id = ?").get(req.params.id) as
      | JoinRequestRow
      | undefined;
    if (!row || row.user_id !== req.userId) {
      throw new AppError("That request is no longer available.");
    }
    db.prepare("DELETE FROM join_requests WHERE id = ?").run(req.params.id);
    res.status(204).end();
  })
);

joinRequestsRouter.post(
  "/:id/respond",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { accept } = respondSchema.parse(req.body);
    const ownerId = req.userId!;

    const request = db.prepare("SELECT * FROM join_requests WHERE id = ?").get(req.params.id) as
      | JoinRequestRow
      | undefined;
    if (!request || request.status !== "pending") {
      throw new AppError("That request is no longer available.");
    }

    const apartment = getApartmentRowById(request.apartment_id);
    if (!apartment || apartment.owner_id !== ownerId) {
      throw new AppError("Only the apartment owner can respond to requests.", 403);
    }

    const now = nowIso();

    if (!accept) {
      db.prepare("UPDATE join_requests SET status = 'declined', responded_at = ? WHERE id = ?").run(
        now,
        req.params.id
      );
      res.status(204).end();
      return;
    }

    if (isUserInAnyApartment(request.user_id)) {
      db.prepare("UPDATE join_requests SET status = 'declined', responded_at = ? WHERE id = ?").run(
        now,
        req.params.id
      );
      throw new AppError("That person already joined another apartment.");
    }

    db.prepare(
      "INSERT INTO apartment_members (apartment_id, user_id, joined_at) VALUES (?, ?, ?)"
    ).run(request.apartment_id, request.user_id, now);
    db.prepare("UPDATE join_requests SET status = 'accepted', responded_at = ? WHERE id = ?").run(
      now,
      req.params.id
    );
    res.status(204).end();
  })
);
