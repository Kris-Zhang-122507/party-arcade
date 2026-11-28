import { Engine, COLORS, NAMES } from "./local/engine.js";
import { REFLEX } from "./local/reflex.js";
import { ARCADE } from "./local/arcade.js";
import { LUCK } from "./local/luck.js";
import { mountOnline } from "./online/online.js";
import { h, esc, toast, confirmBox } from "./ui.js";

const LOCAL = [...REFLEX.filter((g) => g.cat === "Reflex"), ...ARCADE, ...LUCK, ...REFLEX.filter((g) => g.cat !== "Reflex")];
const CAT_COLOR = { Reflex: "var(--p0)", Arcade: "var(--p1)", Luck: "var(--p3)" };
const CROWNS_TO_WIN = 5;

const app = document.getElementById("app");
const engine = new Engine(document.getElementById("stage"));

const prefs = load("pa-prefs") || { mode: "one", n: 4, tab: "All" };
function load(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }
function save() { try { localStorage.setItem("pa-prefs", JSON.stringify(prefs)); } catch {} }

let party = null;

// Tonight's leaderboard for one-phone games, kept on this phone.
const tonight = load("pa-tonight") || { wins: [0, 0, 0, 0], games: 0 };
function saveTonight() { try { localStorage.setItem("pa-tonight", JSON.stringify(tonight)); } catch {} }
function record(winners) {
  tonight.games++;
  if (winners.length && winners.length < prefs.n) winners.forEach((s) => tonight.wins[s]++);
  saveTonight();
}
function tonightBoard(highlight = []) {
  const seats = [...Array(prefs.n).keys()].sort((a, b) => tonight.wins[b] - tonight.wins[a]);
  return `<section class="stack"><div class="row between"><span class="label">Tonight’s leaderboard</span><span class="muted small">${tonight.games} ${tonight.games === 1 ? "game" : "games"}</span></div>
    <div class="board">${seats.map((s) => `<div class="brow ${highlight.includes(s) ? "win" : ""}"><span class="sw" style="background:${COLORS[s]}"></span><span class="nm">${NAMES[s]}</span><span class="sc">${tonight.wins[s]}<span class="muted small" style="font-family:var(--body);font-weight:500"> ${tonight.wins[s] === 1 ? "win" : "wins"}</span></span></div>`).join("")}</div></section>`;
}

function show(html) { app.hidden = false; app.innerHTML = html; window.scrollTo(0, 0); }

/* ---------- Home ---------- */
function home() {
  if (prefs.mode === "each") { app.hidden = false; return mountOnline(app, { modeSeg, onMode: setMode, brand }); }
  const tabs = ["All", "Reflex", "Arcade", "Luck"];
  const list = LOCAL.filter((g) => prefs.tab === "All" || g.cat === prefs.tab);
  show(`
    ${brand()}
    <section class="stack">
      <span class="label">Play on</span>
      ${modeSeg()}
    </section>
    <section class="stack">
      <span class="label">Players</span>
      <div class="seg">${[2, 3, 4].map((n) => `<button class="big" data-n="${n}" aria-pressed="${prefs.n === n}">${n}P</button>`).join("")}</div>
    </section>
    <button class="hero-btn" data-party>
      <span><b>Party mode</b><small>Random games · first to ${CROWNS_TO_WIN} crowns</small></span>
      <span class="go">START</span>
    </button>
    <section class="stack">
      <div class="row between"><span class="label">Games</span><span class="muted small">${LOCAL.length} games</span></div>
      <div class="tabs">${tabs.map((t) => `<button data-tab="${t}" aria-pressed="${prefs.tab === t}">${t}</button>`).join("")}</div>
      <div class="games">${list.map((g, i) => `
        <button class="game" data-game="${g.id}">
          <span class="no" style="color:${CAT_COLOR[g.cat]}">${String(LOCAL.indexOf(g) + 1).padStart(2, "0")}</span>
          <span class="nm">${g.title}<span class="tg">${g.tag}</span></span>
          <span class="ct">${g.cat}</span>
        </button>`).join("")}</div>
    </section>
    ${tonight.games ? tonightBoard() + `<button class="btn ghost" data-reset>Reset tonight’s leaderboard</button>` : ""}
    <p class="muted small">Lay the phone flat in the middle of the table. Each player owns a corner, and the players at the top read their side upside down.</p>`);
  const rs = app.querySelector("[data-reset]");
  if (rs) rs.onclick = async () => { if (await confirmBox("Reset the leaderboard?", "Everyone’s wins go back to 0.", "Reset")) { tonight.wins = [0, 0, 0, 0]; tonight.games = 0; saveTonight(); home(); } };
  app.querySelectorAll("[data-n]").forEach((b) => (b.onclick = () => { prefs.n = +b.dataset.n; save(); home(); }));
  app.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => { prefs.tab = b.dataset.tab; save(); home(); }));
  app.querySelectorAll("[data-game]").forEach((b) => (b.onclick = () => intro(LOCAL.find((g) => g.id === b.dataset.game))));
  app.querySelector("[data-party]").onclick = startParty;
  bindMode();
}

