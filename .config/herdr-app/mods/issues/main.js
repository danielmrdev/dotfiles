import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { spaces, panes, focused, exec, hc, run, layout, theme, openOverlay, closeOverlay, notify, props, appHome, shared, setShared } from "herdr";
import * as fs from "fs/promises";
import { Viewer, FIELDS, copyMenu, labelChip, ago } from "./viewer.js";
import { icons, icon } from "./icons.js";

// Where the focused pane is, as the Changes panel finds it. A focused mod pane
// (this one, as a split) has no folder of its own: it keeps the last one.
function location(last) {
  const space = spaces().find((s) => s.active), f = focused();
  const pane = f?.pane ? panes().find(p => p.pane === f.pane) : null;
  if (pane && !pane.terminal && last) return last;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder, on };
}

const FULL = 300;                 // open issues fetched when a repo has no cache yet
const CLOSED = 100;               // and the most recently closed ones
const SYNC = 30000;               // how often the changes since the last sync are fetched
const RESYNC = 6 * 3600 * 1000;   // a full fetch now and then catches what search misses (deleted, transferred)
const MENTIONS = 8;
const VERSION = 3;                // a cache from another version starts with a full fetch
const folder = () => `${appHome()}/data/issues`;
const file = (repo) => `${folder()}/repo-${repo.replace("/", "__")}.json`;

// GitHub's own state colors, the same in every theme so they read as GitHub's.
const GITHUB = { open: "#238636", done: "#8957e5", skipped: "#6e7681", link: "#4493f8", blocked: "#f85149" };

// GitHub's own sort orders.
const SORTS = {
  newest: { label: "Newest", by: (a, b) => b.number - a.number },
  oldest: { label: "Oldest", by: (a, b) => a.number - b.number },
  updated: { label: "Recently updated", by: (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) },
  stale: { label: "Least recently updated", by: (a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt) },
  comments: { label: "Most commented", by: (a, b) => b.comments.length - a.comments.length || b.number - a.number },
};
const sort = () => SORTS[shared("issues.sort")] ? shared("issues.sort") : "newest";

// #123, and links to this repo's issues and pull requests: the lowest line on
// screen (the newest) first, each line read left to right.
function mentions(text, repo) {
  const found = [], pattern = new RegExp(`(?:^|[^\\w&/#])#(\\d{1,5})(?![\\w-])|github\\.com/${repo.replace(/\./g, "\\.")}/(?:issues|pull)/(\\d+)`, "g");
  for (const line of text.split("\n").reverse()) {
    for (const m of line.matchAll(pattern)) {
      const n = Number(m[1] ?? m[2]);
      if (!found.includes(n)) found.push(n);
    }
  }
  return found;
}

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// As one of the side panels beside Files and Changes, or as a split pane opened
// from the tab bar's Issues button, only the one shown works. A split pane's
// tree isn't in the layout (its tab is one composition node), so a copy knows
// its own space and tab from when it opened, and only works while those are
// the ones shown — with two copies open, the hidden one stops polling instead
// of syncing the shown space's repo. Nothing open counts as hidden.
function hidden(panel) {
  const root = layout(), body = find(root, "panel-body");
  if (body?.children?.some((c) => c.content?.mod === "issues"))
    return find(root, "panel")?.hidden || find(body, body.active)?.content?.mod !== "issues";
  const mine = panes().filter((p) => p.mod === "issues");
  if (mine.length === 1) {
    panel.myTab = mine[0].tab;
    panel.mySpace = spaces().find((s) => (s.tabs ?? []).some((t) => t.id === mine[0].tab))?.id ?? panel.mySpace;
  }
  const space = spaces().find((s) => s.active), tab = space?.tabs?.find((t) => t.active) ?? space?.tabs?.[0];
  return space?.id !== panel.mySpace || tab?.id !== panel.myTab;
}

function remembered(key) {
  try { return JSON.parse(localStorage.getItem(key) ?? "{}"); } catch { return {}; }
}

function validRepo(value) {
  return typeof value === "string" && /^(?:[\w.-]+\/)?[\w.-]+\/[\w.-]+$/.test(value);
}

