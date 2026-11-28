// Each-phone mode: join a room by code, the host picks games, everyone plays live.
//
// The host's phone runs the game (a Host class from the game's module) and sends
// out state. Every phone, the host's included, shows the game with the module's
// View class and sends taps back as actions.

import { Net, ROOM_CHARS } from "./net.js";
import { RELAY } from "../config.js";
import { LIVE } from "./games.js";
import { h, esc, toast } from "../ui.js";
import { audioCtx, unlockAudio } from "./base.js";

export const PCOL = ["#FF5A4E", "#4D8DFF", "#FFC93C", "#3DDC84", "#FF7AC6", "#FF9F43", "#A77BFF", "#2ED3D3"];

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
      <div class="field"><label class="small muted" for="rl">Live games go through your Cloudflare relay (the same one Whiteboard uses).</label>
      <input id="rl" spellcheck="false" autocomplete="off" value="${esc(relay)}" placeholder="whiteboard-relay.yourname.workers.dev"></div>
    </details>
    <section class="stack">
      <span class="label">${LIVE.length} live games</span>
      <div class="games">${LIVE.map((g, i) => `<div class="game"><span class="no" style="color:${PCOL[i % 8]}">${String(i + 1).padStart(2, "0")}</span><span class="nm">${g.title}<span class="tg">${g.tag}</span></span><span class="ct">${g.min}–${g.max}P</span></div>`).join("")}</div>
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
    full: "That room is full (8 players).",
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
  constructor() { this.crowns = (pubState && pubState.crowns) || {}; this.game = null; this.timer = setInterval(() => this.tick(), 100); }
  stop() { clearInterval(this.timer); this.game && this.game.stop && this.game.stop(); }
  players() { return roster.map((p) => ({ pid: p.pid, name: p.name, color: p.color })); }
  lobby(results) {
    this.game && this.game.stop && this.game.stop();
    this.game = null; this.gid = null; this.lastPub = null;
    net.pub({ scene: results ? "results" : "lobby", crowns: this.crowns, results: results || null });
  }
  start(gid) {
    const def = LIVE.find((g) => g.id === gid);
    const players = this.players();
    if (players.length < def.min) return toast(`${def.title} needs at least ${def.min} players`);
    this.gid = gid;
    const api = {
      players, now: () => net.now(),
      pub: (s) => { this.lastPub = { scene: "game", g: gid, s, players, crowns: this.crowns }; net.pub(this.lastPub); },
      priv: (pid, d) => net.priv(pid, { g: gid, d }),
      end: (winners, note, lines) => {
        winners.forEach((pid) => (this.crowns[pid] = (this.crowns[pid] || 0) + 1));
        this.lobby({ g: gid, winners, note: note || "", lines: lines || [], players });
      },
    };
    this.game = new def.Host(api);
    this.game.start();
  }
  act(from, d, at) {
    if (d && d.sys === "start" && from === me) return this.start(d.g);
    if (d && d.sys === "lobby" && from === me) return this.lobby();
    if (this.game && this.game.act) this.game.act(from, d, at);
  }
  tick() { if (this.game && this.game.tick) this.game.tick(net.now()); }
  rosterChanged() {
    if (this.game && this.game.left) {
      const here = new Set(roster.map((p) => p.pid));
      this.game.left(here);
    }
    if (this.game && this.lastPub) net.pub(this.lastPub);
    if (this.game && this.game.resendPriv) this.game.resendPriv();
    if (!this.game) net.pub({ scene: pubState && pubState.scene === "results" ? "results" : "lobby", crowns: this.crowns, results: pubState && pubState.results });
  }
}

/* ---------- Rendering ---------- */
function teardownView() { if (view && view.destroy) view.destroy(); view = null; viewKey = null; }

function render() {
  if (!net || !app || app.hidden) return;
  const st = pubState;
  if (st && st.scene === "game") return renderGame(st);
  teardownView();
  privState = null;
  const code = net.code, host = roster.find((p) => p.pid === hostPid);
  const crowns = (st && st.crowns) || {};
  const res = st && st.scene === "results" ? st.results : null;
  const resDef = res && LIVE.find((g) => g.id === res.g);
  const nameOf = (pid) => { const p = (res && res.players.find((x) => x.pid === pid)) || roster.find((x) => x.pid === pid); return p ? p.name : "Someone"; };
  app.innerHTML = `
    <div class="top"><button class="back" data-leave>${isHost() ? "← Close room" : "← Leave room"}</button><span class="label">${roster.length} / 8 players</span></div>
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
    <section class="stack">
      <span class="label">Players · crowns</span>
      <div class="board">${roster.map((p) => `
        <div class="brow"><span class="sw" style="background:${PCOL[p.color % 8]}"></span><span class="nm">${esc(p.name)}${p.pid === me ? " (you)" : ""}${p.pid === hostPid ? ' <span class="muted small">host</span>' : ""}</span><span class="sc">${crowns[p.pid] || 0}</span></div>`).join("")}</div>
    </section>
    ${isHost() ? `<section class="stack"><span class="label">Pick a game</span><div class="games">${LIVE.map((g, i) => `
        <button class="game" data-start="${g.id}" ${roster.length < g.min ? "disabled" : ""}><span class="no" style="color:${PCOL[i % 8]}">${String(i + 1).padStart(2, "0")}</span><span class="nm">${g.title}<span class="tg">${g.tag}</span></span><span class="ct">${roster.length < g.min ? "needs " + g.min : g.min + "–" + g.max + "P"}</span></button>`).join("")}</div></section>`
      : `<p class="panel center muted">Waiting for ${esc(host ? host.name : "the host")} to pick a game.</p>`}`;
  app.querySelector("[data-leave]").onclick = () => leave();
  app.querySelector("[data-copy]").onclick = async () => { try { await navigator.clipboard.writeText(shareLink()); toast("Invite link copied"); } catch { toast(shareLink()); } };
  app.querySelectorAll("[data-start]").forEach((b) => (b.onclick = () => { unlockAudio(); net.act({ sys: "start", g: b.dataset.start }); }));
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
    if (endBtn) endBtn.onclick = () => net.act({ sys: "lobby" });
    if (!inGame) { root.innerHTML = `<p class="panel muted center">This game started before you joined. You’ll be in the next one.</p>`; return; }
    view = new def.View(root, {
      me, players: st.players, color: (pid) => PCOL[(st.players.find((p) => p.pid === pid) || { color: 0 }).color % 8],
      name: (pid) => { const p = st.players.find((x) => x.pid === pid); return p ? p.name : "?"; },
      act: (d) => net.act(d), now: () => net.now(), rules: def.rules,
    });
  }
  if (view) view.update(st.s, privState && privState.g === st.g ? privState.d : null);
}

