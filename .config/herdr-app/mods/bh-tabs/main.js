import { View, div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, panes, agents, terminals, focused, run, openOverlay, notify, theme, window, layout, settings, nextCommand } from "herdr";
import { namer } from "./name.js";

// With the focus list showing (bh-focus), an agent settled there isn't news: its done is left out.
// One that works or gets stuck is unsettled there, so only done needs leaving out.
function awake() {
  if (find(layout(), "sidebar-lists")?.active !== "focus") return agents();
  const put = new Set(terminals().filter((k) => k.labels?.settled).map((k) => k.address));
  return agents().filter((a) => !put.has(a.address));
}

// "Needs you", drawn as the agents list and pane headers draw it.
const blockedMark = (t) => div().size(14).flex_none().rounded(4).bg(t.blocked + "26").text_size(11).font_bold().text_color(t.blocked).flex().items_center().justify_center().child("!");
const mark = (t, s) => s === "working" ? svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)
  : s === "blocked" ? blockedMark(t)
  : div().size(7).flex_none().rounded_full().bg(t.done);

// The work area is a stack in the layout: the active tab ("main"), or one agent full size ("agent").
const agentView = () => find(layout(), "view")?.active === "agent";
const switchView = () => run("layout.select", { stack: "view", child: agentView() ? "main" : "agent" });

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

export default class Tabs extends View {
  init(_props, cx) {
    this.pressed = null;
    // `bh-tabs.view` (cmd-shift-a in keys.json) switches between the tabs and the agent view.
    cx.spawn(async (cx) => {
      for (;;) {
        if (await nextCommand() === "view" && find(layout(), "view")) switchView();
        cx.notify();
      }
    });
  }

  // With the sidebar hidden, its toggle also says how the agents are doing, with the sidebar's own marks.
  // Idle agents aren't counted: nothing to look at.
  sidebarToggle(t, stop) {
    const list = awake();
    const counts = ["blocked", "working", "done"].map(s => [s, list.filter(a => a.status === s).length]).filter(([, n]) => n > 0);
    const words = { blocked: "need you", working: "working", done: "done" };
    const summary = counts.map(([s, n]) => `${n} ${words[s]}`).join(" · ");
    return h_flex().id("sidebar-toggle").h(26).px(6).gap(8).flex_none().items_center().rounded(6)
      .text_size(12).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
      .role("button").accessibility_label(summary ? `Show sidebar, ${summary}` : "Show sidebar")
      .on_mouse_down("left", stop).on_click(() => run("layout.toggle", { id: "sidebar" }))
      .child(svg("mods/workspace-chrome/sidebar.svg").size(14).flex_none())
      .children(counts.map(([s, n]) => h_flex().id(`agents-${s}`).gap(4).items_center().child(mark(t, s)).child(div().text_color(t.muted).child(String(n)))));
  }