function brand() {
  return `<header class="brand">
    <div class="stripes" aria-hidden="true"><span style="background:var(--p0)"></span><span style="background:var(--p1)"></span><span style="background:var(--p2)"></span><span style="background:var(--p3)"></span></div>
    <h1>Party<br>Arcade</h1>
    <p>Minigames for one phone on the table, or everyone’s phone at once.</p>
  </header>`;
}
export function modeSeg() {
  return `<div class="seg"><button data-mode="one" aria-pressed="${prefs.mode === "one"}">One phone</button><button data-mode="each" aria-pressed="${prefs.mode === "each"}">Each phone</button></div>`;
}
function bindMode() { app.querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => setMode(b.dataset.mode))); }
function setMode(m) { prefs.mode = m; save(); home(); }

/* ---------- One game ---------- */
function intro(def, opts = {}) {
  show(`
    <div class="top"><button class="back" data-back>${opts.party ? "← Quit party" : "← Games"}</button><span class="label">${prefs.n} players</span></div>
    ${opts.party ? boardHtml(opts.party, def) : ""}
    <section class="stack">
      <span class="kicker">${opts.party ? "Next game" : def.cat}</span>
      <h2 class="title">${def.title}</h2>
      <p class="muted">${def.tag}</p>
    </section>
    <section class="panel">
      <ol class="rules">${def.rules.map((r) => `<li>${esc(r)}</li>`).join("")}</ol>
    </section>
    <button class="btn primary wide" data-go>Play</button>
    ${opts.party ? `<button class="btn ghost wide" data-skip>Skip this one</button>` : ""}`);
  app.querySelector("[data-back]").onclick = async () => {
    if (opts.party && party.played && !(await confirmBox("Quit the party?", "The crowns so far will be lost.", "Quit party"))) return;
    party = null; home();
  };
  app.querySelector("[data-go]").onclick = () => play(def, (r) => (opts.party ? partyResult(def, r) : result(def, r)));
  const skip = app.querySelector("[data-skip]");
  if (skip) skip.onclick = () => partyNext(def.id);
}

function play(def, done) {
  app.hidden = true;
  engine.onPause = () => pauseMenu(def, done);
  engine.start(def, prefs.n, done);
}

function pauseMenu(def, done) {
  const box = h(`<div style="position:fixed;inset:0;z-index:30;display:flex;flex-direction:column;justify-content:center;gap:10px;padding:24px;max-width:420px;margin:0 auto">
    <h2 class="title center">Paused</h2>
    <button class="btn primary" data-r>Resume</button>
    <button class="btn" data-q>${party ? "Back to the party scores" : "Quit to games"}</button></div>`);
  document.body.appendChild(box);
  box.querySelector("[data-r]").onclick = () => { box.remove(); engine.resume(); };
  box.querySelector("[data-q]").onclick = async () => {
    if (!(await confirmBox("Quit this game?", "Nobody wins this round.", "Quit"))) return;
    box.remove(); engine.stop(); party ? partyBoard() : home();
  };
}

