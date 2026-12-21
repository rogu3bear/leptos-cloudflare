export type Decision = "allow" | "deny" | "invalid_input" | "unavailable";

// The caller owns the WASM import, trusted inputs and any effects.
export function readDecision(invoke: () => string): Decision {
  let result: unknown;
  try {
    result = JSON.parse(invoke());
  } catch {
    return "unavailable";
  }
  if (typeof result !== "object" || result === null || Array.isArray(result))
    return "unavailable";

  const r = result as Record<string, unknown>;
  if (r.version !== 1) return "unavailable";
  if (r.status === "ok" && !("error" in r) &&
      (r.value === "allow" || r.value === "deny")) return r.value;
  if (r.status === "error" && !("value" in r) &&
      r.error === "invalid_input") return "invalid_input";
  return "unavailable";
}
