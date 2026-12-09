import {
  adaptExpensesToRoommates,
  computeBalance,
  filterExpensesByRoommate,
  simplifyDebts,
} from "@/lib/expenses";
import type { Expense, Roommate } from "@/types";

const makeRoommate = (id: string, name: string): Roommate => ({
  id,
  name,
  avatarColor: "#000000",
  initials: name.slice(0, 2).toUpperCase(),
});

const alice = makeRoommate("u1", "Alice");
const bob = makeRoommate("u2", "Bob");
const carol = makeRoommate("u3", "Carol");
const dave = makeRoommate("u4", "Dave");

const makeExpense = (
  overrides: Partial<Expense> & Pick<Expense, "id" | "amount" | "paidById" | "splits">
): Expense => ({
  title: "Shared cost",
  category: "groceries",
  date: "2026-03-01",
  ...overrides,
});

describe("adaptExpensesToRoommates", () => {
  it("returns an empty array when there are no roommates", () => {
    const raw = [makeExpense({ id: "e1", amount: 60, paidById: "old", splits: [] })];
    expect(adaptExpensesToRoommates(raw, [], "u1")).toEqual([]);
  });

  it("assigns the full amount to the single roommate as settled payer", () => {
    const raw = [makeExpense({ id: "e1", amount: 42.5, paidById: "old", splits: [] })];
    const [adapted] = adaptExpensesToRoommates(raw, [alice], "u1");

    expect(adapted.paidById).toBe("u1");
    expect(adapted.splits).toEqual([
      { roommateId: "u1", amount: 42.5, settled: true },
    ]);
  });

  it("rounds 3-way splits to 2 decimal places and alternates payer across expenses", () => {
    const raw = [
      makeExpense({ id: "e1", amount: 100, paidById: "old", splits: [] }),
      makeExpense({ id: "e2", amount: 20, paidById: "old", splits: [] }),
    ];

    const adapted = adaptExpensesToRoommates(raw, [alice, bob, carol], "u1");

    // Even index picks first roommate other than currentUserId; odd picks currentUserId
    expect(adapted[0].paidById).toBe("u2");
    expect(adapted[1].paidById).toBe("u1");

    // 100 / 3 -> 33.33 each; 20 / 3 -> 6.67 each
    expect(adapted[0].splits.map((s) => s.amount)).toEqual([33.33, 33.33, 33.33]);
    expect(adapted[1].splits.map((s) => s.amount)).toEqual([6.67, 6.67, 6.67]);

    // Payer's own split is always settled
    expect(adapted[0].splits.find((s) => s.roommateId === "u2")?.settled).toBe(true);
    expect(adapted[1].splits.find((s) => s.roommateId === "u1")?.settled).toBe(true);
  });

  it("handles zero-amount expenses cleanly", () => {
    const raw = [makeExpense({ id: "e1", amount: 0, paidById: "old", splits: [] })];
    const [adapted] = adaptExpensesToRoommates(raw, [alice, bob], "u1");

    expect(adapted.splits.map((s) => s.amount)).toEqual([0, 0]);
  });
});

describe("computeBalance", () => {
  it("returns zero balances for empty expenses and single-person expenses", () => {
    expect(computeBalance([], "u1")).toEqual({ youOwe: 0, youAreOwed: 0, net: 0 });

    const solo = [
      makeExpense({
        id: "e1",
        amount: 50,
        paidById: "u1",
        splits: [{ roommateId: "u1", amount: 50, settled: true }],
      }),
    ];
    expect(computeBalance(solo, "u1")).toEqual({ youOwe: 0, youAreOwed: 0, net: 0 });
  });

  it("handles floating-point precision and 3-way split rounding without drift", () => {
    const expenses: Expense[] = [
      makeExpense({
        id: "e1",
        amount: 0.3,
        paidById: "u1",
        splits: [
          { roommateId: "u1", amount: 0.1, settled: true },
          { roommateId: "u2", amount: 0.1, settled: false },
          { roommateId: "u3", amount: 0.2, settled: false },
        ],
      }),
      makeExpense({
        id: "e2",
        amount: 100,
        paidById: "u2",
        splits: [
          { roommateId: "u1", amount: 33.33, settled: false },
          { roommateId: "u2", amount: 33.33, settled: true },
          { roommateId: "u3", amount: 33.33, settled: false },
        ],
      }),
    ];

    expect(computeBalance(expenses, "u1")).toEqual({
      youOwe: 33.33,
      youAreOwed: 0.3,
      net: -33.03,
    });
  });

  it("ignores settled splits and supports filtering by a specific roommate", () => {
    const expenses: Expense[] = [
      makeExpense({
        id: "e1",
        amount: 90,
        paidById: "u1",
        splits: [
          { roommateId: "u1", amount: 30, settled: true },
          { roommateId: "u2", amount: 30, settled: false },
          { roommateId: "u3", amount: 30, settled: true }, // settled — ignored
        ],
      }),
      makeExpense({
        id: "e2",
        amount: 40,
        paidById: "u2",
        splits: [
          { roommateId: "u1", amount: 20, settled: false },
          { roommateId: "u2", amount: 20, settled: true },
        ],
      }),
      makeExpense({
        id: "e3",
        amount: 50,
        paidById: "u3",
        splits: [
          { roommateId: "u1", amount: 25, settled: false },
          { roommateId: "u3", amount: 25, settled: true },
        ],
      }),
    ];

    expect(computeBalance(expenses, "u1", "all")).toEqual({
      youOwe: 45,
      youAreOwed: 30,
      net: -15,
    });
    expect(computeBalance(expenses, "u1", null)).toEqual({
      youOwe: 45,
      youAreOwed: 30,
      net: -15,
    });
    expect(computeBalance(expenses, "u1", "u2")).toEqual({
      youOwe: 20,
      youAreOwed: 30,
      net: 10,
    });
    expect(computeBalance(expenses, "u1", "u3")).toEqual({
      youOwe: 25,
      youAreOwed: 0,
      net: -25,
    });
  });
});

