import { HostBase, View, rand, randi, pick, shuffle, buzz, audioCtx } from "./base.js?v=202611291228";
import { esc } from "../ui.js?v=202611291228";

/* =========================================================
   Memory Streak: the pattern grows each round.
   ========================================================= */
const PADS = ["#FF5A4E", "#4D8DFF", "#FFC93C", "#3DDC84"];
const STEP = 650;
class MemoryHost extends HostBase {
  start() { this.seq = []; this.roundNo = 0; this.round(); }
  round() {
    this.roundNo++;
    while (this.seq.length < this.roundNo + 2) this.seq.push(randi(0, 3));
    this.answers = {}; this.phase = "show";
    this.showAt = this.now() + 2200;
    this.until = this.showAt + this.seq.length * STEP + 5000 + this.seq.length * 900;
    this.send();
  }
  send(extra = {}) { this.api.pub({ phase: this.phase, round: this.roundNo, seq: this.seq, showAt: this.showAt, alive: this.alive, ...extra }); }
  act(from, d) { if (this.phase === "show" && this.alive.includes(from) && d && typeof d.ok === "boolean" && this.answers[from] == null) this.answers[from] = d.ok; }
  tick(now) {
    if (this.phase === "show" && (this.alive.every((p) => this.answers[p] != null) || now > this.until)) {
      const failed = this.alive.filter((p) => this.answers[p] !== true);
      if (failed.length && failed.length === this.alive.length) return this.api.end(this.alive.slice(), `Everyone missed a ${this.seq.length}-step pattern`);
      this.alive = this.alive.filter((p) => !failed.includes(p));
      this.phase = "result"; this.resUntil = now + 2600; this.send({ failed });
    } else if (this.phase === "result" && now >= this.resUntil) {
      if (this.alive.length <= 1) return this.api.end(this.alive, `Remembered ${this.seq.length} steps`);
      this.round();
    }
  }
  onLeft() { if (this.alive.length <= 1 && this.phase !== "over") this.api.end(this.alive, "Everyone else left"); }
}
class MemoryView extends View {
  init() { this.loop(() => this.frame()); }
  changed() { if (this.s.phase === "show" && this.s.round !== this.r) { this.r = this.s.round; this.k = 0; this.sent = false; this.flash = -1; } }
  frame() {
    const s = this.s; if (!s || s.phase !== "show") return;
    const t = this.ctx.now() - s.showAt, i = Math.floor(t / STEP);
    const lit = t >= 0 && i < s.seq.length && t % STEP < STEP * 0.65 ? s.seq[i] : -1;
    const mode = t < 0 ? "wait" : i < s.seq.length ? "watch" : "input";
    const key = mode + lit;
    if (key !== this.key) { this.key = key; this.mode = mode; this.lit = lit; this.paint(); }
  }
  html(s) {
    const me = this.me(), alive = s.alive.includes(me);
    if (s.phase === "result") return `<p class="kicker">Round ${s.round} · ${s.seq.length} steps</p>
      ${s.failed.length ? `<p>Out: ${s.failed.map((p) => this.chip(p)).join(" ")}</p>` : `<p>Nobody missed it.</p>`}
      <div class="chips">${s.alive.map((p) => this.chip(p)).join("")}</div>`;
    if (!alive) return `<div class="huge" style="font-size:40px">YOU’RE OUT</div><p class="center muted">${s.alive.length} still going.</p>`;
    const mode = this.mode || "wait", lit = mode === "input" ? this.flash : this.lit;
    const head = mode === "wait" ? "Watch closely…" : mode === "watch" ? "Watch" : this.sent ? "Done. Waiting for the others." : `Your turn: ${this.k} / ${s.seq.length}`;
    return `<div class="hud"><span class="kicker">Round ${s.round} · ${s.seq.length} steps</span><span class="muted small">${s.alive.length} left</span></div>
      <p class="center" style="font-family:var(--display);font-size:22px">${head}</p>
      <div class="grid" style="grid-template-columns:1fr 1fr;gap:10px">${PADS.map((c, i) => `<button class="btn" data-a="pad" data-v="${i}" ${mode !== "input" || this.sent ? "disabled" : ""} aria-label="Pad ${i + 1}"
        style="min-height:150px;background:${c};border:0;opacity:${lit === i ? 1 : 0.35};${mode !== "input" ? "opacity:" + (lit === i ? 1 : 0.25) : ""}"></button>`).join("")}</div>`;
  }
  on(a, v) {
    if (a !== "pad" || this.mode !== "input" || this.sent) return;
    const s = this.s;
    this.flash = +v; setTimeout(() => { this.flash = -1; this.paint(); }, 180);
    if (+v === s.seq[this.k]) { this.k++; if (this.k === s.seq.length) { this.sent = true; this.ctx.act({ ok: true }); } }
    else { this.sent = true; buzz(150); this.ctx.act({ ok: false }); }
    this.paint();
  }
}

