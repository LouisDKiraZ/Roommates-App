import { Router } from "express";
import { z } from "zod";

import { db } from "../db";
import { AppError, asyncHandler, NotFoundError } from "../errors";
import { requireAuth } from "../middleware/auth";
import {
  apartmentIdForUser,
  generateInviteCode,
  isUserInAnyApartment,
  nowIso,
  uuid,
} from "../shared";

interface ApartmentRow {
  id: string;
  name: string;
  address: string;
  invite_code: string;
  owner_id: string;
}

interface MemberRow {
  id: string;
  name: string;
  initials: string;
  avatar_color: string;
  calendar_private: number;
}

export function loadApartment(apartmentRow: ApartmentRow, currentUserId: string) {
  const members = db
    .prepare(
      `SELECT u.id, u.name, u.initials, u.avatar_color, u.calendar_private
       FROM apartment_members am
       JOIN users u ON u.id = am.user_id
       WHERE am.apartment_id = ?
       ORDER BY am.joined_at ASC`
    )
    .all(apartmentRow.id) as unknown as MemberRow[];

  return {
    id: apartmentRow.id,
    name: apartmentRow.name,
    address: apartmentRow.address,
    inviteCode: apartmentRow.invite_code,
    ownerId: apartmentRow.owner_id,
    roommates: members.map((m) => ({
      id: m.id,
      name: m.name,
      initials: m.initials,
      avatarColor: m.avatar_color,
      isYou: m.id === currentUserId,
      calendarPrivate: !!m.calendar_private,
    })),
  };
}

export function getApartmentRowById(id: string): ApartmentRow | undefined {
  return db.prepare("SELECT * FROM apartments WHERE id = ?").get(id) as ApartmentRow | undefined;
}

const createSchema = z.object({
  name: z.string(),
  address: z.string(),
});

export const apartmentsRouter = Router();

apartmentsRouter.post(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body);
    const name = input.name.trim();
    const address = input.address.trim();
    if (!name) throw new AppError("Enter an apartment name.");
    if (!address) throw new AppError("Enter an address.");
    if (isUserInAnyApartment(req.userId!)) {
      throw new AppError("You're already in an apartment.");
    }

    const id = uuid();
    const inviteCode = generateInviteCode();
    const now = nowIso();

    db.prepare(
      `INSERT INTO apartments (id, name, address, invite_code, owner_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, name, address, inviteCode, req.userId!, now, now);
    db.prepare(
      "INSERT INTO apartment_members (apartment_id, user_id, joined_at) VALUES (?, ?, ?)"
    ).run(id, req.userId!, now);

    const row = getApartmentRowById(id)!;
    res.status(201).json(loadApartment(row, req.userId!));
  })
);

apartmentsRouter.get(
  "/mine",
  requireAuth,
  asyncHandler(async (req, res) => {
    const apartmentId = apartmentIdForUser(req.userId!);
    if (!apartmentId) {
      res.json(null);
      return;
    }
    const row = getApartmentRowById(apartmentId);
    if (!row) {
      res.json(null);
      return;
    }
    res.json(loadApartment(row, req.userId!));
  })
);

// Lookup only — does not join. Used by the "enter a code" screen before a
// join request is created (see routes/joinRequests.ts).
apartmentsRouter.get(
  "/by-code/:code",
  requireAuth,
  asyncHandler(async (req, res) => {
    const normalized = req.params.code.trim().toUpperCase();
    const row = db
      .prepare("SELECT * FROM apartments WHERE invite_code = ?")
      .get(normalized) as ApartmentRow | undefined;
    if (!row) throw new NotFoundError("That invite code doesn't match any apartment.");
    res.json({ id: row.id, name: row.name, ownerId: row.owner_id });
  })
);

apartmentsRouter.get(
  "/:id/join-requests",
  requireAuth,
  asyncHandler(async (req, res) => {
    const apt = getApartmentRowById(req.params.id);
    if (!apt) {
      throw new NotFoundError("Apartment not found.");
    }
    if (apt.owner_id !== req.userId) {
      throw new AppError("Only the apartment owner can view join requests.", 403);
    }
    const rows = db
      .prepare(
        `SELECT jr.id, u.id AS requester_id, u.name AS requester_name,
                u.username AS requester_username, u.initials AS requester_initials,
                u.avatar_color AS requester_avatar_color, jr.created_at
         FROM join_requests jr
         JOIN users u ON u.id = jr.user_id
         WHERE jr.apartment_id = ? AND jr.status = 'pending'
         ORDER BY jr.created_at DESC`
      )
      .all(req.params.id) as unknown as {
      id: string;
      requester_id: string;
      requester_name: string;
      requester_username: string;
      requester_initials: string;
      requester_avatar_color: string;
      created_at: string;
    }[];
    res.json(
      rows.map((r) => ({
        id: r.id,
        requesterId: r.requester_id,
        requesterName: r.requester_name,
        requesterUsername: r.requester_username,
        requesterInitials: r.requester_initials,
        requesterAvatarColor: r.requester_avatar_color,
        createdAt: r.created_at,
      }))
    );
  })
);
