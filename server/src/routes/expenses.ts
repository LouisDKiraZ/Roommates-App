import { Router } from "express";
import { z } from "zod";

import { db, withTransaction } from "../db";
import { AppError, asyncHandler } from "../errors";
import { requireAuth } from "../middleware/auth";
import { nowIso, requireMembership, uuid } from "../shared";

interface ExpenseRow {
  id: string;
  apartment_id: string;
  title: string;
  category: string;
  amount: number;
  paid_by_id: string;
  date: string;
}

interface SplitRow {
  expense_id: string;
  roommate_id: string;
  amount: number;
  settled: number;
}

const createSchema = z.object({
  apartmentId: z.string(),
  title: z.string(),
  category: z.enum(["groceries", "utilities", "household", "rent", "other"]),
  amount: z.number(),
  paidById: z.string(),
  splits: z.array(
    z.object({
      roommateId: z.string(),
      amount: z.number(),
      settled: z.boolean(),
    })
  ),
});

export const expensesRouter = Router();

expensesRouter.get(
  "/apartments/:apartmentId/expenses",
  requireAuth,
  asyncHandler(async (req, res) => {
    requireMembership(req.userId!, req.params.apartmentId);

    const rows = db
      .prepare("SELECT * FROM expenses WHERE apartment_id = ? ORDER BY created_at DESC")
      .all(req.params.apartmentId) as unknown as ExpenseRow[];
    if (rows.length === 0) {
      res.json([]);
      return;
    }

    const splitRows = db
      .prepare(
        `SELECT es.* FROM expense_splits es
         JOIN expenses e ON e.id = es.expense_id
         WHERE e.apartment_id = ?`
      )
      .all(req.params.apartmentId) as unknown as SplitRow[];

    const splitsByExpense = new Map<string, { roommateId: string; amount: number; settled: boolean }[]>();
    for (const s of splitRows) {
      const list = splitsByExpense.get(s.expense_id) ?? [];
      list.push({ roommateId: s.roommate_id, amount: s.amount, settled: !!s.settled });
      splitsByExpense.set(s.expense_id, list);
    }

    res.json(
      rows.map((row) => ({
        id: row.id,
        title: row.title,
        category: row.category,
        amount: row.amount,
        paidById: row.paid_by_id,
        date: row.date,
        splits: splitsByExpense.get(row.id) ?? [],
      }))
    );
  })
);

expensesRouter.post(
  "/expenses",
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body);
    requireMembership(req.userId!, input.apartmentId);

    const title = input.title.trim();
    if (!title) throw new AppError("Give the expense a description.");
    if (!(input.amount > 0)) throw new AppError("Enter a valid amount greater than $0.");
    if (input.splits.length === 0) throw new AppError("Select at least one roommate to split with.");

    const id = uuid();
    const createdAt = nowIso();
    const date = createdAt.split("T")[0];
    const amount = Math.round(input.amount * 100) / 100;

    withTransaction(() => {
      db.prepare(
        `INSERT INTO expenses (id, apartment_id, title, category, amount, paid_by_id, date, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(id, input.apartmentId, title, input.category, amount, input.paidById, date, createdAt);

      const insertSplit = db.prepare(
        `INSERT INTO expense_splits (expense_id, roommate_id, amount, settled) VALUES (?, ?, ?, ?)`
      );
      for (const split of input.splits) {
        insertSplit.run(id, split.roommateId, split.amount, split.settled ? 1 : 0);
      }
    });

    res.status(201).json({
      id,
      title,
      category: input.category,
      amount,
      paidById: input.paidById,
      date,
      splits: input.splits,
    });
  })
);

expensesRouter.delete(
  "/expenses/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const expense = db
      .prepare("SELECT apartment_id FROM expenses WHERE id = ?")
      .get(req.params.id) as { apartment_id: string } | undefined;
    if (!expense) throw new AppError("That expense no longer exists.", 404);
    requireMembership(req.userId!, expense.apartment_id);

    withTransaction(() => {
      db.prepare("DELETE FROM expense_splits WHERE expense_id = ?").run(req.params.id);
      db.prepare("DELETE FROM expenses WHERE id = ?").run(req.params.id);
    });

    res.status(204).end();
  })
);