/* =========================================================
   Flip Duel: five weapons, each beats two and loses to two.
   ========================================================= */
const BEATS = { Rock: ["Scissors", "Bomb"], Paper: ["Rock", "Shield"], Scissors: ["Paper", "Bomb"], Bomb: ["Paper", "Shield"], Shield: ["Rock", "Scissors"] };
const WEAPONS = Object.keys(BEATS);
class FlipHost extends HostBase {
  start() { this.roundNo = 0; this.totals = {}; this.pids.forEach((p) => (this.totals[p] = 0)); this.round(); }
  round() { this.roundNo++; this.phase = "pick"; this.picks = {}; this.endAt = this.now() + 12000; this.send(); }
  send(extra = {}) { this.api.pub({ phase: this.phase, round: this.roundNo, endAt: this.endAt, picked: Object.keys(this.picks), totals: this.totals, ...extra }); }
  act(from, d) { if (this.phase === "pick" && d && BEATS[d.pick] && this.pids.includes(from)) { this.picks[from] = d.pick; this.send(); } }
  tick(now) {
    if (this.phase === "pick" && (now >= this.endAt || this.alive.every((p) => this.picks[p]))) {
      const pts = {};
      this.alive.forEach((p) => {
        const mine = this.picks[p];
        pts[p] = mine ? this.alive.filter((q) => q !== p && this.picks[q] && BEATS[mine].includes(this.picks[q])).length : 0;
        this.totals[p] += pts[p];
      });
      this.phase = "reveal"; this.until = now + 4500; this.send({ picks: this.picks, pts });
    } else if (this.phase === "reveal" && now >= this.until) {
      if (this.roundNo >= 5) return this.api.end(this.bestBy(this.totals), "Most points after 5 rounds", this.pids.map((p) => [this.name(p), this.totals[p] + " pts"]));
      this.round();
    }
  }
}
class FlipView extends View {
  init() { this.loop(() => { const el = this.root.querySelector("[data-t]"); if (el && this.s) el.textContent = this.secsTo(this.s.endAt) + "s"; }); }
  changed() { if (this.s.phase === "pick" && this.s.round !== this.r) { this.r = this.s.round; this.mine = null; } }
  html(s) {
    const me = this.me();
    if (s.phase === "reveal") return `<div class="hud"><span class="kicker">Round ${s.round} of 5 · reveal</span></div>
      <div class="board">${Object.keys(s.pts).map((p) => `<div class="brow ${p === me ? "win" : ""}"><span class="sw" style="background:${this.col(p)}"></span><span class="nm">${this.nm(p)} · ${esc(s.picks[p] || "nothing")}</span><span class="sc">+${s.pts[p]}</span></div>`).join("")}</div>
      <p class="muted small center">Total so far: ${s.totals[me]} pts</p>`;
    return `<div class="hud"><span class="kicker">Round ${s.round} of 5</span><span class="tm" data-t></span></div>
      <p class="center muted">Pick in secret. You score a point for every player you beat.</p>
      <div class="stack">${WEAPONS.map((w) => `<button class="btn ${this.mine === w ? "on" : ""}" data-a="pick" data-v="${w}" style="min-height:62px;justify-content:space-between;padding:8px 16px">
        <span style="font-family:var(--display);font-size:22px;font-weight:700">${w}</span><span class="small" style="opacity:.75">beats ${BEATS[w].join(" + ")}</span></button>`).join("")}</div>
      <div class="chips">${s.picked.map((p) => this.chip(p, " ✓")).join("")}</div>`;
  }
  on(a, v) { if (a === "pick" && this.s.phase === "pick") { this.mine = v; this.ctx.act({ pick: v }); this.paint(); } }
}

/* =========================================================
   Sub Hunt: everyone hides 3 subs; each call hits everyone else.
   ========================================================= */