function result(def, r) {
  const ws = r.winners;
  record(ws);
  const head = !ws.length ? "No winner" : ws.length === prefs.n ? "Draw" : ws.map((s) => NAMES[s]).join(" + ") + (ws.length === 1 ? " wins" : " win");
  show(`
    <div class="top"><button class="back" data-back>← Games</button></div>
    <section class="stack"><span class="kicker">${def.title}</span><h2 class="title" style="color:${ws.length === 1 ? COLORS[ws[0]] : "var(--ink)"}">${esc(head)}</h2>${r.note ? `<p class="muted">${esc(r.note)}</p>` : ""}</section>
    <button class="btn primary wide" data-again>Play again</button>
    <button class="btn wide" data-other>Pick another game</button>
    ${tonightBoard(ws.length < prefs.n ? ws : [])}`);
  app.querySelector("[data-back]").onclick = home;
  app.querySelector("[data-other]").onclick = home;
  app.querySelector("[data-again]").onclick = () => play(def, (x) => result(def, x));
}

/* ---------- Party mode ---------- */
function startParty() {
  party = { crowns: Array(prefs.n).fill(0), recent: [], played: 0 };
  partyNext();
}
function partyNext(skipId) {
  const pool = LOCAL.filter((g) => !party.recent.includes(g.id) && g.id !== skipId);
  const def = pool[Math.floor(Math.random() * pool.length)];
  party.recent = [...party.recent, def.id].slice(-8);
  party.next = def;
  intro(def, { party });
}
function partyResult(def, r) {
  party.played++;
  record(r.winners);
  const ws = r.winners.length === prefs.n ? [] : r.winners;
  ws.forEach((s) => party.crowns[s]++);
  party.last = { title: def.title, winners: ws, note: r.note };
  const champ = party.crowns.findIndex((c) => c >= CROWNS_TO_WIN);
  if (champ >= 0) return partyOver();
  partyNext();
}
function partyBoard() { intro(party.next, { party }); }

function boardHtml(p) {
  const last = p.last ? `<p class="muted small">Last game: <b style="color:var(--ink)">${p.last.title}</b> · ${p.last.winners.length ? p.last.winners.map((s) => NAMES[s]).join(" + ") + " got a crown" : "no crown"}</p>` : "";
  return `<section class="stack">
    <div class="row between"><span class="label">Party · first to ${CROWNS_TO_WIN}</span><span class="muted small">Game ${p.played + 1}</span></div>
    <div class="board">${p.crowns.map((c, s) => `
      <div class="brow ${p.last && p.last.winners.includes(s) ? "win" : ""}"><span class="sw" style="background:${COLORS[s]}"></span><span class="nm">${NAMES[s]}</span>
      <span class="crowns">${Array.from({ length: CROWNS_TO_WIN }, (_, i) => `<i class="${i < c ? "on" : ""}"></i>`).join("")}</span></div>`).join("")}</div>
    ${last}</section>`;
}
function partyOver() {
  const best = Math.max(...party.crowns);
  const ws = party.crowns.map((c, s) => (c === best ? s : -1)).filter((s) => s >= 0);
  show(`
    <section class="stack"><span class="kicker">Party over · ${party.played} games</span>
    <h2 class="title" style="color:${COLORS[ws[0]]}">${ws.map((s) => NAMES[s]).join(" + ")} ${ws.length > 1 ? "win" : "wins"}</h2></section>
    ${boardHtml({ ...party, last: null })}
    <button class="btn primary wide" data-again>New party</button>
    <button class="btn wide" data-home>Back to games</button>`);
  app.querySelector("[data-again]").onclick = startParty;
  app.querySelector("[data-home]").onclick = () => { party = null; home(); };
}

document.fonts && document.fonts.load('700 20px "Chakra Petch"').catch(() => {});
home();
