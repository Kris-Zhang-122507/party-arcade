// Each-phone mode: join a room by code, the host picks games, everyone plays live.
//
// The host's phone runs the game (a Host class from the game's module) and sends
// out state. Every phone, the host's included, shows the game with the module's
// View class and sends taps back as actions.

import { Net, ROOM_CHARS } from "./net.js?v=202611291325";
import { RELAY } from "../config.js?v=202611291325";
import { LIVE } from "./games.js?v=202611291325";
import { h, esc, toast, confirmBox } from "../ui.js?v=202611291325";
import { audioCtx, unlockAudio } from "./base.js?v=202611291325";

export const PCOL = ["#FF5A4E", "#4D8DFF", "#FFC93C", "#3DDC84", "#FF7AC6", "#FF9F43", "#A77BFF", "#2ED3D3", "#B9E86A"];

let net = null, roster = [], hostPid = null, me = null;
let pubState = null, privState = null;
let view = null, viewKey = null;
let hostCtl = null;     // runs only on the host's phone
let opts = null, app = null;

const isHost = () => !!(net && net.isHost);

export function mountOnline(appEl, o) {
  app = appEl; opts = o;
  if (net) return render();
  joinScreen();
}

function savedName() { try { return localStorage.getItem("pa-name") || ""; } catch { return ""; } }

/* The relay address: from a ?relay= link, then this phone's saved one, then config.js. */
function relayAddr() {
  const q = new URLSearchParams(location.search).get("relay");
  if (q) { try { localStorage.setItem("pa-relay", q); } catch {} return q; }
  try { return localStorage.getItem("pa-relay") || RELAY; } catch { return RELAY; }
}
const tidy = (r) => String(r || "").trim().replace(/^[a-z]+:\/\//i, "").replace(/\/.*$/, "");

function joinScreen(prefill) {
  teardownView();
  const relay = tidy(relayAddr());
  app.innerHTML = `
    ${opts.brand()}
    <section class="stack"><span class="label">Play on</span>${opts.modeSeg()}</section>
    <div class="field"><label class="label" for="nm">Your name</label><input id="nm" maxlength="16" autocomplete="nickname" value="${esc(savedName())}" placeholder="Name"></div>
    <div class="field"><label class="label" for="cd">Room code</label><input id="cd" class="code" maxlength="7" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(prefill || codeFromHash())}" placeholder="ABC123"></div>
    <button class="btn primary wide" data-join>Join room</button>
    <div class="row"><span style="flex:1;height:1px;background:var(--line)"></span><span class="muted small">or</span><span style="flex:1;height:1px;background:var(--line)"></span></div>
    <button class="btn wide" data-create>Create a new room</button>
    <details class="panel" ${relay ? "" : "open"}><summary class="label">Relay ${relay ? "· " + esc(relay) : "· not set up"}</summary>
      <div class="field"><label class="small muted" for="rl">Live games go through the Party Arcade relay on Cloudflare.</label>
      <input id="rl" spellcheck="false" autocomplete="off" value="${esc(relay)}" placeholder="party-arcade-relay.yourname.workers.dev"></div>
    </details>
    <section class="stack">
      <span class="label">${LIVE.length} live games</span>
      <div class="games">${LIVE.map((g, i) => `<div class="game"><span class="no" style="color:${PCOL[i % 9]}">${String(i + 1).padStart(2, "0")}</span><span class="nm">${g.title}<span class="tg">${g.tag}</span></span><span class="ct">${g.min}–${g.max}P</span></div>`).join("")}</div>
    </section>
    <p class="muted small">Everyone needs internet for this mode. One person creates a room and the others join with the code.</p>`;
  app.querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => opts.onMode(b.dataset.mode)));
  const name = () => { const v = app.querySelector("#nm").value.trim(); if (!v) { toast("Type your name first"); return null; } try { localStorage.setItem("pa-name", v); } catch {} return v; };
  const getRelay = () => {
    const r = tidy(app.querySelector("#rl").value);
    if (!r) { app.querySelector("details").open = true; toast("Add the relay address first"); return null; }
    try { localStorage.setItem("pa-relay", r); } catch {}
    return r;
  };
  app.querySelector("[data-join]").onclick = () => {
    const n = name(); if (!n) return;
    const c = app.querySelector("#cd").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!new RegExp(`^[${ROOM_CHARS}]{6}$`).test(c)) return toast("Room codes are 6 letters and numbers");
    const r = getRelay(); if (!r) return;
    connect({ code: c, name: n, relay: r, host: false });
  };
  app.querySelector("[data-create]").onclick = () => {
    const n = name(); if (!n) return;
    const r = getRelay(); if (!r) return;
    const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) => ROOM_CHARS[x % ROOM_CHARS.length]).join("");
    connect({ code, name: n, relay: r, host: true });
  };
}