const N = 5, CELLS = N * N;
const cellName = (i) => "ABCDE"[i % N] + (Math.floor(i / N) + 1);
class SubsHost extends HostBase {
  start() { this.phase = "hide"; this.subs = {}; this.until = this.now() + 40000; this.send(); }
  send() { this.api.pub({ phase: this.phase, hid: Object.keys(this.subs), turn: this.turn || null, turnEnd: this.turnEnd || this.until, called: this.called || {}, left: this.leftCount(), alive: this.alive }); }
  leftCount() { const o = {}; this.pids.forEach((p) => (o[p] = (this.subs[p] || []).length)); return o; }
  act(from, d) {
    if (!d) return;
    if (this.phase === "hide" && Array.isArray(d.hide) && d.hide.length === 3 && new Set(d.hide).size === 3 && d.hide.every((i) => i >= 0 && i < CELLS)) {
      this.subs[from] = d.hide.slice(); this.api.priv(from, { mine: d.hide, sunk: [] }); this.send();
      if (this.pids.every((p) => this.subs[p])) this.hunt();
    } else if (this.phase === "hunt" && from === this.turn && d.call >= 0 && d.call < CELLS) this.call(d.call);
  }
  resendPriv() {
    Object.keys(this.subs).forEach((p) => {
      const mine = this.orig ? this.orig[p] : this.subs[p];
      this.api.priv(p, { mine, sunk: this.orig ? mine.filter((x) => !this.subs[p].includes(x)) : [] });
    });
  }
  hunt() {
    this.pids.forEach((p) => { if (!this.subs[p]) { this.subs[p] = shuffle([...Array(CELLS).keys()]).slice(0, 3); this.api.priv(p, { mine: this.subs[p], sunk: [] }); } });
    this.orig = {}; this.pids.forEach((p) => (this.orig[p] = this.subs[p].slice()));
    this.called = {}; this.phase = "hunt"; this.turn = pick(this.alive); this.turnEnd = this.now() + 20000; this.send();
  }
  call(i) {
    if (this.called[i]) return;
    const hits = [];
    // A call hits everyone, the caller included, so you can't protect a sub by calling its square yourself.
    this.alive.forEach((p) => { if (this.subs[p].includes(i)) { this.subs[p] = this.subs[p].filter((x) => x !== i); hits.push(p); } });
    this.called[i] = { by: this.turn, hits };
    hits.forEach((p) => this.api.priv(p, { mine: this.orig[p], sunk: this.orig[p].filter((x) => !this.subs[p].includes(x)) }));
    const prevTurn = this.turn, before = this.alive.slice();
    this.alive = this.alive.filter((p) => this.subs[p].length > 0);
    if (!this.alive.length) return this.api.end(before, "Everyone’s last sub sank at once");
    if (this.alive.length <= 1) return this.api.end(this.alive, "Last fleet afloat");
    if (Object.keys(this.called).length >= CELLS) { const l = this.leftCount(); return this.api.end(this.bestBy(l), "Every square was called", this.pids.map((p) => [this.name(p), l[p] + (l[p] === 1 ? " sub left" : " subs left")])); }
    const order = this.pids.filter((p) => this.alive.includes(p) || p === prevTurn);
    const next = order[(order.indexOf(prevTurn) + 1) % order.length];
    this.turn = this.alive.includes(next) ? next : this.alive[0];
    this.turnEnd = this.now() + 20000; this.send();
  }
  tick(now) {
    if (this.phase === "hide" && now > this.until) this.hunt();
    else if (this.phase === "hunt" && now > this.turnEnd) { const free = [...Array(CELLS).keys()].filter((i) => !this.called[i]); this.call(pick(free)); }
  }
  onLeft() {
    if (this.phase !== "hunt") return;
    if (this.alive.length <= 1) return this.api.end(this.alive, "Everyone else left");
    if (!this.alive.includes(this.turn)) { this.turn = this.alive[0]; this.turnEnd = this.now() + 20000; this.send(); }
  }
}
class SubsView extends View {
  init() { this.sel = []; this.loop(() => { const el = this.root.querySelector("[data-t]"); if (el && this.s) el.textContent = this.secsTo(this.s.turnEnd) + "s"; }); }
  html(s, p) {
    const me = this.me();
    if (s.phase === "hide") {
      if (p && p.mine) return `<p class="kicker">Subs hidden</p><p class="muted">Waiting for everyone else.</p><div class="chips">${s.hid.map((x) => this.chip(x, " ✓")).join("")}</div>`;
      return `<div class="hud"><span class="kicker">Hide 3 subs</span><span class="tm" data-t></span></div>
        <p class="muted">Tap 3 squares. When someone calls one of your squares, that sub sinks.</p>
        ${this.grid((i) => `<button class="cell" data-a="sel" data-v="${i}" aria-label="${cellName(i)}" style="background:${this.sel.includes(i) ? this.col(me) : "var(--panel-2)"}"></button>`)}
        <button class="btn primary" data-a="hide" ${this.sel.length === 3 ? "" : "disabled"}>Hide them here</button>`;
    }
    const mine = new Set((p && p.mine) || []), sunk = new Set((p && p.sunk) || []);
    const myTurn = s.turn === me && s.alive.includes(me);
    return `<div class="hud"><span class="kicker">${myTurn ? "Your turn: call a square" : this.nm(s.turn) + " is calling"}</span><span class="tm" data-t></span></div>
      ${this.grid((i) => {
        const c = s.called[i], isMine = mine.has(i);
        const bg = c ? (c.hits.length ? "#3A1A18" : "#1C1C21") : "var(--panel-2)";
        const ring = isMine ? `box-shadow:inset 0 0 0 3px ${sunk.has(i) ? "#6C6C76" : this.col(me)};` : "";
        const mark = c ? (c.hits.length ? `<span style="color:#FF5A4E;font-weight:700">✕</span>` : `<span class="muted">·</span>`) : "";
        return `<button class="cell" data-a="call" data-v="${i}" aria-label="${cellName(i)}" ${!myTurn || c ? "disabled" : ""} style="background:${bg};${ring}font-size:22px;opacity:1">${mark}</button>`;
      })}
      <p class="muted small">Your subs have a coloured outline (grey once sunk). ✕ means that call sank someone. Calls hit everyone, you included.</p>
      <div class="chips">${Object.entries(s.left).map(([x, n]) => this.chip(x, " · " + n + " left")).join("")}</div>`;
  }
  grid(fn) { return `<div class="grid" style="grid-template-columns:repeat(${N},minmax(0,1fr))">${[...Array(CELLS).keys()].map(fn).join("")}</div>`; }
  on(a, v) {
    const i = +v;
    if (a === "sel") { this.sel = this.sel.includes(i) ? this.sel.filter((x) => x !== i) : this.sel.length < 3 ? [...this.sel, i] : this.sel; this.paint(); }
    if (a === "hide" && this.sel.length === 3) this.ctx.act({ hide: this.sel });
    if (a === "call") this.ctx.act({ call: i });
  }
}

