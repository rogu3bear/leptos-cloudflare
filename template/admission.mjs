import { strict as assert } from "node:assert";

export async function testTodoAdmission(origin, { query }) {
  const page = await fetch(origin + "/");
  await page.arrayBuffer();
  const cookie = page.headers.get("set-cookie").split(";")[0];
  const endpoint = "/api/save_task";
  async function create(session = cookie, ip = "203.0.113.40", title = "Admission fixture") {
    const response = await fetch(origin + endpoint, { method: "POST", headers: { origin, cookie: session,
      accept: "application/json", "content-type": "application/x-www-form-urlencoded", "cf-connecting-ip": ip },
      body: new URLSearchParams({ title }), signal: AbortSignal.timeout(10_000) });
    const text = await response.text(); return { status: response.status, text };
  }
  query("DELETE FROM todos");
  query("ALTER TABLE anonymous_admission_key RENAME TO saved_admission_key");
  try {
    const invalid = await create(cookie, "203.0.113.40", "   ");
    assert.ok(invalid.status >= 400);
    assert.match(invalid.text, /task title/);
    assert.equal(query("SELECT COUNT(*) AS total FROM todos")[0].total, 0);
  } finally {
    query("ALTER TABLE saved_admission_key RENAME TO anonymous_admission_key");
  }
  for (const title of ["é".repeat(61), "a\nb"]) assert.ok((await create(cookie, "203.0.113.40", title)).status >= 400);
  const first = await create(); assert.equal(first.status, 200, first.text);
  const { admission_key: admission, session_id: session } = query("SELECT admission_key,session_id FROM todos")[0];
  assert.match(admission, /^[0-9a-f]{64}$/); assert.match(session, /^[0-9a-f]{64}$/);
  query(`WITH RECURSIVE rows(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM rows WHERE n<198) INSERT INTO todos(session_id,admission_key,title) SELECT '${session}','${admission}','Capacity fixture' FROM rows`);
  const concurrent = await Promise.all(Array.from({ length: 10 }, () => create()));
  assert.equal(concurrent.filter((response) => response.status === 200).length, 1);
  assert.equal(query("SELECT COUNT(*) AS total FROM todos")[0].total, 200);
  assert.ok((await create(`leptos_cf_session=${"f".repeat(64)}`)).status >= 400, "new cookie cannot reset network capacity");
  assert.equal((await create(`leptos_cf_session=${"e".repeat(64)}`, "203.0.113.41")).status, 200);
  query("DELETE FROM todos; WITH RECURSIVE rows(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM rows WHERE n<5000) INSERT INTO todos(id,session_id,title) SELECT n,'victim-fixture','Preserved fixture' FROM rows");
  assert.ok((await create(cookie, "203.0.113.42")).status >= 400);
  assert.equal(query("SELECT COUNT(*) AS total FROM todos")[0].total, 5000);
  assert.deepEqual(query("SELECT id,title FROM todos WHERE id IN (1,5000) ORDER BY id"), [{ id: 1, title: "Preserved fixture" }, { id: 5000, title: "Preserved fixture" }]);
  console.log("[todo-admission] atomic session/network capacity and non-evicting global storage passed");
}

// Run the exact sample statement against all checked-in migrations without
// Cloudflare credentials, external packages or a persistent local database.
if (import.meta.main) {
  const { DatabaseSync } = await import("node:sqlite");
  const { readFileSync, readdirSync } = await import("node:fs");
  const db = new DatabaseSync(":memory:");
  try {
    for (const path of readdirSync("migrations").filter(path => path.endsWith(".sql")).sort()) {
      db.exec(readFileSync("migrations/" + path, "utf8"));
    }
    const source = readFileSync("template/sample.rs", "utf8");
    const statement = source.match(/"(INSERT INTO todos [^"]+RETURNING id)"/)?.[1];
    assert.ok(statement, "Update the SQLite test alongside the sample insert");
    const insert = db.prepare(statement);
    const save = (session, network) => insert.get({ "?1": session, "?2": "fixture", "?3": network });
    for (let i = 0; i < 200; i++) assert.ok(save("a", "1"));
    assert.equal(save("a", "2"), undefined);
    assert.equal(save("b", "1"), undefined);
    assert.ok(save("b", "2"));
    db.exec("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<4799) INSERT INTO todos(session_id,title) SELECT 'fixture','full' FROM n");
    assert.equal(save("c", "3"), undefined);
    assert.equal(db.prepare("SELECT count(*) AS count FROM todos").get().count, 5000);
    assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    console.log("[sqlite] migrations, sample insert, independent session/network limits and full store passed");
  } finally { db.close(); }
}
