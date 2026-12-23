// Focus's "Next up" rule. The rule itself runs without a browser; with
// SCOTTY_TEST_URL set to an isolated demo server, the Focus view is checked too
// (project data is intercepted and never written).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
const require = createRequire(import.meta.url);
function load(name) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL(`../lib/${name}.ts`, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { exports, require: (id) => id === './schema' ? load('schema') : require(id) });
  return exports;
}
const { nextUp, makeIndex } = load('beads-view');
const bead = (id, priority, extra = {}) => ({ id, title: id, status: 'open', issue_type: 'task', priority, labels: [], dependencies: [], created_at: '2026-09-01T00:00:00Z', updated_at: '2026-09-01T00:00:00Z', ...extra });
const blockedBy = (target) => ({ dependencies: [{ type: 'blocks', depends_on_id: target }] });
const check = (beads, ids, priorities, onlyP4, message) => {
  const next = nextUp(beads, makeIndex(beads));
  assert.equal(next.items.map((b) => b.id).join(','), ids, message);
  assert.equal(next.priorities, priorities, message);
  assert.equal(next.onlyP4, onlyP4, message);
};
const all = [0, 1, 2, 3, 4].map((p) => bead(`p${p}`, p));
check(all, 'p0,p1', 'P0/P1', false, 'P0/P1 work hides the rest');
check(all.slice(1), 'p1', 'P0/P1', false, 'a lone P1 still hides P2/P3');
check(all.slice(2), 'p2,p3', 'P2/P3', false, 'P2/P3 only when no P0/P1 is ready');
check(all.slice(3), 'p3', 'P2/P3', false, 'P3 never brings P4 along');
check(all.slice(4), '', 'P0–P3', true, 'P4 alone is not shown');
check([], '', 'P0–P3', false, 'nothing ready');
check([bead('stuck', 0, blockedBy('p2')), bead('p2', 2)], 'p2', 'P2/P3', false, 'a blocked P0 does not count as ready');
const gate = (await_type) => bead('gate', 2, { issue_type: 'gate', await_type });
for (const type of ['human', 'timer', 'gh:run']) {
  check([gate(type), bead('gated', 1, blockedBy('gate'))], '', 'P0–P3', false, `a ${type} gate is not work to pick up`);
  check([gate(type), bead('p4', 4)], '', 'P0–P3', true, `a ${type} gate does not hide the P4 text`);
}
for (const issue_type of ['molecule', 'merge-request', 'rig']) {
  check([bead('other', 1, { issue_type }), bead('p3', 3)], 'p3', 'P2/P3', false, `${issue_type} is not work to pick up`);
}
for (const status of ['deferred', 'blocked', 'in_progress', 'hooked', 'pinned', 'closed', 'ready_for_review']) {
  check([bead('other', 0, { status }), bead('p3', 3)], 'p3', 'P2/P3', false, `${status} is not ready work`);
  check([bead('other', 4, { status })], '', 'P0–P3', false, `P4 with status ${status} is not ready work`);
}
console.log('PASS: Next up shows P0/P1, else P2/P3, never P4, and only open unblocked work');

const base = process.env.SCOTTY_TEST_URL;
if (base) {
  const { chromium } = await import('playwright');
  let beads = [
    bead('alice-p1', 1, { assignee: 'Alice', labels: ['ctx:alpha'] }),
    bead('alice-p2', 2, { assignee: 'Alice' }),
    bead('bob-p2', 2, { assignee: 'Bob', labels: ['ctx:beta'] }),
    bead('bob-deferred', 0, { assignee: 'Bob', status: 'deferred' }),
    bead('carol-flight', 1, { assignee: 'Carol', status: 'in_progress' }),
    bead('carol-p4', 4, { assignee: 'Carol' }),
    bead('dave-p4', 4, { assignee: 'Dave' }),
  ];
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/api/p/demo/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('/beads/stream')) return route.abort();
      if (path.endsWith('/beads')) return route.fulfill({ json: { beads, meta: { kind: 'demo', humanActor: 'reviewer', humanAllowlist: ['reviewer'], pollIntervalMs: 1000, lanePrefix: 'ctx:' } } });
      return route.fulfill({ json: beads.find((b) => path.endsWith(`/beads/${b.id}`)) ?? {} });
    });
    await page.goto(`${base}/p/demo?view=focus`);
    const column = page.locator('[data-focus-column="next"]');
    const ids = (scope = page) => scope.locator('[data-focus-column="next"] article').evaluateAll((els) => els.map((e) => e.dataset.keyboardBeadId).join(','));
    await page.locator('[data-keyboard-bead-id="alice-p1"]').waitFor();
    assert.equal(await ids(), 'alice-p1');
    await column.getByText('1 · ready · P0/P1', { exact: true }).waitFor();

    await page.getByRole('button', { name: 'beta', exact: true }).click();
    assert.equal(await ids(), 'bob-p2', 'each lane is worked out on its own');
    await column.getByText('1 · ready · P2/P3', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'All', exact: true }).click();

    const groupBy = async (name) => {
      await page.getByRole('combobox', { name: 'Group by' }).click();
      await page.getByRole('option', { name, exact: true }).click();
    };
    await groupBy('Assignee');
    const row = (label) => page.getByRole('region', { name: `Assignee: ${label}`, exact: true });
    await row('Alice').waitFor();
    assert.equal(await ids(row('Alice')), 'alice-p1');
    assert.equal(await ids(row('Bob')), 'bob-p2', 'each assignee is worked out on their own');
    await row('Carol').getByText('Only P4 (Backlog) work is ready.').waitFor();
    assert.equal(await row('Dave').count(), 0, 'P4 work alone adds no row');
    await page.getByText('2 next up').waitFor();

    await groupBy('None');
    beads = beads.filter((b) => b.priority === 4);
    await column.getByText('Only P4 (Backlog) work is ready.').waitFor();
    assert.equal(await ids(), '');
    beads = [];
    await column.getByText('Nothing here.').waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS: Focus column hint, lanes, assignee rows, and the P4-only and empty texts');
  } finally { await browser.close(); }
}
