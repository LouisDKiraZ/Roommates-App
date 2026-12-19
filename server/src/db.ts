import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { env } from "./env";

fs.mkdirSync(env.DATA_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(env.DATA_DIR, "roomly.db"));
db.exec("PRAGMA journal_mode = WAL");
db.exec("PRAGMA foreign_keys = ON");

// node:sqlite (DatabaseSync) has no built-in transaction helper like
// better-sqlite3's db.transaction() — wrap BEGIN/COMMIT/ROLLBACK by hand.
export function withTransaction<T>(fn: () => T): T {
  db.exec("BEGIN");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    avatar_color TEXT NOT NULL,
    initials TEXT NOT NULL,
    calendar_private INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS apartments (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    address TEXT NOT NULL,
    invite_code TEXT NOT NULL UNIQUE,
    owner_id TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS apartment_members (
    apartment_id TEXT NOT NULL REFERENCES apartments(id),
    user_id TEXT NOT NULL REFERENCES users(id),
    joined_at TEXT NOT NULL,
    PRIMARY KEY (apartment_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS join_requests (
    id TEXT PRIMARY KEY NOT NULL,
    apartment_id TEXT NOT NULL REFERENCES apartments(id),
    user_id TEXT NOT NULL REFERENCES users(id),
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    responded_at TEXT
  );

  CREATE TABLE IF NOT EXISTS calendar_events (
    id TEXT PRIMARY KEY NOT NULL,
    apartment_id TEXT NOT NULL REFERENCES apartments(id),
    user_id TEXT NOT NULL REFERENCES users(id),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    start_date TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    recurrence TEXT NOT NULL DEFAULT 'none',
    source TEXT NOT NULL DEFAULT 'local',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS calendar_connections (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id),
    provider TEXT NOT NULL,
    account_label TEXT NOT NULL,
    connected_at TEXT NOT NULL,
    UNIQUE(user_id, provider)
  );

  CREATE TABLE IF NOT EXISTS chores (
    id TEXT PRIMARY KEY NOT NULL,
    apartment_id TEXT NOT NULL REFERENCES apartments(id),
    title TEXT NOT NULL,
    icon TEXT NOT NULL,
    assignee_id TEXT NOT NULL REFERENCES users(id),
    frequency TEXT NOT NULL,
    frequency_days INTEGER,
    due_label TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0,
    is_recurring INTEGER NOT NULL DEFAULT 1,
    rotation_pool TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS expenses (
    id TEXT PRIMARY KEY NOT NULL,
    apartment_id TEXT NOT NULL REFERENCES apartments(id),
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    amount REAL NOT NULL,
    paid_by_id TEXT NOT NULL REFERENCES users(id),
    date TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS expense_splits (
    expense_id TEXT NOT NULL REFERENCES expenses(id),
    roommate_id TEXT NOT NULL REFERENCES users(id),
    amount REAL NOT NULL,
    settled INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (expense_id, roommate_id)
  );
`);