describe("simplifyDebts", () => {
  it("returns no transactions for empty, single-person, or fully settled cases", () => {
    const expense = makeExpense({
      id: "e1",
      amount: 60,
      paidById: "u1",
      splits: [
        { roommateId: "u1", amount: 30, settled: true },
        { roommateId: "u2", amount: 30, settled: true },
      ],
    });

    expect(simplifyDebts([expense], [])).toEqual([]);
    expect(simplifyDebts([expense], [alice])).toEqual([]);
    expect(simplifyDebts([], [alice, bob])).toEqual([]);
    expect(simplifyDebts([expense], [alice, bob])).toEqual([]);
  });

  it("nets offsetting mutual debts between two roommates", () => {
    const expenses: Expense[] = [
      makeExpense({
        id: "e1",
        amount: 60,
        paidById: "u2",
        splits: [
          { roommateId: "u1", amount: 30, settled: false },
          { roommateId: "u2", amount: 30, settled: true },
        ],
      }),
      makeExpense({
        id: "e2",
        amount: 20,
        paidById: "u1",
        splits: [
          { roommateId: "u1", amount: 10, settled: true },
          { roommateId: "u2", amount: 10, settled: false },
        ],
      }),
    ];

    expect(simplifyDebts(expenses, [alice, bob])).toEqual([
      { fromId: "u1", toId: "u2", amount: 20 },
    ]);
  });

  it("collapses transitive chains (A -> B -> C becomes A -> C)", () => {
    const expenses: Expense[] = [
      makeExpense({
        id: "e1",
        amount: 50,
        paidById: "u2",
        splits: [
          { roommateId: "u1", amount: 25, settled: false },
          { roommateId: "u2", amount: 25, settled: true },
        ],
      }),
      makeExpense({
        id: "e2",
        amount: 50,
        paidById: "u3",
        splits: [
          { roommateId: "u2", amount: 25, settled: false },
          { roommateId: "u3", amount: 25, settled: true },
        ],
      }),
    ];

    expect(simplifyDebts(expenses, [alice, bob, carol])).toEqual([
      { fromId: "u1", toId: "u3", amount: 25 },
    ]);
  });

  it("handles 3-way splits and multi-creditor/debtor settlements with 2-decimal precision", () => {
    const expenses: Expense[] = [
      makeExpense({
        id: "e1",
        amount: 100,
        paidById: "u1",
        splits: [
          { roommateId: "u1", amount: 33.33, settled: true },
          { roommateId: "u2", amount: 33.33, settled: false },
          { roommateId: "u3", amount: 33.33, settled: false },
        ],
      }),
      makeExpense({
        id: "e2",
        amount: 40,
        paidById: "u4",
        splits: [
          { roommateId: "u2", amount: 10, settled: false },
          { roommateId: "u3", amount: 10, settled: false },
          { roommateId: "u4", amount: 20, settled: true },
        ],
      }),
    ];

    const transactions = simplifyDebts(expenses, [alice, bob, carol, dave]);

    // Total paid out equals total net debt: 43.33 * 2 = 86.66
    const totalSettled = Math.round(
      transactions.reduce((sum, t) => sum + t.amount, 0) * 100
    ) / 100;
    expect(totalSettled).toBe(86.66);

    // Every debtor pays their exact net balance and every creditor receives theirs
    const netAfter: Record<string, number> = { u1: 0, u2: 0, u3: 0, u4: 0 };
    for (const t of transactions) {
      netAfter[t.fromId] -= t.amount;
      netAfter[t.toId] += t.amount;
    }
    expect(Math.round(netAfter.u1 * 100) / 100).toBe(66.66);
    expect(Math.round(netAfter.u4 * 100) / 100).toBe(20);
    expect(Math.round(netAfter.u2 * 100) / 100).toBe(-43.33);
    expect(Math.round(netAfter.u3 * 100) / 100).toBe(-43.33);
  });

  it("ignores balances at or below the 0.01 rounding threshold", () => {
    const expenses: Expense[] = [
      makeExpense({
        id: "e1",
        amount: 0.02,
        paidById: "u1",
        splits: [
          { roommateId: "u1", amount: 0.01, settled: true },
          { roommateId: "u2", amount: 0.01, settled: false },
        ],
      }),
    ];

    expect(simplifyDebts(expenses, [alice, bob])).toEqual([]);
  });
});

describe("filterExpensesByRoommate", () => {
  const expenses: Expense[] = [
    makeExpense({
      id: "e1",
      amount: 30,
      paidById: "u1",
      splits: [{ roommateId: "u2", amount: 15, settled: false }],
    }),
    makeExpense({
      id: "e2",
      amount: 40,
      paidById: "u2",
      splits: [{ roommateId: "u3", amount: 20, settled: false }],
    }),
  ];

  it("returns all expenses when selectedPersonId is 'all'", () => {
    expect(filterExpensesByRoommate(expenses, "all")).toEqual(expenses);
  });

  it("matches expenses where the roommate is either the payer or in the splits", () => {
    expect(filterExpensesByRoommate(expenses, "u1").map((e) => e.id)).toEqual(["e1"]);
    expect(filterExpensesByRoommate(expenses, "u2").map((e) => e.id)).toEqual(["e1", "e2"]);
    expect(filterExpensesByRoommate(expenses, "u3").map((e) => e.id)).toEqual(["e2"]);
    expect(filterExpensesByRoommate(expenses, "u4")).toEqual([]);
  });
});