/* =========================================================
   Rhythm Check: tap along to the beat.
   ========================================================= */
const COUNT_IN = 4, BEATS_TOTAL = 16;
class RhythmHost extends HostBase {
  start() {
    this.beatMs = Math.round(60000 / randi(88, 118));
    this.startAt = this.now() + 3500; this.endAt = this.startAt + BEATS_TOTAL * this.beatMs + 800; this.scores = {};
    this.api.pub({ startAt: this.startAt, beatMs: this.beatMs, scores: this.scores });
  }
  act(from, d) { if (d && typeof d.err === "number" && this.scores[from] == null) { this.scores[from] = Math.max(0, Math.round(d.err)); this.api.pub({ startAt: this.startAt, beatMs: this.beatMs, scores: this.scores }); } }
  tick(now) {
    if (this.ended) return;
    if (this.pids.every((p) => this.scores[p] != null) || now > this.endAt + 6000) {
      this.ended = true;
      this.api.end(this.bestBy(this.scores, false), "Closest to the beat", this.pids.map((p) => [this.name(p), this.scores[p] == null ? "–" : this.scores[p] + " ms off"]));
    }
  }
}
class RhythmView extends View {
  init() { this.taps = []; this.next = 0; this.loop(() => this.frame()); }
  frame() {
    const s = this.s; if (!s) return;
    const now = this.ctx.now(), a = audioCtx();
    if (a && a.state === "running") {
      while (this.next < BEATS_TOTAL && s.startAt + this.next * s.beatMs < now + 250) {
        const at = s.startAt + this.next * s.beatMs;
        if (at >= now - 20) {
          const t = a.currentTime + Math.max(0, (at - now) / 1000), o = a.createOscillator(), g = a.createGain();
          o.type = "square"; o.frequency.value = this.next < COUNT_IN ? 1320 : 880; o.connect(g); g.connect(a.destination);
          g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.06); o.start(t); o.stop(t + 0.07);
        }
        this.next++;
      }
    }
    const k = Math.floor((now - s.startAt) / s.beatMs);
    const phase = now < s.startAt ? "pre" : k < COUNT_IN ? "count" : k < BEATS_TOTAL ? "tap" : "done";
    const beatOn = now >= s.startAt && (now - s.startAt) % s.beatMs < 120 && k < BEATS_TOTAL;
    const key = phase + (phase === "count" ? k : "") + beatOn;
    if (key !== this.key) { this.key = key; this.phase = phase; this.k = k; this.beatOn = beatOn; this.paint(); }
    if (phase === "done" && !this.sent && now > s.startAt + BEATS_TOTAL * s.beatMs + 300) this.finish();
  }
  finish() {
    const s = this.s; this.sent = true;
    let total = 0;
    for (let b = COUNT_IN; b < BEATS_TOTAL; b++) {
      const at = s.startAt + b * s.beatMs;
      const best = this.taps.reduce((m, t) => Math.min(m, Math.abs(t - at)), Infinity);
      total += Math.min(300, best);
    }
    this.mine = Math.round(total / (BEATS_TOTAL - COUNT_IN));
    this.ctx.act({ err: this.mine }); this.paint();
  }
  html(s) {
    const a = audioCtx(), muted = !a || a.state !== "running";
    const big = this.phase === "pre" ? "Get ready" : this.phase === "count" ? String(COUNT_IN - this.k) : this.phase === "tap" ? "TAP" : this.mine != null ? this.mine + " ms off" : "…";
    return `<p class="kicker">${Math.round(60000 / s.beatMs)} BPM · 4 count-in, then tap 12 beats</p>
      <div class="huge" style="font-size:44px">${big}</div>
      <button class="btn pad" data-a="tap" style="min-height:240px;${this.beatOn ? "background:#ECECEF;color:#131316" : ""}" ${this.phase === "done" ? "disabled" : ""}>Tap on the beat</button>
      ${muted ? `<button class="btn ghost" data-a="sound">Tap here to turn sound on</button>` : ""}
      ${Object.keys(s.scores).length ? `<div class="chips">${Object.entries(s.scores).map(([p, e]) => this.chip(p, " · " + e + "ms")).join("")}</div>` : ""}`;
  }
  on(a) {
    if (a === "sound") { const x = audioCtx(); x && x.resume(); setTimeout(() => this.paint(), 100); }
    if (a === "tap" && this.phase !== "done") this.taps.push(this.ctx.now());
  }
}

