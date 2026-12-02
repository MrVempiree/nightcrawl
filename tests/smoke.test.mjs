import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildChecklist, progressSummary, toMarkdown, PROFILES } from "../app.js";

// Smoke test: the UI wiring in app.js and the markup in index.html must
// agree, and the whole plan flow must work end to end. There is no
// headless browser here, so the DOM half is a static coupling check:
// every id app.js queries must exist in index.html, and vice versa no
// control in the page may be left unwired.

async function readSource(relative) {
  return readFile(new URL(relative, import.meta.url), "utf-8");
}

function idsIn(html) {
  return new Set([...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
}

test("every id the UI queries exists in index.html", async () => {
  const html = await readSource("../index.html");
  const js = await readSource("../app.js");
  const present = idsIn(html);
  const queried = [...js.matchAll(/\$\("#([A-Za-z0-9_-]+)"\)/g)].map((m) => m[1]);
  assert.ok(queried.length > 0, "expected app.js to query at least one id");
  const missing = [...new Set(queried)].filter((id) => !present.has(id));
  assert.deepEqual(missing, [], `app.js queries ids missing from index.html: ${missing.join(", ")}`);
});

test("the page has every control the UI wires up", async () => {
  const html = await readSource("../index.html");
  const present = idsIn(html);
  for (const id of [
    "generate-form", "domain", "domain-error", "status",
    "plan-panel", "plan-title", "overall-bar", "overall-label",
    "phases", "download", "copy", "print", "reset",
  ]) {
    assert.ok(present.has(id), `index.html is missing id="${id}"`);
  }
  // The profile picker app.js reads (input[name="profile"]:checked)
  // must offer every profile buildChecklist supports.
  const radioValues = [...html.matchAll(/<input[^>]*name="profile"[^>]*value="([^"]+)"/g)]
    .map((m) => m[1]);
  assert.deepEqual([...radioValues].sort(), Object.keys(PROFILES).sort());
  assert.ok(html.includes('value="full" checked'), "one profile radio must be checked by default");
});

test("end-to-end flow: build -> check items -> progress -> markdown", () => {
  const checklist = buildChecklist("example.com", "full");
  assert.ok(checklist.totalItems > 0);
  assert.equal(checklist.domain, "example.com");

  const firstPhase = checklist.phases[0];
  const checked = new Set(firstPhase.items.slice(0, 3).map((item) => item.id));
  const summary = progressSummary(checklist, checked);
  assert.equal(summary.done, 3);
  assert.equal(summary.total, checklist.totalItems);
  assert.equal(summary.perPhase[0].done, 3);

  const markdown = toMarkdown(checklist, { checked });
  assert.match(markdown, /# nightcrawl checklist — example\.com/);
  assert.match(markdown, new RegExp(`Progress.*3/${checklist.totalItems}`));
  assert.ok(markdown.includes(checklist.profileLabel));
  // Checked items render ticked, unchecked items unticked.
  assert.equal((markdown.match(/- \[x\]/g) || []).length, 3);
  assert.ok(markdown.includes("- [ ]"));
  // Every phase and every item title survives into the export.
  for (const phase of checklist.phases) {
    assert.ok(markdown.includes(`## ${phase.title}`), `phase "${phase.title}" missing from markdown`);
    for (const item of phase.items) {
      assert.ok(markdown.includes(item.title), `item "${item.title}" missing from markdown`);
    }
  }
});

test("end-to-end flow works for every profile", () => {
  for (const profileId of Object.keys(PROFILES)) {
    const checklist = buildChecklist("app.example.co.uk", profileId);
    const summary = progressSummary(checklist, []);
    assert.equal(summary.done, 0);
    assert.equal(summary.total, checklist.totalItems);
    const markdown = toMarkdown(checklist, {});
    assert.match(markdown, /app\.example\.co\.uk/);
    assert.ok(markdown.includes(checklist.profileLabel));
  }
});
