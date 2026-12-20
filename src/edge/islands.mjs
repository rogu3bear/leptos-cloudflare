// Inlined in the nonce-bearing module by shell.rs. The Leptos 0.8.23
// bootstrap assumes one output stem. Our JS and WASM have separate hashes.
export async function hydrateIslands(root, bindings) {
  // Document order lets parents install child context before a nested island.
  for (const element of root.querySelectorAll("leptos-island")) {
    const name = element.dataset.component;
    if (!/^[A-Za-z_]\w*_\d+$/.test(name) || !Object.hasOwn(bindings, name) ||
        typeof bindings[name] !== "function") {
      throw new Error("Missing Leptos island export");
    }
    const children = element.closest("leptos-children");
    if (children?.$$on_hydrate) children.$$on_hydrate();
    await bindings[name](element);
  }
}
