import { apiClient } from "@/lib/api/client";
import type { Expense, ExpenseCategory, ExpenseSplit } from "@/types";

export async function listExpensesForApartment(apartmentId: string): Promise<Expense[]> {
  return apiClient.get<Expense[]>(`/apartments/${apartmentId}/expenses`);
}

export async function createExpense(params: {
  apartmentId: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  paidById: string;
  splits: ExpenseSplit[];
}): Promise<Expense> {
  return apiClient.post<Expense>("/expenses", params);
}

export async function deleteExpense(expenseId: string): Promise<void> {
  await apiClient.delete(`/expenses/${expenseId}`);
}
