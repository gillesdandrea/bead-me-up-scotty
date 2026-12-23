// Graph Type filter and search. Project API requests are intercepted; this
// test never edits a real Beads store.
//   SCOTTY_TEST_URL=http://127.0.0.1:3000 node scripts/test-graph-filter.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.SCOTTY_TEST_URL;
assert.ok(base, "Set SCOTTY_TEST_URL to an isolated app server");
const dep = (target, type = "parent-child") => ({ depends_on_id: target, type });
const bead = (id, title, extra = {}) => ({
  id, title, issue_type: "task", status: "open", priority: 2,
  created_at: "2026-09-01T00:00:00Z", updated_at: "2026-09-01T00:00:00Z",
  labels: [], dependencies: [], ...extra,
});
const beads = [
  bead("e1", "Payments", { issue_type: "epic" }),
  bead("e2", "Refunds", { issue_type: "epic", dependencies: [dep("e1")] }),
  bead("t1", "Refund form", { dependencies: [dep("e2")] }),
  bead("s1", "Rounding error", { issue_type: "bug", dependencies: [dep("t1")] }),
  bead("e3", "Search", { issue_type: "epic" }),
  bead("b1", "Stale index", { issue_type: "bug", dependencies: [dep("e3"), dep("t2", "blocks")] }),
  bead("t2", "Rebuild index", { status: "in_progress" }),
  bead("b2", "Loose bug", { issue_type: "bug" }),
  bead("old", "Rounding archive", { issue_type: "bug", labels: ["archived"] }),
];
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/p/demo/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    assert.equal(route.request().method(), "GET", "filtering must not write");
    if (path.endsWith("/beads/stream")) return route.abort();
    if (path.endsWith("/beads")) {
      return route.fulfill({ json: { beads, meta: {
        kind: "demo", humanActor: "reviewer", humanAllowlist: ["reviewer"], pollIntervalMs: 300000,
      } } });
    }
    return route.fulfill({ json: beads.find((b) => path.endsWith(`/beads/${b.id}`)) ?? {} });
  });
  const shows = async (expected, why) => {
    const wanted = JSON.stringify([...expected].sort());
    const ids = () => JSON.stringify([...document.querySelectorAll(".react-flow__node")].map((n) => n.dataset.id).sort());
    await page.waitForFunction(`(${ids})() === ${JSON.stringify(wanted)}`).catch(async () => {
      assert.equal(await page.evaluate(ids), wanted, why);
    });
  };
  const search = page.locator("input[data-search]");
  // Escape does nothing until the open menu has the focus, and a closing menu
  // keeps its options in the page: wait for both, or the next step races it.
  const closeMenu = async () => {
    await page.waitForFunction(() => document.activeElement?.closest('[role="menu"]'));
    await page.keyboard.press("Escape");
    await page.getByRole("menuitemcheckbox").first().waitFor({ state: "detached" });
  };
  // An option's accessible name ends with its bead count.
  const counts = async (expected, why) => {
    // The focused search box widens over the Type button, so leave it first.
    await search.blur();
    await page.getByRole("button", { name: /^Type/ }).click();
    for (const [type, count] of Object.entries(expected)) {
      await page.getByRole("menuitemcheckbox", { name: `${type} ${count}`, exact: true }).waitFor()
        .catch(() => assert.fail(`${why}: ${type} should count ${count}`));
    }
    await closeMenu();
  };
  const pickScope = async (name) => {
    await page.getByRole("combobox", { name: "Graph scope", exact: true }).click();
    await page.getByRole("option", { name }).click();
  };
  const params = () => new URL(page.url()).searchParams;
  const live = page.getByRole("checkbox", { name: "Live dependencies only" });
  const all = beads.filter((b) => b.id !== "old").map((b) => b.id);

  await page.goto(`${base}/p/demo?view=graph&status=open`);
  await shows(all, "the graph ignores Board facets it has no control for");
  await counts({ Task: 2, Bug: 3, Chore: 0 }, "archived beads and Board facets don't count");

  await page.getByRole("button", { name: /^Type/ }).click();
  assert.equal(await page.getByRole("menuitemcheckbox", { name: /^Epic/ }).count(), 0);
  await page.getByRole("menuitemcheckbox", { name: "Bug 3", exact: true }).click();
  await closeMenu();
  await shows(["e1", "e2", "e3", "s1", "b1", "b2"], "a type keeps its beads and every epic");
  assert.equal(params().get("type"), "bug");
  assert.equal(params().get("status"), "open", "other facets stay in the URL");
  await page.getByText("2 hidden by filter").waitFor();

  await live.check();
  await shows(["e1", "e2", "e3", "s1", "b1"], "a bead whose live link is to a hidden type stays");
  await counts({ Task: 2, Bug: 2 }, "live-only narrows the counts, the selection itself doesn't");
  await live.uncheck();

  const spotlight = page.getByRole("checkbox", { name: "Spotlight dependencies" });
  await spotlight.check();
  await page.locator('.react-flow__node[data-id="b1"]').click();
  await page.getByText("1 upstream · 0 downstream · 1 hidden by filter", { exact: true }).waitFor();
  await spotlight.uncheck();

  await search.fill("rounding");
  await shows(["s1", "e1", "e2"], "a match keeps the epics above it, through a hidden parent");
  await counts({ Task: 0, Bug: 1 }, "search narrows the counts");
  await page.goBack();
  await shows(["e1", "e2", "e3", "s1", "b1", "b2"], "Back undoes the search");
  await page.goBack();
  await shows(all, "Back undoes the type");

  await search.fill("search");
  await shows(["e3"], "an epic can be found by name, without its children");
  await pickScope(/^e1 /);
  await shows(["e1"], "the scoped epic always stays");
  await search.fill("");
  await counts({ Task: 1, Bug: 1 }, "the epic scope narrows the counts");
  await pickScope("All beads");

  await search.fill("index");
  await shows(["b1", "t2", "e3"]);
  await page.locator('.react-flow__node[data-id="t2"]').click();
  await page.getByTitle("Close", { exact: true }).click();
  await shows(["b1", "t2", "e3"], "opening a bead keeps the filter");

  await page.getByRole("button", { name: "List", exact: true }).click();
  await page.getByRole("heading", { name: "List", exact: true }).waitFor();
  assert.equal(await search.inputValue(), "index", "List shares the search");
  await page.goBack();

  await search.fill("no such bead");
  await page.getByText("No beads to show").waitFor();
  await page.getByRole("button", { name: "Show all beads", exact: true }).click();
  await shows(all, "the empty graph offers a way back");
  assert.equal(params().get("status"), "open");
  assert.equal(params().get("q"), null);

  await search.click();
  await page.keyboard.type("rounding error");
  assert.equal(await search.inputValue(), "rounding error", "fast typing keeps every keystroke");
  await shows(["s1", "e1", "e2"]);
  assert.deepEqual(errors, []);
  console.log("PASS: type keeps epics, search keeps matches and their epics, live-only order, type counts, Spotlight past hidden beads, shared URL state, Back, scope and empty-graph recovery");
} finally {
  await browser.close();
}
