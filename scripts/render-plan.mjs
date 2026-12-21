// A client feature compiles the browser binary. A server feature compiles the
// Worker. Never enable both targets in the same Cargo invocation.
const profiles = {
  "ssr/full": ["ssr-hydrate", "hydrate", "leptos:hydrated"],
  "ssr/islands": ["ssr-islands", "hydrate-islands", "leptos:islands"],
  "ssr/none": ["ssr", null, null],
  "csr/none": ["csr-shell", "csr", "leptos:mounted"],
  "no-js/none": ["no-js", null, null],
};

export function renderPlan(render, hydration) {
  // Accept the first review branch's spelling without persisting it again.
  if (render === "hydrate") {
    if (hydration !== undefined && hydration !== "full") throw new Error("Legacy hydrate requires full hydration");
    render = "ssr";
  }
  if (!["ssr", "csr", "no-js"].includes(render)) throw new Error("Choose ssr, csr or no-js");
  if (hydration === undefined) hydration = render === "ssr" ? "full" : "none";
  if (!["full", "islands", "none"].includes(hydration)) throw new Error("Choose hydration full, islands or none");
  const profile = profiles[render + "/" + hydration];
  if (!profile) throw new Error(render + " requires hydration none");
  const [server, client, mark] = profile;
  return { render, hydration, server, client, mark };
}

export function selectPlan(base, render = base.render, hydration) {
  // Changing render targets resets only an inherited hydration setting.
  if (render === base.render && hydration === undefined) hydration = base.hydration;
  return renderPlan(render, hydration);
}