  // In the agent view tabs mean nothing: the bar names the agent shown instead.
  agentBar(t, title, live) {
    const shown = focused()?.agent;
    const a = agents().find(x => x.address === shown);
    if (!a) return div().id("agent-bar").flex_1().px(8).text_size(13).text_color(t.dim).child("No agent");
    const p = a.program;
    const news = a.status !== "done" || live.some(x => x.address === a.address);
    return h_flex().id("agent-bar").flex_1().min_w(0).h(28).px(8).gap(8).items_center().text_size(13)
      .when(Boolean(p?.icon), el => el.child(p.tint ? svg(p.icon).size(14).text_color(t.muted) : image(p.icon).size(14)))
      .child(div().flex_none().max_w(320).truncate().text_color(t.foreground).child(title(a)))
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(a.space_name ?? ""))
      .when(["working", "blocked", "done"].includes(a.status) && news, el => el.child(mark(t, a.status)));
  }

  // The Issues pane: opened from the rightmost pane of this tab, so it always
  // lands at the far right; a pane already open here is focused instead.
  openIssues(cx) {
    try {
      const ps = panes(), space = spaces().find((s) => s.active), tab = space?.tabs?.find((t) => t.active) ?? space?.tabs?.[0];
      const mine = ps.filter((p) => p.tab === tab?.id);
      if (!mine.length) return;
      const open = mine.find((p) => p.mod === "issues");
      if (open) { run("pane.focus", { pane: open.pane }); return; }
      // The layout's left-to-right order, narrowed to this tab's panes as they
      // show now (the view stack's active child; with none, the whole layout).
      const root = layout(), view = find(root, "view");
      const shown = view?.active ? find(view, view.active) ?? root : root;
      const inOrder = [];
      const walk = (n) => {
        const c = n?.content;
        if (c?.terminal) { const p = ps.find((x) => x.terminal === c.terminal); if (p) inOrder.push(p); }
        else if (c?.mod) { const p = ps.find((x) => x.mod === c.mod); if (p) inOrder.push(p); }
        for (const ch of n?.children ?? []) walk(ch);
      };
      walk(shown);
      const target = inOrder.filter((p) => mine.includes(p)).at(-1) ?? mine.find((p) => p.focused) ?? mine[0];
      // The tab's pane tree isn't in layout() (it's a composition node), so the
      // split's row can't be read: fix it instead. The split makes a row of the
      // target and the new pane, so weights 2:1 put the Issues pane a third of
      // the row. panes() shows the new pane only once the command has landed,
      // and this click's cx dies with the call: retry on the timer's context.
      const known = new Set(mine.map((p) => p.pane));
      run("pane.split", { direction: "right", pane: target.pane, mod: "issues" });
      const size = (tcx, n = 0) => {
        const fresh = panes().find((p) => p.mod === "issues" && !known.has(p.pane));
        if (fresh) {
          run("layout.resize", { id: target.pane, weight: 2 });
          run("layout.resize", { id: fresh.pane, weight: 1 });
          return;
        }
        if (n < 10) tcx.timer.after(50, (t2) => size(t2, n + 1));
      };
      cx.timer.after(50, (tcx) => size(tcx));
    } catch (e) { notify({ title: "Issues ERROR", body: String(e?.stack ?? e?.message ?? e), level: "error" }); }
  }

  render() {
    const t = theme();
    const space = spaces().find(p => p.active);
    const shown = space?.tabs ?? [];
    const live = awake();
    const ps = panes(), title = namer();
    // The agent view keeps the keyboard on its agent, so a split or new tab would land unseen.
    // A new shell or mod pane in this space brings the tabs back, focused; a new agent's (often an agent
    // spawning one) doesn't take the view, the lists show it. Focus moved by keys follows the same split.
    const f = focused();
    const fresh = this.known ? ps.filter(p => !this.known.has(p.pane)) : [];
    this.known = new Set(ps.map(p => p.pane));
    const isAgent = (p) => p.status != null || Boolean(p.program?.agent);
    const here = new Set(spaces().find(s => s.id === f?.space)?.tabs.map(c => c.id) ?? []);
    const moved = f?.pane && this.lastPane && f.pane !== this.lastPane ? ps.find(p => p.pane === f.pane) : null;
    if (f?.pane) this.lastPane = f.pane;
    if (agentView()) {
      const plain = fresh.find(p => here.has(p.tab) && !isAgent(p)) ?? (moved && !isAgent(moved) ? moved : null);
      if (plain) {
        run("layout.select", { stack: "view", child: "main" });
        run("pane.focus", { pane: plain.pane });
      } else if (moved && f.agent !== moved.terminal) run("agent.focus", { terminal: moved.terminal });
    }
    const stop = (_e, cx) => cx.stop_propagation();
    const button = (id, label, action) => div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", stop).on_click(action).child(label);
    const item = (c, i) => {
      // A tab nobody named reads as its lead pane: the agent in it, else the focused one.
      const mine = ps.filter(p => p.tab === c.id);
      const lead = mine.find(p => p.status != null) ?? mine.find(p => p.focused) ?? mine[0];
      const program = lead?.program;
      const name = c.named && (!lead || !isAgent(lead)) ? c.name : lead ? title(lead) : "Terminal";
      return h_flex().id(`tab-${c.id}`).h(28).px(8).gap(8).rounded(6).items_center().flex_none().text_size(13)
        .bg(c.active ? t.selected : t.chrome).text_color(c.active ? t.foreground : t.muted)
        .when(!c.active, el => el.hover(s => s.bg(t.hover)))
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = i; if (e.click_count === 2) run("tab.rename", { id: c.id }); })
        .on_mouse_up("left", () => {
          const from = this.pressed; this.pressed = null;
          if (from !== null && from !== i) run("tab.move", { id: shown[from].id, index: space.tabs.findIndex(x => x.id === c.id) + 1 });
          else run("tab.select", { id: c.id });
        })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
        .when(Boolean(program?.icon), el => el.child(program.tint ? svg(program.icon).size(14).text_color(t.muted) : image(program.icon).size(14)))
        .child(div().max_w(170).truncate().child(c.zoomed ? `${name} Z` : name))
        .when(c.status === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
        .when(c.status === "blocked", el => el.child(blockedMark(t)))
        .when(c.status === "done" && live.some(a => a.tab === c.id && a.status === "done"), el => el.child(div().size(7).flex_none().rounded_full().bg(t.done)))
        .when(c.active, el => el.child(div().id(`close-${c.id}`).text_color(t.dim).on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); run("tab.close", { id: c.id }); }).child(svg("mods/pane/close.svg").size(12))));
    };
    const root = layout(), sidebar = find(root, "sidebar"), w = window();
    // Old saved rails and a dragged-narrow sidebar can be smaller than the window buttons.
    const lightsPadding = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
      ? Math.max(8, (root.traffic_lights[0] + 64) / settings().zoom - (sidebar?.hidden ? 0 : sidebar?.size?.px ?? 0))
      : 8;
    return h_flex().size_full().min_w(0).px(8).pl(lightsPadding).gap(4).items_center().bg(t.chrome)
      .on_mouse_up("left", () => { this.pressed = null; })
      .on_scroll_wheel(e => { if (Math.abs(e.delta.y) >= 1) run(e.delta.y > 0 ? (agentView() ? "agent.prev" : "tab.prev") : (agentView() ? "agent.next" : "tab.next")); })
      .when(Boolean(sidebar?.hidden), el => el.child(this.sidebarToggle(t, stop)))
      .child(agentView() ? this.agentBar(t, title, live)
        : h_flex().id("tab-scroll").flex_1().min_w(0).h_full().items_center().gap(4).overflow_x_scroll().children(shown.map(item)))
      .when(Boolean(find(root, "view")), el => el.child(button("view-toggle", svg(`mods/workspace-chrome/${agentView() ? "layers" : "square"}.svg`).size(14), switchView)
        .role("button").accessibility_label(agentView() ? "Show tabs" : "Show one agent")))
      .child(button("tab-new", svg("mods/workspace-chrome/plus.svg").size(14), () => run("mod.open", { name: "bh-new-menu" })))
      .child(button("issues-pane", svg("mods/bh-tabs/issues.svg").size(14), (_e, cx) => this.openIssues(cx))
        .role("button").accessibility_label("Open GitHub Issues"))
      .when(w?.buttons, el => el.child(button("minimize", w.platform === "windows" ? svg("mods/bh-tabs/win-min.svg").size(16) : "−", () => run("window.minimize")))
        .child(button("maximize", w.platform === "windows" ? svg(`mods/bh-tabs/${w.maximized ? "win-restore" : "win-max"}.svg`).size(16) : "□", () => run("window.maximize")))
        .child(button("close-window", w.platform === "windows" ? svg("mods/bh-tabs/win-close.svg").size(16) : svg("mods/pane/close.svg").size(13), () => run("window.close"))));
  }
}
