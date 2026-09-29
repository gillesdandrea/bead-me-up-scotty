# Data model: what bd stores and what Scotty shows

This page maps the beads (`bd`) data model onto Scotty's screens. For each part
of bd it says whether Scotty shows it, shows it under another name, or ignores
it. Mappings where Scotty's meaning differs from bd's are marked **⚠ Differs**.

Verified against bd 1.3.0 (source: `internal/types/types.go` and the storage
migrations in the beads repo). Code pointers are to this repo.

## How Scotty reads bd

Scotty never opens bd's database directly. It shells out to the `bd` CLI:

- **All views** load every bead with `bd export` (`lib/bd.ts:159`), one JSON
  line per issue, and refresh on file-change pings.
- **The detail drawer** re-reads one bead with `bd show <id> --json`
  (`lib/bd.ts:138`).
- **Writes** go through `bd create`, `bd update`, `bd close`, `bd comment`,
  `bd dep add/remove`, `bd gate create` and `bd label add` (`lib/bd.ts:180-300`).

So Scotty sees exactly what `bd export` emits by default: regular issues
(including gates), with their labels, dependencies and comments. It does not
see memories, infra beads (agents, roles, messages), templates, the ephemeral
wisps plane, or any non-issue table. Every Scotty view is built from that one
export; there is no second data source for bead content.

The demo project uses an in-memory store seeded from sample data
(`lib/demo-store.ts`) and never calls bd.

## Vocabulary: bd term → Scotty term

