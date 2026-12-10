import { isValidUsername, normalizeUsername } from "@/lib/auth/validators";

describe("normalizeUsername", () => {
  it("trims surrounding whitespace and lowercases characters", () => {
    expect(normalizeUsername("  Alice_99 \t\n")).toBe("alice_99");
    expect(normalizeUsername("Bob")).toBe("bob");
  });

  it("turns whitespace-only strings into an empty string", () => {
    expect(normalizeUsername("     ")).toBe("");
    expect(normalizeUsername("")).toBe("");
  });
});

describe("isValidUsername", () => {
  it("enforces minimum (3) and maximum (20) length boundaries", () => {
    expect(isValidUsername("")).toBe(false);
    expect(isValidUsername("ab")).toBe(false);
    expect(isValidUsername("abc")).toBe(true);
    expect(isValidUsername("a".repeat(20))).toBe(true);
    expect(isValidUsername("a".repeat(21))).toBe(false);
  });

  it("allows letters, digits, and underscores", () => {
    expect(isValidUsername("User_123")).toBe(true);
    expect(isValidUsername("___")).toBe(true);
    expect(isValidUsername("999")).toBe(true);
  });

  it("rejects whitespace-only inputs, untrimmed whitespace, and disallowed characters", () => {
    expect(isValidUsername("   ")).toBe(false);
    expect(isValidUsername(" abc ")).toBe(false);
    expect(isValidUsername("ab cd")).toBe(false);
    expect(isValidUsername("user-name")).toBe(false);
    expect(isValidUsername("user.name")).toBe(false);
    expect(isValidUsername("user@home")).toBe(false);
    expect(isValidUsername("café")).toBe(false);
  });

  it("accepts a trimmed/lowercased username produced by normalizeUsername", () => {
    expect(isValidUsername(normalizeUsername("  Roommate_01  "))).toBe(true);
    expect(isValidUsername(normalizeUsername("   "))).toBe(false);
  });
});
