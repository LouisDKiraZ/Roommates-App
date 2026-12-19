import { Router } from "express";
import { z } from "zod";

import { db } from "../db";
import { asyncHandler } from "../errors";
import { requireAuth } from "../middleware/auth";

const schema = z.object({ isPrivate: z.boolean() });

export const usersRouter = Router();

usersRouter.patch(
  "/me/calendar-privacy",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { isPrivate } = schema.parse(req.body);
    db.prepare("UPDATE users SET calendar_private = ? WHERE id = ?").run(
      isPrivate ? 1 : 0,
      req.userId!
    );
    res.status(204).end();
  })
);