| bd | Scotty | Notes |
|---|---|---|
| issue | bead | Same thing. bd's own docs use both words. |
| `epic` (issue type) | Epic | Same concept, same name. Epics have their own **Epics** screen. Epics are **not** features: `feature` is a separate type in both bd and Scotty. |
| `feature` (issue type) | Feature | A regular work item, shown on Board and List like a task or bug. |
| `status: open` + not blocked | **Ready** column | ⚠ Differs — see [Ready](#ready-vs-bd-ready). |
| `status: deferred` | **Backlog** column | ⚠ Differs — see [Backlog](#backlog-vs-deferred). |
| `status: in_progress`, `hooked` | **In Progress** column | `hooked` (claimed by an agent's hook) is merged in. |
| `status: blocked`, or open with an open blocker | **Blocked** column | ⚠ Differs — see [Blocked](#blocked). |
| `status: closed` | **Done** column | |
| `status: pinned` | *(no column)* | ⚠ Differs — see [Pinned](#pinned-beads-have-no-column). |
| priority 0–4 | Critical, High, Medium, Low, **Backlog** | ⚠ P4 is labelled "Backlog" (`lib/beads-view.ts:118`), the same word as the deferred column. |
| `parent-child` dependency | Epic / Parent chip; Subtasks section | The chip says "Epic" when the parent is an epic, "Parent" otherwise. |
| `human` label | **Needs You** inbox | Set by `bd human`. |
| gate with `await_type: human` | **Needs You** inbox (approval) | Created by `bd gate create --type human`; approving closes the gate. |
| — | **Archived** | Scotty-only convention: a closed bead with the label `archived`. bd has no archive concept. |
| actor / `created_by` | origin badge (human vs agent) | Classified against the human allowlist in Scotty's config (`lib/attribution.ts`). |

## Issue types

bd 1.3.0 has 12 built-in types plus the internal `event` type.

| Type | In Scotty |
|---|---|
| task, bug, feature, chore, decision, spike, story, milestone | Shown on Board, List, Graph; can be created and filtered. |
| epic | Shown only on **Epics** and **Graph**. Excluded from Board (`components/board/board.tsx:91`), List (`components/list-view.tsx:89`) and the type filter (`components/filter-bar.tsx:78`). |
| gate | Loaded: bd 1.3.0's default export includes gates, although `bd export --help` lists gates under `--all`. Human gates appear in **Needs You**. ⚠ Board and List do not filter gates out, so an open gate also shows as a card in the Ready column, although `bd ready` never lists gates. Cannot be created from the type picker; created through the drawer's gate action. |
| message, molecule, event; custom agent/role/rig types | Not loaded: `bd export` leaves out infra types by default. A molecule or custom-typed row that is exported shows as a card with its raw type name. |

Custom types (`bd config set types.custom …`) are accepted when read, but the
create and edit pickers only offer the nine types in `BEAD_TYPES`
(`lib/schema.ts:21`).

## Statuses

| bd status | bd category | Scotty column | Scotty status label |
|---|---|---|---|
| open | active | Ready, or Blocked if it has an open blocker | Open |
| in_progress | wip | In Progress | In progress |
| hooked | wip | In Progress | Hooked |
| blocked | wip | Blocked (drop target disabled) | Blocked |
| deferred | frozen | Backlog | Deferred |
| closed | done | Done | Closed |
| pinned | frozen | — | Pinned |

Column rules live in `lib/board-columns.ts:20-26`. Custom statuses
(`bd config set status.custom …`) are read but match no column, so they behave
like `pinned`.

### Backlog vs deferred

⚠ **Differs.** bd defines `deferred` as "deliberately put on ice for later".
bd's normal state for work nobody has started is `open`. Scotty uses `deferred`
as its Backlog: "Add to backlog" in the create dialog runs `bd create` then
`bd update -s deferred` (`lib/bd.ts:197`).

Consequences:

- bd agents calling `bd ready` never pick up backlog beads, even
  high-priority ones.
- A bead deferred with a date (`bd defer --until` / `defer_until`) is flipped
  back to `open` by bd when that date passes, so it leaves Scotty's Backlog on
  its own.
- "Backlog" also names priority P4, so a P2 bead in the Backlog column and a
  P4 bead in the Ready column are both "backlog" in different senses.

### Ready vs `bd ready`

⚠ **Differs.** Scotty's Ready column holds every `open` bead that it does not
consider blocked. `bd ready` is stricter. It also excludes:

- beads whose `defer_until` is in the future (Scotty never reads `defer_until`);
- children of a parent that is deferred into the future;
- gates, molecules and infra types (Scotty shows open gates in Ready);
- beads bd considers blocked but Scotty does not (next section).

### Blocked

⚠ **Differs.** bd stores computed blocking in an `is_blocked` column that
`bd export` does not emit, so Scotty recomputes it (`lib/beads-view.ts:165`,
`:183`). A bead is Blocked in Scotty when its status is `blocked`, or its status
is `open` and it has a `blocks`, `conditional-blocks` or `waits-for` dependency
on a bead that is not closed. The two computations disagree in four cases:

| Case | bd | Scotty |
|---|---|---|
| Blocker is `pinned` | not blocking | blocking |
| `waits-for` | blocks while the spawner has open children | blocks while the spawner itself is open |
| Parent is blocked (`parent-child`) | child is blocked too | child is not blocked; `parent-child` is ignored on purpose so a child isn't listed as blocked by its own epic |
| `in_progress` bead with an open blocker | not relevant to ready | stays in In Progress, never shown as blocked |

### Pinned beads have no column

⚠ **Differs.** bd uses `pinned` for persistent context beads that are not work
items. Scotty has no column for them, so a pinned bead is invisible on the
Board. It still appears in List, Graph, search and the command palette.

## Fields on an issue

"Shown" means visible in the UI. "Edit" means Scotty can change it.

| bd field | Shown | Edit | Where |
|---|---|---|---|
| `id` | yes | — | cards, drawer, copyable |
| `title` | yes | yes | everywhere |
| `description` | yes | yes | drawer; Markdown, with images as attachments. `- [ ]` checklists count as progress (`lib/beads-view.ts:51`). |
| `design` | yes | no | drawer "Design" section, when non-empty |
| `acceptance_criteria` | yes | no | drawer "Acceptance criteria" section, when non-empty |
| `notes` | yes | no | drawer "Notes" section, when non-empty |
| `status` | yes | yes | columns, drawer; drag between columns |
| `priority` | yes | yes | chip; labels above |
| `issue_type` | yes | yes | icon, drawer |
| `assignee` | yes | yes | avatar, drawer |
| `labels` | yes | yes | chips; `archived` and `human` are treated as state |
| `dependencies` | yes | yes | drawer "Dependencies"; Graph |
| `comments` | yes | add only | drawer "Comments" |
| `created_by`, `created_at` | yes | — | drawer footer, origin badge |
| `updated_at` | yes | — | drawer footer, "updated" sort |
| `closed_at` | yes | — | drawer footer, Done column |
| `close_reason` | yes | when closing | drawer; bd's placeholder "Closed" is hidden (`lib/beads-view.ts:78`) |
| `started_at` | no | — | used only for cycle-time numbers in Insights |
| `await_type` (gates) | no | — | used only to detect human gates |
| `parent` | — | yes | not emitted by `bd export`; Scotty derives the parent from the `parent-child` edge (`lib/beads-view.ts:205`) |
| `owner` | no | no | parsed, never displayed |
| `spec_id` | no | no | |
| `estimated_minutes` | no | no | |
| `due_at` | no | no | |
| `defer_until` | no | no | also ignored for Ready; see above |
| `external_ref`, `source_system` | no | no | |
| `metadata` | no | no | arbitrary JSON |
| lease fields (`lease_expires_at`, `heartbeat_at`, …) | no | no | |
| compaction fields | no | no | |
| gate fields other than `await_type` (`await_id`, `timeout`, `waiters`) | no | no | |
| molecule/formula fields (`mol_type`, `work_type`, `bonded_from`, `source_formula`, …) | no | no | |
| `ephemeral`, `storage_class`, `wisp_type`, `pinned`, `is_template` | no | no | |

## Dependency types

bd has 19 built-in dependency types. The direction is always
"`issue_id` depends on `depends_on_id`", so for `parent-child` the child holds
the edge that points at its parent.

| bd type | In Scotty |
|---|---|
| `blocks`, `conditional-blocks`, `waits-for` | Shown, editable, counted as blocking (with the differences above). |
| `parent-child` | Shown as hierarchy (Epic/Parent chip, Subtasks, Epics progress), not as a blocker. |
| `related`, `relates-to`, `discovered-from`, `duplicates`, `supersedes`, `caused-by`, `validates`, `tracks` | Shown and editable in the drawer. |
| `replies-to`, `authored-by`, `assigned-to`, `approved-by`, `attests`, `until`, `delegated-from` | Read and shown with their raw name, but cannot be added from Scotty (`lib/schema.ts:34`). |

## Epics

In bd an epic is an issue of type `epic`. Its children are linked by
`parent-child` edges, and `bd create --parent <epic>` also gives them
hierarchical ids (`bd-a3f8.1`, `bd-a3f8.2`). bd has no parent column.

In Scotty:

- **Epics screen** lists every `epic` bead with its children and progress
  (closed children / all children, `lib/beads-view.ts:233`). This matches
  `bd epic close-eligible`, which also requires every child to be `closed`.
- **Board and List** hide epics themselves. Their children appear as normal
  cards with an Epic chip.
- **Graph** groups beads under their epic.
- Any bead can be a parent. When the parent is not an epic the chip reads
  "Parent" and does not link to the Epics screen.

## Data bd stores that Scotty never reads

| bd data | Where bd keeps it |
|---|---|
| Memories (`bd remember`) | `config` table, `kv.memory.*` keys; exported only with `--include-memories` |
| Other key/value data (`bd kv`) and settings | `config` table |
| Audit events (created, claimed, status changed, …) | `events` table, local to the clone |
| Provenance log (`bd provenance`: cut, claim, commit, land, …) | `provenance_events` table |
| Wisps: ephemeral beads, heartbeats, patrol reports | `wisps` and `wisp_*` tables, local to the clone |
| Infra beads: agents, roles, messages | wisps plane |
| Templates / protos | issue rows with `is_template` |
| Leases on claimed work | `leases` table |
| Pre-compaction text (`bd restore`) | `compaction_snapshots` table |
| Custom statuses and types | `custom_statuses`, `custom_types` tables |
| Federation peers, routes | `federation_peers`, `routes` tables |
| Version history (`bd history`, `bd diff`) | Dolt commits |

One exception: the **Activity** feed and parts of **Insights** read
`.beads/interactions.jsonl` (`lib/interactions.ts:41`). bd writes that file
only when its audit logging is enabled. Creations and comments always come from
the beads themselves; when the log is empty, status changes are approximated
from bead timestamps (`lib/interactions.ts:107`).

## Data Scotty stores itself

None of this is written to bd.

| Data | Where | Shown in |
|---|---|---|
| Project list (name, path, added/opened dates) | `~/.config/bead-me-up-scotty/config.json` (`$XDG_CONFIG_HOME` respected), `projects` | Launcher, project switcher |
| Manual card order per project and column | same file, `orders` | Board and List in "manual" sort |
| Human actor and human allowlist | same file, `humanActor`, `humanAllowlist` | origin badges, Needs You |
| Gamification on/off | same file, `gamification` | Achievements |
| Theme per project | browser `localStorage` | whole UI |
| WIP limits | browser `localStorage` (`bmus.wipLimits`) | Insights |
| Recent beads in the command palette | browser `localStorage` (`bmus.palette.recentBeads`) | command palette |
| Drawer and dialog widths, read-only banner state | browser `localStorage` | drawer, create dialog, banner |
| Attachments (images pasted into descriptions) | `<repo>/.beads/attachments/` as plain files, linked from the Markdown; not in bd's database | drawer |

Achievements, levels and Insights charts are computed on each load from the
beads and the interaction log. They are not stored.
