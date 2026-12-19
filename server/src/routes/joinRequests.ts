import { Router } from "express";
import { z } from "zod";

import { db, withTransaction } from "../db";
import { AppError, asyncHandler, ForbiddenError, NotFoundError } from "../errors";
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
      throw new NotFoundError("That request is no longer available.");
    }
    if (row.status !== "pending") {
      throw new AppError("This join request has already been handled.", 409);
    }
    db.prepare("DELETE FROM join_requests WHERE id = ? AND status = 'pending'").run(req.params.id);
    res.status(204).end();
  })
);

joinRequestsRouter.post(
  "/:id/respond",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { accept } = respondSchema.parse(req.body);
    const ownerId = req.userId!;
    const requestId = req.params.id;
    const now = nowIso();

    let alreadyInAnotherApartment = false;

    withTransaction(() => {
      const request = db.prepare("SELECT * FROM join_requests WHERE id = ?").get(requestId) as
        | JoinRequestRow
        | undefined;
      if (!request) {
        throw new NotFoundError("That join request could not be found.");
      }

      const apartment = getApartmentRowById(request.apartment_id);
      if (!apartment || apartment.owner_id !== ownerId) {
        throw new ForbiddenError("Only the apartment owner can respond to requests.");
      }

      if (request.status !== "pending") {
        throw new AppError("This join request has already been handled.", 409);
      }

      if (!accept) {
        const result = db
          .prepare(
            "UPDATE join_requests SET status = 'declined', responded_at = ? WHERE id = ? AND status = 'pending'"
          )
          .run(now, requestId);
        if (result.changes === 0) {
          throw new AppError("This join request has already been handled.", 409);
        }
        return;
      }

      if (isUserInAnyApartment(request.user_id)) {
        db.prepare(
          "UPDATE join_requests SET status = 'declined', responded_at = ? WHERE id = ? AND status = 'pending'"
        ).run(now, requestId);
        alreadyInAnotherApartment = true;
        return;
      }

      const result = db
        .prepare(
          "UPDATE join_requests SET status = 'accepted', responded_at = ? WHERE id = ? AND status = 'pending'"
        )
        .run(now, requestId);
      if (result.changes === 0) {
        throw new AppError("This join request has already been handled.", 409);
      }

      db.prepare(
        "INSERT INTO apartment_members (apartment_id, user_id, joined_at) VALUES (?, ?, ?)"
      ).run(request.apartment_id, request.user_id, now);
    });

    if (alreadyInAnotherApartment) {
      throw new AppError("That person already joined another apartment.", 409);
    }

    res.status(204).end();
  })
);
