import crypto from "node:crypto";

import { db } from "./db";
import { ForbiddenError } from "./errors";

export function uuid(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}

const USERNAME_PATTERN = /^[a-zA-Z0-9_]+$/;

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export function isValidUsername(username: string): boolean {
  return username.length >= 3 && username.length <= 20 && USERNAME_PATTERN.test(username);
}

export function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const AVATAR_COLORS = [
  "#6C5CE7",
  "#F2A33C",
  "#3DB2A8",
  "#E0566C",
  "#6C7CE0",
  "#3BB273",
  "#D9822B",
  "#B15EE0",
];

export function colorForId(id: string): string {
  const sum = id.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
}

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no O/0/I/1 — easy to read aloud

function randomCode(length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return out;
}

export function generateInviteCode(): string {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = `${randomCode(4)}-${randomCode(4)}`;
    const existing = db.prepare("SELECT id FROM apartments WHERE invite_code = ?").get(code);
    if (!existing) return code;
  }
  throw new Error("Couldn't generate an invite code, try again.");
}

export function isUserInAnyApartment(userId: string): boolean {
  const row = db
    .prepare("SELECT apartment_id FROM apartment_members WHERE user_id = ? LIMIT 1")
    .get(userId);
  return !!row;
}

export function apartmentIdForUser(userId: string): string | null {
  const row = db
    .prepare("SELECT apartment_id FROM apartment_members WHERE user_id = ? LIMIT 1")
    .get(userId) as { apartment_id: string } | undefined;
  return row?.apartment_id ?? null;
}

// Every apartment-scoped route must call this — without it any logged-in
// user could read/mutate another apartment's data just by guessing its id.
export function requireMembership(userId: string, apartmentId: string): void {
  const row = db
    .prepare("SELECT 1 FROM apartment_members WHERE apartment_id = ? AND user_id = ?")
    .get(apartmentId, userId);
  if (!row) throw new ForbiddenError("You're not a member of that apartment.");
}
