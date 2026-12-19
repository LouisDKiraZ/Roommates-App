// Auth + apartment/chores/expenses/calendar state, backed by the roomly-api
// server (see server/, lib/api/client.ts, lib/repositories) and a persisted
// session token (see lib/auth/session). This is the only place screens
// should reach for that data or mutate it — repositories do the HTTP calls.

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { AppError, toAppError } from "@/lib/errors";
import { clearSession, getSession } from "@/lib/auth/session";
import { createApartment as createApartmentRepo, getApartmentForUser } from "@/lib/repositories/apartments";
import {
  connectProvider as connectProviderRepo,
  disconnectProvider as disconnectProviderRepo,
  listConnectionsForUser,
} from "@/lib/repositories/calendarConnections";
import {
  createEvent as createEventRepo,
  deleteEvent as deleteEventRepo,
  listEventsForApartment,
} from "@/lib/repositories/calendarEvents";
import {
  createChore as createChoreRepo,
  deleteChore as deleteChoreRepo,
  listChoresForApartment,
  reassignChores,
  setChoreDone,
} from "@/lib/repositories/chores";
import {
  createExpense as createExpenseRepo,
  deleteExpense as deleteExpenseRepo,
  listExpensesForApartment,
} from "@/lib/repositories/expenses";
import {
  cancelJoinRequest as cancelJoinRequestRepo,
  createJoinRequest,
  getMyPendingJoinRequest,
  listJoinRequestsForApartment,
  respondToJoinRequest as respondToJoinRequestRepo,
} from "@/lib/repositories/joinRequests";
import {
  createUser,
  getCurrentUser,
  setCalendarPrivacy as setCalendarPrivacyRepo,
  verifyLogin,
} from "@/lib/repositories/users";
import type {
  Apartment,
  AuthUser,
  CalendarConnection,
  CalendarProvider,
  CleaningTask,
  EventRecurrence,
  Expense,
  ExpenseCategory,
  ExpenseSplit,
  IncomingJoinRequest,
  MyJoinRequest,
  ScheduleEvent,
  TaskFrequency,
} from "@/types";

interface AppState {
  isLoading: boolean;
  bootstrapError: AppError | null;
  retryBootstrap: () => Promise<void>;
  currentUser: AuthUser | null;
  apartment: Apartment | null;
  myJoinRequest: MyJoinRequest | null;
  incomingJoinRequests: IncomingJoinRequest[];
  calendarEvents: ScheduleEvent[];
  calendarConnections: CalendarConnection[];
  cleaningTasks: CleaningTask[];
  expenses: Expense[];

  signup: (name: string, username: string, password: string) => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;

  createApartment: (name: string, address: string) => Promise<void>;
  requestToJoinApartment: (code: string) => Promise<void>;
  cancelMyJoinRequest: () => Promise<void>;
  respondToJoinRequest: (requestId: string, accept: boolean) => Promise<void>;
  refreshApartmentData: () => Promise<void>;

  addCleaningTask: (input: {
    title: string;
    assigneeId: string;
    frequency?: TaskFrequency;
    frequencyDays?: number;
    isRecurring?: boolean;
    rotationPool?: string[];
    icon?: string;
    dueLabel?: string;
  }) => Promise<void>;
  toggleCleaningTask: (taskId: string) => Promise<void>;
  rotateCleaningTasks: () => Promise<void>;
  removeCleaningTask: (taskId: string) => Promise<void>;

  addExpense: (input: {
    title: string;
    amount: number;
    category: ExpenseCategory;
    paidById: string;
    splitWithIds?: string[];
  }) => Promise<void>;
  removeExpense: (expenseId: string) => Promise<void>;

  addCalendarEvent: (input: {
    title: string;
    description: string;
    startDate: string;
    startTime: string;
    endTime: string;
    recurrence: EventRecurrence;
  }) => Promise<void>;
  removeCalendarEvent: (eventId: string) => Promise<void>;
  setCalendarPrivacy: (isPrivate: boolean) => Promise<void>;
  connectCalendarProvider: (provider: CalendarProvider, accountLabel: string) => Promise<void>;
  disconnectCalendarProvider: (provider: CalendarProvider) => Promise<void>;
}

