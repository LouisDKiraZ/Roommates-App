import cors from "cors";
import express from "express";

import { authRouter } from "./routes/auth";
import { usersRouter } from "./routes/users";
import { apartmentsRouter } from "./routes/apartments";
import { joinRequestsRouter } from "./routes/joinRequests";
import { choresRouter } from "./routes/chores";
import { expensesRouter } from "./routes/expenses";
import { calendarEventsRouter } from "./routes/calendarEvents";
import { calendarConnectionsRouter } from "./routes/calendarConnections";
import { errorHandler } from "./errors";

export const app = express();

app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => res.json({ ok: true }));

app.use("/auth", authRouter);
app.use(usersRouter);
app.use("/apartments", apartmentsRouter);
app.use("/join-requests", joinRequestsRouter);
app.use(choresRouter);
app.use(expensesRouter);
app.use(calendarEventsRouter);
app.use("/calendar-connections", calendarConnectionsRouter);

app.use((_req, res) => {
  res.status(404).json({ error: "Not found." });
});

app.use(errorHandler);