function codeFromHash() { const m = location.hash.match(/^#room-([A-Za-z0-9]{6})$/); return m ? m[1].toUpperCase() : ""; }

function connect(o) {
  if (net) net.close();
  net = new Net(o);
  me = net.pid; pubState = null; privState = null; roster = []; hostPid = null;
  try { history.replaceState(null, "", location.pathname + location.search + "#room-" + o.code); } catch {}
  app.innerHTML = `<section class="panel"><p class="muted">${o.host ? "Opening room" : "Joining"} ${esc(o.code)}…</p><button class="btn" data-cancel>Cancel</button></section>`;
  app.querySelector("[data-cancel]").onclick = () => leave();
  const msgs = {
    "no-room": "There’s no room with that code. Check it with the host.",
    ended: "The host closed the room.",
    full: "That room is full (9 players).",
    "bad-relay": "Couldn’t reach the relay. Check the relay address and your internet.",
  };
  net.on("status", (s) => {
    if (msgs[s]) { toast(msgs[s]); leave(s === "no-room" ? o.code : ""); }
    else if (s === "reconnecting") toast("Connection dropped. Reconnecting…");
  });
  net.on("roster", (m) => {
    roster = m.players; hostPid = m.host; me = m.you;
    if (net.isHost && !hostCtl) becomeHost();
    if (hostCtl) hostCtl.rosterChanged();
    render();
  });
  net.on("pub", (m) => { pubState = m.d; render(); });
  net.on("priv", (m) => { privState = m.d; render(); });
  net.on("act", (m) => hostCtl && hostCtl.act(m.from, m.d, m.at));
}

function leave(prefill) {
  if (net) net.close();
  net = null; hostCtl && hostCtl.stop(); hostCtl = null; roster = []; pubState = null;
  try { history.replaceState(null, "", location.pathname + location.search); } catch {}
  joinScreen(prefill);
}

function shareLink() {
  const base = location.origin + location.pathname;
  const r = tidy(net.relay);
  return base + (r && r !== tidy(RELAY) ? "?relay=" + encodeURIComponent(r) : "") + "#room-" + net.code;
}

/* ---------- Host controller ---------- */
function becomeHost() {
  hostCtl = new HostController();
  hostCtl.lobby();
}

class HostController {
  constructor() {
    this.crowns = {}; this.wins = {}; this.played = 0; this.order = [];
    this.game = null; this.timer = setInterval(() => this.tick(), 100);
  }
  stop() { clearInterval(this.timer); this.game && this.game.stop && this.game.stop(); }
  // Seating order: join order, unless the host has moved people around.
  syncOrder() {
    const here = roster.map((p) => p.pid);
    this.order = this.order.filter((p) => here.includes(p));
    here.forEach((p) => { if (!this.order.includes(p)) this.order.push(p); });
  }
  players() { this.syncOrder(); return this.order.map((pid) => roster.find((p) => p.pid === pid)).filter(Boolean).map((p) => ({ pid: p.pid, name: p.name, color: p.color })); }
  stats() { this.syncOrder(); return { crowns: this.crowns, wins: this.wins, played: this.played, order: this.order }; }
  lobby(results) {
    this.game && this.game.stop && this.game.stop();
    this.game = null; this.gid = null; this.lastPub = null; this.pending = null;
    this.results = results || null;
    net.pub({ scene: results ? "results" : "lobby", ...this.stats(), results: this.results });
  }
  propose(gid) {
    const def = LIVE.find((g) => g.id === gid);
    if (!def) return;
    if (roster.length < def.min) return toast(`${def.title} needs at least ${def.min} players`);
    this.pending = gid; this.ready = new Set();
    this.sendReady();
  }
  sendReady() { net.pub({ scene: "ready", g: this.pending, ready: [...this.ready], ...this.stats() }); }
  launch() {
    const gid = this.pending, def = LIVE.find((g) => g.id === gid);
    const players = this.players();
    if (players.length < def.min) return toast(`${def.title} needs at least ${def.min} players`);
    this.pending = null; this.gid = gid;
    const api = {
      players, now: () => net.now(),
      pub: (s) => { this.lastPub = { scene: "game", g: gid, s, players, ...this.stats() }; net.pub(this.lastPub); },
      priv: (pid, d) => net.priv(pid, { g: gid, d }),
      end: (winners, note, lines) => {
        this.played++;
        winners.forEach((pid) => { this.crowns[pid] = (this.crowns[pid] || 0) + 1; (this.wins[pid] = this.wins[pid] || []).push(def.title); });
        this.lobby({ g: gid, winners, note: note || "", lines: lines || [], players });
      },
    };
    this.game = new def.Host(api);
    this.game.start();
  }
  act(from, d, at) {
    if (d && d.sys) {
      const host = from === me;
      if (d.sys === "start" && host) return this.propose(d.g);
      if (d.sys === "lobby" && host) return this.lobby();
      if (d.sys === "go" && host && this.pending) return this.launch();
      if (d.sys === "ready" && this.pending) {
        d.on ? this.ready.add(from) : this.ready.delete(from);
        if (roster.every((p) => this.ready.has(p.pid))) return this.launch();
        return this.sendReady();
      }
      if (d.sys === "seat" && host && !this.game) {
        this.syncOrder();
        const i = this.order.indexOf(d.pid), j = i + (d.d > 0 ? 1 : -1);
        if (i >= 0 && j >= 0 && j < this.order.length) { [this.order[i], this.order[j]] = [this.order[j], this.order[i]]; }
        return this.pending ? this.sendReady() : net.pub({ scene: this.results ? "results" : "lobby", ...this.stats(), results: this.results });
      }
      return;
    }
    if (this.game && this.game.act) this.game.act(from, d, at);
  }
  tick() { if (this.game && this.game.tick) this.game.tick(net.now()); }
  rosterChanged() {
    if (this.game && this.game.left) this.game.left(new Set(roster.map((p) => p.pid)));
    if (this.game && this.lastPub) { this.lastPub = { ...this.lastPub, ...this.stats() }; net.pub(this.lastPub); }
    if (this.game && this.game.resendPriv) this.game.resendPriv();
    if (this.pending) {
      [...this.ready].forEach((p) => { if (!roster.some((x) => x.pid === p)) this.ready.delete(p); });
      if (roster.length && roster.every((p) => this.ready.has(p.pid))) return this.launch();
      return this.sendReady();
    }
    if (!this.game) net.pub({ scene: this.results ? "results" : "lobby", ...this.stats(), results: this.results });
  }
}

/* ---------- Rendering ---------- */
function teardownView() { if (view && view.destroy) view.destroy(); view = null; viewKey = null; }

const colorOf = (pid) => { const p = roster.find((x) => x.pid === pid); return PCOL[(p ? p.color : 0) % 9]; };
const nameOfRoster = (pid) => { const p = roster.find((x) => x.pid === pid); return p ? p.name : "Someone"; };

function leaderboard(st, highlight = []) {
  const crowns = st.crowns || {}, wins = st.wins || {};
  const rows = roster.slice().sort((a, b) => (crowns[b.pid] || 0) - (crowns[a.pid] || 0) || a.name.localeCompare(b.name));
  let place = 0, last = null;
  return `<div class="board">${rows.map((p, i) => {
    const c = crowns[p.pid] || 0; if (c !== last) { place = i + 1; last = c; }
    const w = (wins[p.pid] || []).slice(-3).join(", ");
    return `<div class="brow ${highlight.includes(p.pid) ? "win" : ""}" style="grid-template-columns:22px 10px 1fr auto">
      <span class="muted" style="font-family:var(--display);font-weight:700">${c ? place : "–"}</span><span class="sw" style="background:${PCOL[p.color % 9]}"></span>
      <span class="nm">${esc(p.name)}${p.pid === me ? " (you)" : ""}${w ? `<span class="tg muted small" style="display:block;font-weight:400">${esc(w)}</span>` : ""}</span>
      <span class="sc">${c}<span class="muted small" style="font-family:var(--body);font-weight:500"> ${c === 1 ? "crown" : "crowns"}</span></span></div>`;
  }).join("")}</div>`;
}

function seating(st) {
  const order = (st.order || roster.map((p) => p.pid)).filter((pid) => roster.some((p) => p.pid === pid));
  return `<div class="stack">${order.map((pid, i) => `<div class="seat-row"><span class="pos">${i + 1}</span><span class="sw" style="background:${colorOf(pid)}"></span>
    <span>${esc(nameOfRoster(pid))}${pid === me ? " (you)" : ""}${pid === hostPid ? ' <span class="muted small">host</span>' : ""}</span>
    ${isHost() ? `<span class="mv"><button data-seat="${pid}" data-d="-1" aria-label="Move ${esc(nameOfRoster(pid))} up" ${i === 0 ? "disabled" : ""}>↑</button><button data-seat="${pid}" data-d="1" aria-label="Move ${esc(nameOfRoster(pid))} down" ${i === order.length - 1 ? "disabled" : ""}>↓</button></span>` : "<span></span>"}</div>`).join("")}</div>`;
}

function bindCommon() {
  const lv = app.querySelector("[data-leave]");
  if (lv) lv.onclick = async () => {
    const ok = isHost()
      ? await confirmBox("Close the room?", "Everyone gets sent back to the start and the leaderboard is lost.", "Close room")
      : await confirmBox("Leave the room?", "You can join again with the same code.", "Leave");
    if (ok) leave();
  };
  app.querySelectorAll("[data-seat]").forEach((b) => (b.onclick = () => net.act({ sys: "seat", pid: b.dataset.seat, d: +b.dataset.d })));
}

function render() {
  if (!net || !app || app.hidden) return;
  const st = pubState;
  if (st && st.scene === "game") return renderGame(st);
  teardownView();
  privState = null;
  if (st && st.scene === "ready") return renderReady(st);
  const code = net.code, host = roster.find((p) => p.pid === hostPid);
  const res = st && st.scene === "results" ? st.results : null;
  const resDef = res && LIVE.find((g) => g.id === res.g);
  const nameOf = (pid) => { const p = (res && res.players.find((x) => x.pid === pid)) || roster.find((x) => x.pid === pid); return p ? p.name : "Someone"; };
  app.innerHTML = `
    <div class="top"><button class="back" data-leave>${isHost() ? "← Close room" : "← Leave room"}</button><span class="label">Room ${esc(code)} · ${roster.length}/9</span></div>
    ${res ? `<section class="panel"><span class="kicker">${resDef ? resDef.title : "Game"} · result</span>
      <h2 class="title">${res.winners.length ? esc(res.winners.map(nameOf).join(" + ")) + (res.winners.length > 1 ? " win" : " wins") : "No winner"}</h2>
      ${res.note ? `<p class="muted">${esc(res.note)}</p>` : ""}
      ${res.lines && res.lines.length ? `<div class="stack small">${res.lines.map((l) => `<div class="row between"><span>${esc(l[0])}</span><b>${esc(l[1])}</b></div>`).join("")}</div>` : ""}
    </section>` : ""}
    <section class="stack center">
      <span class="label">Room code</span>
      <div class="big-code">${esc(code)}</div>
      <p class="muted small">Friends open this site, tap Each phone and type the code, or send them the link.</p>
      <button class="btn" data-copy>Copy invite link</button>
    </section>
    ${st ? `<section class="stack"><div class="row between"><span class="label">Leaderboard</span><span class="muted small">${st.played || 0} ${st.played === 1 ? "game" : "games"} played</span></div>${leaderboard(st, res ? res.winners : [])}</section>` : ""}
    ${isHost() ? `<section class="stack"><span class="label">Pick a game</span><div class="games">${LIVE.map((g, i) => `
        <button class="game" data-start="${g.id}" ${roster.length < g.min ? "disabled" : ""}><span class="no" style="color:${PCOL[i % 9]}">${String(i + 1).padStart(2, "0")}</span><span class="nm">${g.title}<span class="tg">${g.tag}</span></span><span class="ct">${roster.length < g.min ? "needs " + g.min : g.min + "–" + g.max + "P"}</span></button>`).join("")}</div></section>`
      : `<p class="panel center muted">Waiting for ${esc(host ? host.name : "the host")} to pick a game.</p>`}
    ${st ? `<section class="stack"><span class="label">Seating · sit in this order, clockwise</span>${seating(st)}<p class="muted small">Hot Potato passes the bomb to the people next to you in this order.${isHost() ? " Use the arrows to match how you’re sitting." : ""}</p></section>` : ""}`;
  bindCommon();
  app.querySelector("[data-copy]").onclick = async () => { try { await navigator.clipboard.writeText(shareLink()); toast("Invite link copied"); } catch { toast(shareLink()); } };
  app.querySelectorAll("[data-start]").forEach((b) => (b.onclick = () => { unlockAudio(); net.act({ sys: "start", g: b.dataset.start }); }));
}

function renderReady(st) {
  const def = LIVE.find((g) => g.id === st.g);
  const ready = new Set(st.ready), mine = ready.has(me);
  const waiting = roster.filter((p) => !ready.has(p.pid));
  app.innerHTML = `
    <div class="top"><button class="back" data-leave>${isHost() ? "← Close room" : "← Leave room"}</button><span class="label">${ready.size} / ${roster.length} ready</span></div>
    <section class="stack"><span class="kicker">Up next</span><h2 class="title">${def.title}</h2><p class="muted">${def.tag}</p></section>
    <section class="panel"><span class="label">How to play</span><ol class="rules">${def.rules.map((r) => `<li>${esc(r)}</li>`).join("")}</ol></section>
    <button class="btn ${mine ? "" : "primary"} wide" data-ready style="min-height:64px">${mine ? "Ready ✓ · tap to undo" : "I’m ready"}</button>
    <div class="board">${roster.map((p) => `<div class="brow"><span class="sw" style="background:${PCOL[p.color % 9]}"></span><span class="nm">${esc(p.name)}${p.pid === me ? " (you)" : ""}</span>
      <span class="ready-tick" style="color:${ready.has(p.pid) ? "#3DDC84" : "var(--muted)"}">${ready.has(p.pid) ? "READY" : "…"}</span></div>`).join("")}</div>
    ${isHost() ? `<div class="grid" style="grid-template-columns:1fr 1fr"><button class="btn" data-cancel>Pick another game</button><button class="btn" data-go>Start now${waiting.length ? ` (${waiting.length} not ready)` : ""}</button></div>`
      : `<p class="muted small center">The game starts when everyone’s ready.</p>`}`;
  bindCommon();
  app.querySelector("[data-ready]").onclick = () => { unlockAudio(); net.act({ sys: "ready", on: !mine }); };
  const go = app.querySelector("[data-go]"); if (go) go.onclick = () => net.act({ sys: "go" });
  const cancel = app.querySelector("[data-cancel]"); if (cancel) cancel.onclick = () => net.act({ sys: "lobby" });
}

function renderGame(st) {
  const def = LIVE.find((g) => g.id === st.g);
  if (!def) return;
  const inGame = st.players.some((p) => p.pid === me);
  const key = st.g + "|" + st.players.map((p) => p.pid).join(",");
  if (viewKey !== key) {
    teardownView();
    viewKey = key;
    app.innerHTML = `
      <div class="top"><span class="kicker">${def.title}</span>${isHost() ? `<button class="back" data-end>End game</button>` : ""}</div>
      <div class="live" data-root></div>
      <details class="panel"><summary class="label">How to play</summary><ol class="rules">${def.rules.map((r) => `<li>${esc(r)}</li>`).join("")}</ol></details>`;
    const root = app.querySelector("[data-root]");
    const endBtn = app.querySelector("[data-end]");
    if (endBtn) endBtn.onclick = async () => { if (await confirmBox("End this game?", "Nobody gets a crown for it.", "End game")) net.act({ sys: "lobby" }); };
    if (!inGame) { root.innerHTML = `<p class="panel muted center">This game started before you joined. You’ll be in the next one.</p>`; return; }
    view = new def.View(root, {
      me, players: st.players, color: (pid) => PCOL[(st.players.find((p) => p.pid === pid) || { color: 0 }).color % 9],
      name: (pid) => { const p = st.players.find((x) => x.pid === pid); return p ? p.name : "?"; },
      act: (d) => net.act(d), now: () => net.now(), rules: def.rules,
    });
  }
  if (view) view.update(st.s, privState && privState.g === st.g ? privState.d : null);
}
