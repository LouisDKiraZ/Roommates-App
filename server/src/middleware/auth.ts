import type { NextFunction, Request, Response } from "express";

import { verifyToken } from "../auth/jwt";
import { UnauthorizedError } from "../errors";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.header("authorization") ?? req.header("Authorization");
  const token = header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : null;
  const userId = token ? verifyToken(token) : null;
  if (!userId) {
    next(new UnauthorizedError());
    return;
  }
  req.userId = userId;
  next();
}
