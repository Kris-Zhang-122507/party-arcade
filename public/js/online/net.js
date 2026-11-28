// WebSocket connection to a room, with reconnects and a shared clock.
// now() returns the room server's time, so every phone agrees on when things happen.

export class Net {
  constructor(code, name) {
    this.code = code.toUpperCase();
    this.name = name;
    this.handlers = {};
    this.offset = 0;
    this.samples = [];
    this.closed = false;
    try {
      this.pid = localStorage.getItem("pa-pid") || crypto.randomUUID();
      localStorage.setItem("pa-pid", this.pid);
    } catch { this.pid = Math.random().toString(36).slice(2); }
    this.open();
  }

  on(type, fn) { (this.handlers[type] = this.handlers[type] || []).push(fn); return this; }
  emit(type, msg) { (this.handlers[type] || []).forEach((fn) => fn(msg)); }

  open() {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${proto}//${location.host}/ws/${this.code}?pid=${encodeURIComponent(this.pid)}&name=${encodeURIComponent(this.name)}`;
    const ws = (this.ws = new WebSocket(url));
    ws.onopen = () => { this.retry = 0; this.emit("status", "open"); this.sync(); };
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.t === "pong") return this.pong(m);
      if (m.t === "full") { this.closed = true; this.emit("status", "full"); return; }
      this.emit(m.t, m);
    };
    ws.onclose = (ev) => {
      if (this.closed || ev.code === 4000 || ev.code === 4001) return;
      this.emit("status", "reconnecting");
      this.retry = Math.min((this.retry || 0) + 1, 6);
      setTimeout(() => !this.closed && this.open(), 400 * this.retry);
    };
  }

  sync() {
    let n = 0;
    const tick = () => {
      if (this.closed || !this.ws || this.ws.readyState !== 1) return;
      this.send({ t: "ping", c: performance.now() });
      if (++n < 6) setTimeout(tick, 250);
    };
    tick();
    clearInterval(this.syncTimer);
    this.syncTimer = setInterval(() => { n = 3; tick(); }, 15000);
  }

  pong(m) {
    const t1 = performance.now(), rtt = t1 - m.c;
    const offset = m.now - (Date.now() - rtt / 2);
    this.samples.push({ rtt, offset });
    this.samples = this.samples.sort((a, b) => a.rtt - b.rtt).slice(0, 5);
    this.offset = this.samples[0].offset;
  }

  now() { return Date.now() + this.offset; }

  send(obj) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj)); }
  act(d) { this.send({ t: "act", d }); }
  pub(d) { this.send({ t: "pub", d }); }
  priv(to, d) { this.send({ t: "priv", to, d }); }

  close() { this.closed = true; clearInterval(this.syncTimer); try { this.ws.close(); } catch {} }
}
