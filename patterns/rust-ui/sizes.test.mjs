import assert from "node:assert/strict";
import test from "node:test";
import { checkPair, uploadSizes } from "./sizes.mjs";

const summary = "Total Upload: 3054.43 KiB / gzip: 1060.56 KiB";
const completed = "--dry-run: exiting now.";

test("accept the pinned Wrangler format with terminal styling and binding output", () => {
  const log = `\x1b[32m${summary}\x1b[0m\r\nBindings\r\n${completed}\r\n`;
  assert.deepEqual(uploadSizes(log), { workerKiB: 3054.43, workerGzipKiB: 1060.56 });
});

test("a size line alone cannot establish a successful dry run", () => {
  for (const log of [
    summary, `${summary}\n[ERROR] deployment could not be bundled`,
    `${completed}\n${summary}`, `${summary}\n${summary}\n${completed}`,
    `${summary}\n${completed}\n${completed}`,
    `Total Upload: .8 KiB / gzip: 2. KiB\n${completed}`,
    `Total Upload: 0.00 KiB / gzip: 0.00 KiB\n${completed}`,
  ]) assert.throws(() => uploadSizes(log), { name: "AssertionError" }, log);
});

test("compare only a control followed by a demo from the same commit", () => {
  const a = "a".repeat(40);
  const b = "b".repeat(40);
  assert.equal(checkPair(a + " control\n", a + " demo\n"), a);
  for (const pair of [
    [a + " control", b + " demo"], [a + " demo", a + " control"],
    [a + " control", a + " control"], ["", ""],
  ]) assert.throws(() => checkPair(...pair));
});
