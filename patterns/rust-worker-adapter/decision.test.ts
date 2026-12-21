import { expect, test } from "bun:test";
import { readDecision } from "./decision";

const allowed = { version: 1, status: "ok", value: "allow" };
const invalid = { version: 1, status: "error", error: "invalid_input" };

test("preserve v1 decisions, input errors and optional metadata", () => {
  const read = (reply: unknown) => readDecision(() => JSON.stringify(reply));
  expect(read(allowed)).toBe("allow");
  expect(read({ ...allowed, observedAt: 100 })).toBe("allow");
  expect(read({ ...allowed, value: "deny" })).toBe("deny");
  expect(read(invalid)).toBe("invalid_input");
});

test("incompatible, contradictory or malformed results never authorize work", () => {
  for (const reply of [
    null, [], "allow", {}, { ...allowed, version: 2 }, { ...allowed, version: "1" },
    { ...allowed, status: "pending" }, { ...allowed, value: true },
    { ...allowed, error: null }, { ...invalid, value: "allow" },
    { ...invalid, error: "unknown" },
  ]) {
    expect(readDecision(() => JSON.stringify(reply))).toBe("unavailable");
  }
  expect(readDecision(() => "{")).toBe("unavailable");
});

test("treat an export trap as unavailable", () => {
  expect(readDecision(() => { throw new WebAssembly.RuntimeError(); })).toBe("unavailable");
});