const AppStateContext = createContext<AppState | undefined>(undefined);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [isLoading, setIsLoading] = useState(true);
  const [bootstrapError, setBootstrapError] = useState<AppError | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [apartment, setApartment] = useState<Apartment | null>(null);
  const [myJoinRequest, setMyJoinRequest] = useState<MyJoinRequest | null>(null);
  const [incomingJoinRequests, setIncomingJoinRequests] = useState<IncomingJoinRequest[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<ScheduleEvent[]>([]);
  const [calendarConnections, setCalendarConnections] = useState<CalendarConnection[]>([]);
  const [cleaningTasks, setCleaningTasks] = useState<CleaningTask[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);

  // Loads everything that depends on who's logged in and whether they have
  // an apartment yet — called after login/signup, on cold start, and on
  // manual refresh / join-request updates.
  async function loadForUser(user: AuthUser) {
    const apt = await getApartmentForUser(user.id);
    setApartment(apt);
    if (apt) {
      setMyJoinRequest(null);
      const [requests, events, connections, chores, aptExpenses] = await Promise.all([
        apt.ownerId === user.id ? listJoinRequestsForApartment(apt.id) : Promise.resolve([]),
        listEventsForApartment(apt.id),
        listConnectionsForUser(user.id),
        listChoresForApartment(apt.id),
        listExpensesForApartment(apt.id),
      ]);
      setIncomingJoinRequests(requests);
      setCalendarEvents(events);
      setCalendarConnections(connections);
      setCleaningTasks(chores);
      setExpenses(aptExpenses);
    } else {
      setIncomingJoinRequests([]);
      setMyJoinRequest(await getMyPendingJoinRequest(user.id));
      setCalendarEvents([]);
      setCalendarConnections([]);
      setCleaningTasks([]);
      setExpenses([]);
    }
  }

  async function bootstrap() {
    setIsLoading(true);
    setBootstrapError(null);
    try {
      const token = await getSession();
      if (token) {
        const user = await getCurrentUser();
        if (user) {
          setCurrentUser(user);
          await loadForUser(user);
        } else {
          await clearSession();
        }
      }
    } catch (err) {
      setBootstrapError(toAppError(err, "We couldn't load your account right now."));
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void bootstrap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function signup(name: string, username: string, password: string) {
    // createUser stores the server-issued token itself (see
    // lib/repositories/users.ts) — no local session bookkeeping here.
    const user = await createUser({ name, username, password });
    setCurrentUser(user);
    await loadForUser(user);
  }

  async function login(username: string, password: string) {
    const user = await verifyLogin(username, password);
    setCurrentUser(user);
    await loadForUser(user);
  }

  async function logout() {
    await clearSession();
    setBootstrapError(null);
    setCurrentUser(null);
    setApartment(null);
    setMyJoinRequest(null);
    setIncomingJoinRequests([]);
    setCalendarEvents([]);
    setCalendarConnections([]);
    setCleaningTasks([]);
    setExpenses([]);
  }

  function requireUser(): AuthUser {
    if (!currentUser) throw new AppError("You're not logged in.", { code: "UNAUTHORIZED" });
    return currentUser;
  }

  async function createApartment(name: string, address: string) {
    const user = requireUser();
    const apt = await createApartmentRepo({ name, address, ownerId: user.id });
    setApartment(apt);
    setMyJoinRequest(null);
    setIncomingJoinRequests([]);
  }

  async function requestToJoinApartment(code: string) {
    const user = requireUser();
    const request = await createJoinRequest(code, user.id);
    setMyJoinRequest(request);
  }

  async function cancelMyJoinRequest() {
    const user = requireUser();
    if (!myJoinRequest) return;
    await cancelJoinRequestRepo(myJoinRequest.id, user.id);
    setMyJoinRequest(null);
  }

  async function respondToJoinRequest(requestId: string, accept: boolean) {
    const user = requireUser();
    try {
      await respondToJoinRequestRepo(requestId, user.id, accept);
    } catch (err) {
      // If the request was already handled or cancelled elsewhere, best-effort
      // refresh so stale rows disappear instead of lingering in the UI.
      const normalized = toAppError(err);
      if (normalized.code === "NOT_FOUND" || normalized.code === "CONFLICT") {
        void loadForUser(user).catch(() => {});
      }
      throw err;
    }

    if (!accept) {
      setIncomingJoinRequests((prev) => prev.filter((r) => r.id !== requestId));
    }
    await loadForUser(user);
  }

  async function refreshApartmentData() {
    const user = requireUser();
    await loadForUser(user);
  }

  function requireApartment(): Apartment {
    if (!apartment) throw new AppError("Join an apartment first.", { code: "VALIDATION" });
    return apartment;
  }

  async function addCalendarEvent(input: {
    title: string;
    description: string;
    startDate: string;
    startTime: string;
    endTime: string;
    recurrence: EventRecurrence;
  }) {
    const user = requireUser();
    const apt = requireApartment();
    const event = await createEventRepo({ apartmentId: apt.id, userId: user.id, ...input });
    setCalendarEvents((prev) => [...prev, event]);
  }

  async function removeCalendarEvent(eventId: string) {
    const user = requireUser();
    await deleteEventRepo(eventId, user.id);
    setCalendarEvents((prev) => prev.filter((e) => e.id !== eventId));
  }

  async function setCalendarPrivacy(isPrivate: boolean) {
    const user = requireUser();
    await setCalendarPrivacyRepo(user.id, isPrivate);
    setApartment((prev) =>
      prev
        ? {
            ...prev,
            roommates: prev.roommates.map((r) =>
              r.id === user.id ? { ...r, calendarPrivate: isPrivate } : r
            ),
          }
        : prev
    );
  }

  async function connectCalendarProvider(provider: CalendarProvider, accountLabel: string) {
    const user = requireUser();
    const apt = requireApartment();
    const connection = await connectProviderRepo({
      apartmentId: apt.id,
      userId: user.id,
      provider,
      accountLabel,
    });
    setCalendarConnections((prev) => [...prev, connection]);
    setCalendarEvents(await listEventsForApartment(apt.id));
  }

  async function disconnectCalendarProvider(provider: CalendarProvider) {
    const user = requireUser();
    const apt = requireApartment();
    await disconnectProviderRepo(user.id, provider);
    setCalendarConnections((prev) => prev.filter((c) => c.provider !== provider));
    setCalendarEvents(await listEventsForApartment(apt.id));
  }

  async function addCleaningTask(input: {
    title: string;
    assigneeId: string;
    frequency?: TaskFrequency;
    frequencyDays?: number;
    isRecurring?: boolean;
    rotationPool?: string[];
    icon?: string;
    dueLabel?: string;
  }) {
    const apt = requireApartment();
    const days = input.frequencyDays ?? 7;
    const freq: TaskFrequency =
      input.frequency ??
      (days <= 1 ? "daily" : days <= 7 ? "weekly" : days <= 14 ? "biweekly" : "monthly");

    const dueLabel = input.dueLabel || `Every ${days} ${days === 1 ? "day" : "days"}`;
    const icon = input.icon || "sparkles-outline";
    const isRecurring = input.isRecurring ?? true;

    const newTask = await createChoreRepo({
      apartmentId: apt.id,
      title: input.title,
      assigneeId: input.assigneeId,
      frequency: freq,
      frequencyDays: days,
      isRecurring,
      rotationPool: input.rotationPool,
      icon,
      dueLabel,
    });

    setCleaningTasks((prev) => [newTask, ...prev]);
  }

  async function toggleCleaningTask(taskId: string) {
    const task = cleaningTasks.find((t) => t.id === taskId);
    if (!task) return;
    await setChoreDone(taskId, !task.done);
    setCleaningTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t))
    );
  }

  async function rotateCleaningTasks() {
    const apt = requireApartment();
    if (apt.roommates.length <= 1) return;

    const updated = cleaningTasks.map((task) => {
      if (task.rotationPool && task.rotationPool.length > 0) {
        const pool = task.rotationPool;
        const currentIdx = pool.findIndex((id) => id === task.assigneeId);
        const nextIdx = currentIdx >= 0 ? (currentIdx + 1) % pool.length : 0;
        return {
          ...task,
          assigneeId: pool[nextIdx],
        };
      }
      const currentIndex = apt.roommates.findIndex((r) => r.id === task.assigneeId);
      const nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % apt.roommates.length;
      return {
        ...task,
        assigneeId: apt.roommates[nextIndex].id,
      };
    });

    await reassignChores(updated.map((t) => ({ id: t.id, assigneeId: t.assigneeId })));
    setCleaningTasks(updated);
  }

  async function removeCleaningTask(taskId: string) {
    await deleteChoreRepo(taskId);
    setCleaningTasks((prev) => prev.filter((t) => t.id !== taskId));
  }

  async function addExpense(input: {
    title: string;
    amount: number;
    category: ExpenseCategory;
    paidById: string;
    splitWithIds?: string[];
  }) {
    const apt = requireApartment();
    const splitMembers =
      input.splitWithIds && input.splitWithIds.length > 0
        ? apt.roommates.filter((r) => input.splitWithIds!.includes(r.id))
        : apt.roommates;

    const totalMembers = splitMembers.length > 0 ? splitMembers.length : 1;
    const splitAmount = Math.round((input.amount / totalMembers) * 100) / 100;

    const splits: ExpenseSplit[] = splitMembers.map((r) => ({
      roommateId: r.id,
      amount: splitAmount,
      settled: r.id === input.paidById,
    }));

    const newExpense = await createExpenseRepo({
      apartmentId: apt.id,
      title: input.title,
      category: input.category,
      amount: input.amount,
      paidById: input.paidById,
      splits,
    });

    setExpenses((prev) => [newExpense, ...prev]);
  }

  async function removeExpense(expenseId: string) {
    await deleteExpenseRepo(expenseId);
    setExpenses((prev) => prev.filter((e) => e.id !== expenseId));
  }

  const value = useMemo<AppState>(
    () => ({
      isLoading,
      bootstrapError,
      retryBootstrap: bootstrap,
      currentUser,
      apartment,
      myJoinRequest,
      incomingJoinRequests,
      calendarEvents,
      calendarConnections,
      cleaningTasks,
      expenses,
      signup,
      login,
      logout,
      createApartment,
      requestToJoinApartment,
      cancelMyJoinRequest,
      respondToJoinRequest,
      refreshApartmentData,
      addCleaningTask,
      toggleCleaningTask,
      rotateCleaningTasks,
      removeCleaningTask,
      addExpense,
      removeExpense,
      addCalendarEvent,
      removeCalendarEvent,
      setCalendarPrivacy,
      connectCalendarProvider,
      disconnectCalendarProvider,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      isLoading,
      bootstrapError,
      currentUser,
      apartment,
      myJoinRequest,
      incomingJoinRequests,
      calendarEvents,
      calendarConnections,
      cleaningTasks,
      expenses,
    ]
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState() {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error("useAppState must be used within AppStateProvider");
  return ctx;
}
