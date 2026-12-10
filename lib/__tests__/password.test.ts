import { isStrongPassword, passwordRules } from "@/lib/auth/password";

jest.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digestStringAsync: jest.fn(),
  randomUUID: jest.fn(),
}));

describe("isStrongPassword", () => {
  it("accepts a password meeting all rules at the exact 8-character boundary", () => {
    expect(isStrongPassword("Abcdef1!")).toBe(true);
    expect(isStrongPassword("P@ssw0rd123")).toBe(true);
  });

  it("rejects passwords shorter than 8 characters even when all character classes are present", () => {
    expect(isStrongPassword("")).toBe(false);
    expect(isStrongPassword("Abcde1!")).toBe(false);
  });

  it("rejects whitespace-only inputs", () => {
    expect(isStrongPassword("        ")).toBe(false);
    expect(isStrongPassword("\t\n      ")).toBe(false);
  });

  it("rejects passwords missing any single required character class", () => {
    expect(isStrongPassword("abcdef1!")).toBe(false); // missing uppercase
    expect(isStrongPassword("ABCDEF1!")).toBe(false); // missing lowercase
    expect(isStrongPassword("Abcdefg!")).toBe(false); // missing number
    expect(isStrongPassword("Abcdef12")).toBe(false); // missing special character
  });

  it("exposes individual passwordRules matching each requirement", () => {
    const failingIds = (value: string) =>
      passwordRules.filter((rule) => !rule.test(value)).map((rule) => rule.id);

    expect(failingIds("Abcdef1!")).toEqual([]);
    expect(failingIds("Abcde1!")).toEqual(["length"]);
    expect(failingIds("abcdef1!")).toEqual(["upper"]);
    expect(failingIds("ABCDEF1!")).toEqual(["lower"]);
    expect(failingIds("Abcdefg!")).toEqual(["number"]);
    expect(failingIds("Abcdef12")).toEqual(["special"]);
    expect(failingIds("        ")).toEqual(["upper", "lower", "number"]);
  });
});