export const LIVE2 = [
  { id: "memory", title: "Memory Streak", tag: "Repeat the pattern. It gets longer every round.", min: 2, max: 9, Host: MemoryHost, View: MemoryView,
    rules: ["A pattern flashes on everyone’s phone at the same time.", "Repeat it by tapping the pads. One mistake and you’re out.", "It gets one step longer every round. Last one left wins."] },
  { id: "flip", title: "Flip Duel", tag: "Rock, paper, scissors, bomb, shield. Everyone at once.", min: 2, max: 9, Host: FlipHost, View: FlipView,
    rules: ["Five weapons. Each one beats two and loses to two.", "Everyone picks in secret, then all picks are revealed at once.", "You get a point for every player you beat. Five rounds."] },
  { id: "subs", title: "Sub Hunt", tag: "Hide 3 subs. Every call hits everyone, you included.", min: 2, max: 9, Host: SubsHost, View: SubsView,
    rules: ["Everyone hides 3 subs on their own 5×5 grid.", "Take turns calling a square. It sinks any sub hidden there, on everyone’s grid, yours included.", "Lose all 3 subs and you’re out. Last fleet afloat wins."] },
  { id: "rhythm", title: "Rhythm Check", tag: "Tap along to the beat. Closest timing wins.", min: 2, max: 9, Host: RhythmHost, View: RhythmView,
    rules: ["A beat plays on everyone’s phone. Turn your sound up.", "After a 4-beat count-in, tap along for 12 beats.", "Whoever is closest to the beat on average wins."] },
];
