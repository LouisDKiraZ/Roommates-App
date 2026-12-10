import { Router } from "express";
import { z } from "zod";

import { hashPassword, verifyPassword } from "../auth/password";
import { signToken } from "../auth/jwt";
import { db } from "../db";
import { AppError, asyncHandler } from "../errors";
import { requireAuth } from "../middleware/auth";
import { colorForId, initialsFromName, isValidUsername, normalizeUsername, nowIso, uuid } from "../shared";

interface UserRow {
  id: string;
  name: string;
  username: string;
  password_hash: string;
  avatar_color: string;
  initials: string;
  calendar_private: number;
}

function toAuthUser(row: UserRow) {
  return {
    id: row.id,
    name: row.name,
    username: row.username,
    initials: row.initials,
    avatarColor: row.avatar_color,
    calendarPrivate: !!row.calendar_private,
  };
}

const signupSchema = z.object({
  name: z.string().min(1, "Enter your name."),
  username: z.string(),
  password: z.string().min(1, "Enter a password."),
});

const loginSchema = z.object({
  username: z.string(),
  password: z.string(),
});

export const authRouter = Router();

authRouter.post(
  "/signup",
  asyncHandler(async (req, res) => {
    const input = signupSchema.parse(req.body);
    const name = input.name.trim();
    const username = normalizeUsername(input.username);

    if (!name) throw new AppError("Enter your name.");
    if (!isValidUsername(username)) {
      throw new AppError("Username must be 3-20 characters, letters/numbers/underscore only.");
    }

    const existing = db.prepare("SELECT id FROM users WHERE username = ?").get(username);
    if (existing) throw new AppError("That username is already taken.");

    const id = uuid();
    const passwordHash = await hashPassword(input.password);
    const initials = initialsFromName(name);
    const avatarColor = colorForId(id);
    const now = nowIso();

    db.prepare(
      `INSERT INTO users (id, name, username, password_hash, avatar_color, initials, calendar_private, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`
    ).run(id, name, username, passwordHash, avatarColor, initials, now, now);

    const token = signToken(id);
    res.status(201).json({
      token,
      user: { id, name, username, initials, avatarColor, calendarPrivate: false },
    });
  })
);

authRouter.post(
  "/login",
  asyncHandler(async (req, res) => {
    const input = loginSchema.parse(req.body);
    const username = normalizeUsername(input.username);

    const row = db.prepare("SELECT * FROM users WHERE username = ?").get(username) as
      | UserRow
      | undefined;
    if (!row) throw new AppError("Invalid username or password.");

    const valid = await verifyPassword(input.password, row.password_hash);
    if (!valid) throw new AppError("Invalid username or password.");

    const token = signToken(row.id);
    res.json({ token, user: toAuthUser(row) });
  })
);

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(req.userId!) as
      | UserRow
      | undefined;
    if (!row) throw new AppError("Account no longer exists.", 404);
    res.json(toAuthUser(row));
  })
);