function validLogin(value) {
  return typeof value === "string" && /^[\w-]+(?:\[[\w-]+\])?$/.test(value);
}

function matchingLine(output, valid) {
  const lines = String(output ?? "").split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (valid(line)) return line;
  }
  return null;
}

// The repo's GitHub Project (v2) status per issue — "Blocked" and friends live
// there, not on the issues. One GraphQL call per sync once the project is
// known; silently skipped when it can't be read (the token needs the
// read:project scope) or the repo has no project. Items beyond 100 are missed.
const PROJECT_DISCOVER = `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { projectsV2(first: 1) { nodes { number } } } }`;
const PROJECT_ITEMS = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    projectV2(number: $number) {
      items(first: 100) {
        nodes {
          content { ... on Issue { number } }
          fieldValues(first: 20) { nodes {
            ... on ProjectV2ItemFieldSingleSelectValue {
              name
              field { ... on ProjectV2FieldCommon { name } }
            }
          } }
        }
      }
    }
  }
}`;

async function projectStatuses(repo, store, on) {
  const [owner, name] = repo.split("/");
  if (!store.project) {
    const d = await exec("gh", ["api", "graphql", "-F", `owner=${owner}`, "-F", `name=${name}`, "-f", `query=${PROJECT_DISCOVER}`], { on });
    if (d.code !== 0) throw new Error(d.stderr);
    store.project = JSON.parse(d.stdout)?.data?.repository?.projectsV2?.nodes?.[0]?.number ?? null;
    if (!store.project) return false;
  }
  const r = await exec("gh", ["api", "graphql", "-F", `owner=${owner}`, "-F", `name=${name}`, "-F", `number=${store.project}`, "-f", `query=${PROJECT_ITEMS}`], { on });
  if (r.code !== 0) throw new Error(r.stderr);
  const items = JSON.parse(r.stdout)?.data?.repository?.projectV2?.items?.nodes ?? [];
  const statuses = {};
  for (const item of items) {
    const number = item.content?.number, fields = item.fieldValues?.nodes ?? [];
    const status = fields.find((f) => f?.field?.name?.toLowerCase() === "status")?.name;
    if (number && status) statuses[number] = status;
  }
  if (Object.keys(statuses).length) { store.statuses = statuses; return true; }
  return false;
}

// Open issues blocked by another open issue (GitHub's blocked-by/blocking
// relationships): one batched GraphQL per sync, then "Blocked" follows the
// relationships — a blocker closing clears it on the next sync. Owns the
// Blocked entries of the statuses map, so stale ones fall away with it.
const DEPENDENCIES = `query($owner: String!, $name: String!, $cursor: String) {
  repository(owner: $owner, name: $name) {
    issues(first: 100, after: $cursor, states: [OPEN]) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number
        blockedBy(first: 10) { nodes { state } }
      }
    }
  }
}`;

async function dependencies(repo, store, on) {
  const [owner, name] = repo.split("/"), blocked = {};
  let cursor = null;
  for (let page = 0; page < 10; page++) {
    const args = ["api", "graphql", "-F", `owner=${owner}`, "-F", `name=${name}`, "-f", `query=${DEPENDENCIES}`];
    if (cursor) args.push("-F", `cursor=${cursor}`);
    const r = await exec("gh", args, { on });
    if (r.code !== 0) throw new Error(r.stderr);
    const list = JSON.parse(r.stdout)?.data?.repository?.issues ?? {};
    for (const node of list.nodes ?? []) {
      if ((node.blockedBy?.nodes ?? []).some((x) => x?.state === "OPEN")) blocked[node.number] = true;
    }
    if (!list.pageInfo?.hasNextPage) break;
    cursor = list.pageInfo.endCursor;
  }
  const statuses = { ...(store.statuses ?? {}) };
  for (const n of Object.keys(store.blocked ?? {})) if (statuses[n] === "Blocked") delete statuses[n];
  for (const n of Object.keys(blocked)) statuses[n] = "Blocked";
  const changed = Object.keys(blocked).length !== Object.keys(store.blocked ?? {}).length
    || Object.keys(blocked).some((n) => !store.blocked?.[n]) || Object.keys(statuses).length !== Object.keys(store.statuses ?? {}).length;
  store.blocked = blocked;
  store.statuses = statuses;
  return changed;
}

function upsert(store, issues) {
  const changed = new Set(issues.map((i) => i.number));
  store.issues = [...store.issues.filter((i) => !changed.has(i.number)), ...issues];
  for (const i of issues) store.known[i.number] = { number: i.number, title: i.title, state: i.state };
}

async function save(repo, store) {
  await fs.mkdir(folder(), { recursive: true });
  await fs.writeFile(file(repo), JSON.stringify(store));
}

// The panel; its Issues button beside the tab bar's Files and Changes (props
// { button: true }); or one issue, the sort menu or the copy menu, as an overlay of the panel.
export default class Issues extends View {
  init(_props, cx) {
    const { issue, overlay, sortMenu, copyMenu: copying, button } = props() ?? {};
    if (issue) { this.viewer = new Viewer(issue, overlay, cx); return; }
    if (sortMenu) { this.menu = overlay; return; }
    if (copying) { this.copying = { ...copying, overlay }; return; }
    if (button) {
      // The tab bar restores each space's panel only if it's one of these.
      const panels = shared("workspace.panels") ?? ["files", "changes"];
      if (!panels.includes("issues")) setShared("workspace.panels", [...panels, "issues"]);
      this.button = true;
      cx.spawn(async (cx) => { await icons(); this.icons = true; cx.notify(); });
      return;
    }
    this.overlay = overlay ?? null;
    // Which space and tab this pane was opened in: only the copy the window
    // shows works (see hidden()); the others idle. A pane restored at start
    // inits on whatever space was shown then, so hidden() adopts a single
    // copy's real place when it can.
    const shown = spaces().find((s) => s.active);
    this.mySpace = shown?.id ?? null;
    this.myTab = shown?.tabs?.find((t) => t.active)?.id ?? shown?.tabs?.[0]?.id ?? null;
    // Per repo: its open and recently closed issues in full, what other numbers are, and when they were synced.
    this.stores = {}; this.repos = remembered("repos"); this.logins = remembered("logins");
    this.spaceRepos = remembered("spaces"); this.repo = null;
    this.query = ""; this.state = "OPEN"; this.mine = false; this.mentioned = []; this.changedAt = shared("issues.changed")?.at;
    this.input = InputState.new({ placeholder: "Filter issues" });
    this.input.on("change", (_e, cx) => { this.query = this.input.value(); cx.notify(); });
    this.input.on("focus", (_e, cx) => { this.typing = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.typing = false; cx.notify(); });
    cx.spawn(async (cx) => { await icons(); this.icons = true; cx.notify(); });
    this.refresh(cx);
    cx.timer.every(SYNC, (cx) => { if (!hidden(this)) this.refresh(cx); });
  }

  toolbar(t) {
    const root = layout(), panel = find(root, "panel"), on = panel && !panel.hidden && find(root, "panel-body")?.active === "issues";
    return h_flex().size_full().pr(10).items_center().justify_end().bg(t.chrome).border_b(1).border_color(t.border)
      .child(h_flex().id("panel-issues").h(26).px(8).gap(5).flex_none().items_center().rounded(6)
        .text_size(12).bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted)
        .hover((s) => s.bg(t.hover)).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click(() => {
          if (on) run("layout.hide", { id: "panel" });
          else { run("layout.select", { stack: "panel-body", child: "issues" }); run("layout.show", { id: "panel" }); }
        })
        .child(div().size(14).when(this.icons, (e) => e.child(svg(icon("issue")).size(14)))).child("Issues"));
  }

  where() { return (this.last = location(this.last)); }

  context() { return JSON.stringify([this.where(), focused()?.space]); }

  // gh resolves the repo from the folder's remotes; a hit is kept per folder.
  async repoFor(cwd, on) {
    const id = JSON.stringify([cwd, on]);
    if (!validRepo(this.repos[id])) {
      if (this.repos[id] !== undefined) {
        delete this.repos[id];
        localStorage.setItem("repos", JSON.stringify(this.repos));
      }
      const r = await exec("gh", ["repo", "view", "--json", "nameWithOwner", "-q", ".nameWithOwner"], { cwd, on });
      const repo = r.code === 0 ? matchingLine(r.stdout, validRepo) : null;
      if (repo) { this.repos[id] = repo; localStorage.setItem("repos", JSON.stringify(this.repos)); }
    }
    return validRepo(this.repos[id]) ? this.repos[id] : null;
  }

  async login(on) {
    const id = on ?? "";
    if (!validLogin(this.logins[id])) {
      if (this.logins[id] !== undefined) {
        delete this.logins[id];
        localStorage.setItem("logins", JSON.stringify(this.logins));
      }
      const r = await exec("gh", ["api", "user", "-q", ".login"], { on });
      const login = r.code === 0 ? matchingLine(r.stdout, validLogin) : null;
      if (login) { this.logins[id] = login; localStorage.setItem("logins", JSON.stringify(this.logins)); }
    }
    return validLogin(this.logins[id]) ? this.logins[id] : null;
  }

  async store(repo) {
    if (!this.stores[repo]) {
      const saved = await fs.readFile(file(repo), "utf8").then(JSON.parse).catch(() => null);
      this.stores[repo] ??= saved ?? { issues: [], known: {}, synced: 0, full: 0 };
    }
    return this.stores[repo];
  }

  // Everything open plus the latest closed the first time (and every few hours);
  // after that only what changed since the last sync, in either state.
  async pull(repo, store, on) {
    const started = Date.now(), full = store.version !== VERSION || started - store.full > RESYNC;
    const list = async (args) => {
      const r = await exec("gh", ["issue", "list", "-R", repo, ...args, "--json", FIELDS], { on });
      if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
      return JSON.parse(r.stdout);
    };
    let got;
    if (full) {
      got = [...await list(["--state", "open", "--limit", String(FULL)]), ...await list(["--state", "closed", "--limit", String(CLOSED)])];
      store.issues = []; store.full = started; store.version = VERSION;
    } else {
      const since = new Date(store.synced - 120000).toISOString().slice(0, 19) + "Z";
      got = await list(["--state", "all", "--limit", "200", "--search", `updated:>=${since}`]);
    }
    upsert(store, got);
    store.synced = started;
    // Nothing came back: nothing changed. Skip the write (the store's own
    // synced keeps the window right in memory; the next reload widens it once).
    if (full || got.length > 0) await save(repo, store);
    // The Project's Status field ("Blocked"…) rides along once per sync; a
    // token without the read:project scope just skips it, without an error.
    if (full || store.project) {
      if (await projectStatuses(repo, store, on).catch(() => false)) await save(repo, store).catch(() => null);
    }
    // Blocked-by relationships decide the Blocked pill; they're cheap enough
    // to follow every sync, so a blocker closing clears it within half a minute.
    if (await dependencies(repo, store, on).catch(() => false)) await save(repo, store).catch(() => null);
    return full || got.length > 0;
  }

  // Each space shows the repo its own terminals were last in: a folder outside
  // any GitHub repo (home, say) keeps it, and a space never in one shows none.
  pick(found, space, on) {
    if (validRepo(found)) { this.spaceRepos[space] = { repo: found, on }; localStorage.setItem("spaces", JSON.stringify(this.spaceRepos)); }
    const saved = this.spaceRepos[space];
    if (saved && !validRepo(saved.repo)) {
      delete this.spaceRepos[space];
      localStorage.setItem("spaces", JSON.stringify(this.spaceRepos));
    }
    const choice = validRepo(saved?.repo) ? saved : this.guess(space);
    if ((choice?.repo ?? null) !== this.repo) { this.repo = choice?.repo ?? null; this.mentioned = []; }
    this.repoOn = choice?.on ?? null;
  }

  // A space not seen yet: any of its terminals in a folder whose repo is known.
  guess(space) {
    const s = spaces().find((x) => x.id === space), tabs = new Set(s?.tabs.map((tab) => tab.id) ?? []), on = s?.machine ?? null;
    for (const p of panes()) {
      const repo = tabs.has(p.tab) && p.cwd ? this.repos[JSON.stringify([p.cwd, on])] : null;
      if (validRepo(repo)) return { repo, on };
    }
    return null;
  }

  refresh(cx, force) {
    const { cwd, on } = this.where(), context = this.context(), space = focused()?.space;
    if (context !== this.ctx) {
      // A folder seen before shows its repo's cached issues at once.
      this.ctx = context; this.error = null;
      this.pick(cwd ? this.repos[JSON.stringify([cwd, on])] : null, space, on);
    }
    if (this.syncing) { this.again = true; return; }
    // A failed sync waits longer each time, so gh being down or unreachable
    // costs one attempt per backoff, not one per timer tick. Opening the panel
    // or the Refresh button tries now.
    if (!force && Date.now() < (this.nextTry ?? 0)) return;
    this.syncing = true;
    cx.spawn(async (cx) => {
      try {
        const found = cwd ? await this.repoFor(cwd, on) : null;
        if (this.context() !== context) return;
        this.pick(found, space, on);
        const repo = this.repo;
        if (!repo) return;
        const store = await this.store(repo);
        cx.notify();
        this.me = await this.login(this.repoOn);
        if (await this.pull(repo, store, this.repoOn)) cx.notify();
        if (this.context() === context) {
          this.error = null; this.retries = 0; this.nextTry = 0;
          if (this.repo === repo && store.known) await this.lookup(repo, store, this.repoOn, cx);
          // The scan reads the terminal: no 3-second timer for it, because
          // reading while the person types stalls their keys. It runs once per
          // sync instead, and again when the panel or the context changes.
          if (this.context() === context) this.scan(cx);
        }
      } catch (e) {
        if (this.context() === context) {
          this.error = String(e?.message ?? e);
          this.retries = Math.min((this.retries ?? 0) + 1, 5);
          this.nextTry = Date.now() + SYNC * 2 ** this.retries;
        }
      }
      finally {
        this.syncing = false; cx.notify();
        if (this.again) { this.again = false; this.refresh(cx, force); }
      }
    });
  }

  // The dialog changed an issue: fetch just that one, so the list shows it now.
  changed({ repo, number, on }, cx) {
    const store = this.stores[repo];
    if (!store) return;
    cx.spawn(async (cx) => {
      const r = await exec("gh", ["issue", "view", String(number), "-R", repo, "--json", FIELDS], { on }).catch(() => null);
      if (r?.code !== 0) return;
      upsert(store, [JSON.parse(r.stdout)]);
      await save(repo, store).catch(() => null);
      cx.notify();
    });
  }

  // Issue numbers the scan saw in the terminal and the cache doesn't know yet,
  // per repo. Drained a couple per sync: each gh call costs about a second,
  // and a burst of them while the person types stalls the whole app (the
  // upstream mod's issue #7). The list shows what the cache knows meanwhile.
  async lookup(repo, store, on, cx) {
    const queue = this.pending?.[repo];
    if (!queue?.length) return;
    for (const n of queue.splice(0, 2)) {
      const v = await exec("gh", ["issue", "view", String(n), "-R", repo, "--json", "number,title,state"], { on }).catch(() => null);
      store.known[n] = v?.code === 0 ? JSON.parse(v.stdout) : null;
    }
    await save(repo, store).catch(() => null);
    cx.notify();
  }

  // The focused terminal's screen and recent history, for the issues it mentions.
  // A focused mod pane has no terminal: the last one stays. Runs on change —
  // the panel shown, the context moved, a sync finished — never on a timer:
  // reading while the person types stalls their keys (upstream #7).
  scan(cx) {
    const terminal = (this.terminal = focused()?.terminal ?? this.terminal), repo = this.repo, store = this.stores[repo];
    // A remote terminal (machine/t1) isn't read: reading it every few seconds,
    // and the gh lookups that follow, made typing in it lag.
    if (terminal?.includes("/")) {
      if (this.mentioned.length) { this.mentioned = []; cx.notify(); }
      return;
    }
    if (this.scanning || !terminal || !store) return;
    this.scanning = true;
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["read", terminal, "--lines", "300"]);
        if (r.code !== 0 || repo !== this.repo) return;
        const numbers = mentions(r.stdout, repo).filter((n) => store.known[n] !== null);
        // Unknown numbers wait for the next sync's lookup: no gh calls here,
        // so typing in the terminal stays smooth while it's read every few seconds.
        const unknown = numbers.filter((n) => !(n in store.known)).slice(0, MENTIONS);
        if (unknown.length) {
          const queue = (this.pending ??= {})[repo] ??= [];
          for (const n of unknown) if (!queue.includes(n)) queue.push(n);
          if (queue.length > 24) queue.splice(0, queue.length - 24);
        }
        if (repo !== this.repo) return;
        const mentioned = numbers.map((n) => store.known[n]).filter(Boolean).slice(0, MENTIONS);
        if (JSON.stringify(mentioned) !== JSON.stringify(this.mentioned)) { this.mentioned = mentioned; cx.notify(); }
      } catch { /* the terminal closed, or gh is missing: try again next time */ }
      finally { this.scanning = false; }
    });
  }

  issues() { return this.stores[this.repo]?.issues ?? []; }

  // The dialog gets the issue in full when the list has it, so it shows at once.
  open(number) {
    const data = this.issues().find((i) => i.number === number) ?? null;
    openOverlay({ mod: "issues", kind: "dialog", width: 0.86, height: 0.9, props: { issue: { repo: this.repo, number, on: this.repoOn ?? null, data, me: this.me } } });
  }

  shown() {
    const q = this.query.trim().toLowerCase();
    return this.issues().filter((i) => i.state === this.state
      && (!this.mine || i.assignees.some((a) => a.login === this.me))
      && (!q || `#${i.number} ${i.title}`.toLowerCase().includes(q))).sort(SORTS[sort()].by);
  }

  // One issue: the number and its title, its labels beside them, then the
  // state, the author, when it was opened, and its milestone below.
  row(i, t, where = "issue") {
    const closed = i.state && i.state !== "OPEN";
    // The Project's Status ("Blocked", …), or a `blocked` label where the
    // project can't be read (the token lacks the read:project scope).
    const status = this.stores[this.repo]?.statuses?.[i.number]
      ?? ((i.labels ?? []).some((l) => l.name.toLowerCase() === "blocked") ? "Blocked" : null);
    const state = () => div().size(12).flex_none().when(this.icons, (e) => e.child(closed
      ? svg(icon(i.stateReason === "NOT_PLANNED" ? "skipped" : "done")).size(12)
        .text_color(i.stateReason === "NOT_PLANNED" ? GITHUB.skipped : GITHUB.done)
      : svg(icon("issue")).size(12).text_color(GITHUB.open)));
    return v_flex().id(`${where}-${i.number}`).flex_none().px(10).py(6).gap(3).rounded(7).cursor_pointer()
      .hover((s) => s.bg(t.hover)).on_click(() => this.open(i.number))
      .on_mouse_down("right", () => copyMenu({ repo: this.repo, number: i.number, title: i.title, url: i.url }, "pointer"))
      .child(h_flex().gap(8).items_start()
        .child(div().flex_none().w(40).text_color(closed ? t.ansi5 : t.dim).child(`#${i.number}`))
        .child(div().flex_1().min_w(0).text_color(closed && where !== "issue" ? t.muted : t.foreground).child(i.title))
        .when((i.labels ?? []).length > 0, (e) => e.children(
          i.labels.filter((l) => l.name.toLowerCase() !== "blocked").slice(0, 3).map((l) => labelChip(l, t)))))
      .child(h_flex().pl(48).gap(6).items_center().text_size(11)
        .child(state())
        .when(Boolean(status), (e) => e.child(h_flex().h(16).px(5).gap(3).flex_none().items_center().rounded(8).border_1()
          .border_color(status === "Blocked" ? GITHUB.blocked + "66" : t.border)
          .text_color(status === "Blocked" ? GITHUB.blocked : t.muted)
          .when(status === "Blocked", (el) => el.child(svg(icon("skipped")).size(9)))
          .child(status)))
        .when(Boolean(i.author?.login), (e) => e.child(div().truncate().max_w(110).underline().text_color(t.muted).child(i.author.login)))
        .child(div().flex_none().text_color(t.dim).child(`opened ${ago(i.createdAt)}`))
        .when(Boolean(i.milestone?.title), (e) => e.child(h_flex().gap(3).items_center().min_w(0).text_color(t.dim)
          .child(svg(icon("milestone")).size(10))
          .child(div().truncate().child(i.milestone.title)))));
  }

  heading(label, t) {
    return div().flex_none().px(10).pt(8).pb(4).text_size(11).font_semibold().text_color(t.dim).child(label);
  }

  segment(id, label, on, t, onClick) {
    return div().id(id).h(24).px(9).flex().items_center().rounded(6).text_size(12).cursor_pointer()
      .bg(on ? t.selected : t.background).text_color(on ? t.foreground : t.muted).when(on, (e) => e.font_semibold())
      .hover((s) => s.bg(on ? t.selected : t.hover)).on_click(onClick).child(label);
  }

  sortMenu(t) {
    const current = sort();
    return v_flex().id("issues-sort").size_full().p(6).gap(1).bg(t.popover).text_color(t.foreground).text_size(12)
      .child(div().px(8).pt(4).pb(6).text_size(11).font_semibold().text_color(t.dim).child("Sort by"))
      .children(Object.entries(SORTS).map(([key, s]) => h_flex().id(`sort-${key}`).h(28).px(8).gap(8).items_center().rounded(6).cursor_pointer()
        .hover((e) => e.bg(t.hover)).on_click(() => { setShared("issues.sort", key); closeOverlay(this.menu); })
        .child(div().w(14).text_color(t.accent).child(key === current ? "✓" : "")).child(s.label)));
  }

  copyMenu(t) {
    const { url, ref, number, title, overlay } = this.copying;
    const items = [["Copy link", url], ["Copy reference", ref], ["Copy number", number], ["Copy number and title", title]].filter(([, text]) => text);
    return v_flex().id("issues-copy").size_full().p(6).gap(1).bg(t.popover).text_color(t.foreground).text_size(12)
      .children(items.map(([label, text], n) => v_flex().id(`copy-${n}`).px(8).py(6).rounded(6).cursor_pointer().hover((e) => e.bg(t.hover))
        .on_click((_e, cx) => { cx.write_to_clipboard(text); notify({ title: "Copied", body: text, level: "success", timeout: 2500 }); closeOverlay(overlay); })
        .child(div().font_semibold().child(label))
        .child(div().text_size(11).text_color(t.muted).truncate().child(text))));
  }

  render(cx) {
    if (this.viewer) return this.viewer.render(cx);
    const t = theme();
    if (this.menu) return this.sortMenu(t);
    if (this.copying) return this.copyMenu(t);
    if (this.button) return this.toolbar(t);
    const away = hidden(this);
    if (this.away && !away) { this.refresh(cx, true); this.scan(cx); }
    this.away = away;
    if (!away && this.context() !== this.ctx) { this.refresh(cx, true); this.scan(cx); }
    const changed = shared("issues.changed");
    if (changed?.at && changed.at !== this.changedAt) { this.changedAt = changed.at; this.changed(changed, cx); }

    const all = this.issues(), list = this.shown(), cached = Boolean(this.stores[this.repo]?.synced);
    const open = all.filter((i) => i.state === "OPEN").length, closed = all.length - open;
    const empty = this.error || (!cached ? "Loading issues…"
      : this.query.trim() ? "No issues match"
      : this.mine ? `No ${this.state === "OPEN" ? "open" : "closed"} issues assigned to you`
      : `No ${this.state === "OPEN" ? "open" : "closed"} issues`);
    const panel = v_flex().id("issues").size_full().min_h(0).rounded(10).overflow_hidden().bg(t.background).border_1().border_color(t.border).text_color(t.foreground).text_size(13);
    // Nothing to show until a terminal in a GitHub repo has had focus once.
    if (!this.repo) return panel.child(v_flex().flex_1().items_center().justify_center().gap(10).px(36)
      .child(div().size(28).when(this.icons, (e) => e.child(svg(icon("issue")).size(28).text_color(t.dim))))
      .child(div().font_semibold().text_color(t.muted).child(this.syncing ? "Looking for a repository…" : "No repository yet"))
      .child(div().text_size(12).text_color(t.dim).text_center().child("Focus a terminal inside a GitHub repository and its issues show up here.")));
    return panel
      .child(h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().size(14).flex_none().when(this.icons, (e) => e.child(svg(icon("issue")).size(14).text_color(t.ansi2))))
        .child(div().font_semibold().child("Issues"))
        .child(div().flex_1().min_w(0).text_size(11).text_color(t.dim).text_right().truncate().child(this.repo ?? ""))
        .child(h_flex().id("issues-refresh").h(26).px(8).gap(5).flex_none().items_center().rounded(7).border_1().border_color(t.border).text_size(12).text_color(t.muted)
          .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => { this.refresh(cx, true); cx.notify(); })
          .child(this.syncing
            ? svg("mods/workspace-chrome/spinner.svg").size(12).text_color(t.working).spin(900)
            : div().size(12).when(this.icons, (e) => e.child(svg(icon("refresh")).size(12))))
          .child(this.syncing ? "Syncing" : "Refresh")))
        .when(Boolean(this.overlay), (e) => e.child(h_flex().id("issues-close").size(26).flex_none().items_center().justify_center().rounded(7).border_1().border_color(t.border).text_color(t.muted)
          .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(() => closeOverlay(this.overlay))
          .child(div().size(12).when(this.icons, (el) => el.child(svg(icon("close")).size(12))))))
      .child(v_flex().flex_none().p(8).gap(6).border_b(1).border_color(t.border)
        .child(h_flex().gap(6).items_center()
          .child(div().id("issues-filter").flex_1().min_w(0).h(28).px(9).flex().items_center().rounded(7).border_1().border_color(this.typing ? t.accent : t.border).cursor_text()
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(this.input).h_full().text_size(12).text_color(t.foreground)))
          .child(h_flex().id("issues-sort-button").h(28).px(9).gap(4).flex_none().items_center().rounded(7).border_1().border_color(t.border).text_size(12).text_color(t.muted)
            .cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
            .on_click(() => openOverlay({ mod: "issues", kind: "popup", width: 210, height: 196, props: { sortMenu: true } }))
            .child(SORTS[sort()].label.replace(/ updated$/, "")).child(div().text_size(9).child("▼"))))
        .child(h_flex().gap(6).items_center()
          .child(h_flex().flex_none().p(2).gap(2).rounded(8).border_1().border_color(t.border)
            .child(this.segment("state-open", cached ? `Open ${open >= FULL ? `${FULL}+` : open}` : "Open", this.state === "OPEN", t, (_e, cx) => { this.state = "OPEN"; cx.notify(); }))
            .child(this.segment("state-closed", cached ? `Closed ${closed}` : "Closed", this.state === "CLOSED", t, (_e, cx) => { this.state = "CLOSED"; cx.notify(); })))
          .child(div().flex_1())
          .child(h_flex().flex_none().p(2).gap(2).rounded(8).border_1().border_color(t.border)
            .child(this.segment("filter-all", "All", !this.mine, t, (_e, cx) => { this.mine = false; cx.notify(); }))
            .child(this.segment("filter-mine", "Mine", this.mine, t, (_e, cx) => { this.mine = true; cx.notify(); })))))
      .child(v_flex().id("issues-list").flex_1().min_h(0).overflow_y_scrollbar().p(6).gap(1)
        .when(Boolean(this.error) && list.length > 0, (e) => e.child(div().px(10).py(4).text_size(11).text_color(t.ansi1).child(this.error)))
        .when(this.mentioned.length > 0, (e) => e.child(this.heading("In this terminal", t))
          .children(this.mentioned.map((i) => this.row(i, t, "mentioned")))
          .child(this.heading(`${this.state === "OPEN" ? "Open" : "Closed"} issues${this.mine ? " assigned to you" : ""}`, t)))
        .children(list.map((i) => this.row(i, t)))
        .when(!list.length, (e) => e.child(div().px(16).py(28).text_size(12).text_center().text_color(this.error ? t.ansi1 : t.dim).child(empty))));
  }
}
