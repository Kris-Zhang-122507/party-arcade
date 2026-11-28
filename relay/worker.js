// Party Arcade relay. Runs on Cloudflare Workers (free plan), based on whiteboard-relay.
// It passes messages between the phone that created a room (the host) and everyone who joins.
// The host's phone runs the games; this only forwards messages and stores nothing.
//
//   GET /health                -> {"app":"party-arcade-relay","v":1}
//   WebSocket /room/ABC123     -> join a room. The host adds ?role=host&key=... ; everyone else just connects.
//
// Each room is one Durable Object. Messages from the host say which guest they're for; messages
// from guests are passed to the host along with the guest's id.
import { DurableObject } from "cloudflare:workers";

const ROOM = /^\/room\/([A-HJ-NP-Z2-9]{6})$/;
const MAX_GUESTS = 20;
const cors = { "access-control-allow-origin": "*", "cache-control": "no-store" };

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/" || url.pathname === "/health") {
      return Response.json({ app: "party-arcade-relay", v: 1 }, { headers: cors });
    }
    const m = url.pathname.match(ROOM);
    if (!m) return new Response("Not found", { status: 404, headers: cors });
    if ((req.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
      return new Response("This address is for Party Arcade.", { status: 426, headers: cors });
    }
    return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // Keep-alive pings are answered without waking the room, so they cost nothing.
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
  }

  async fetch(req) {
    const url = new URL(req.url);
    const [client, server] = Object.values(new WebSocketPair());
    const hosts = this.ctx.getWebSockets("host");

    if (url.searchParams.get("role") === "host") {
      const key = url.searchParams.get("key") || "";
      if (key.length < 16) return new Response("Missing key", { status: 400 });
      const saved = await this.ctx.storage.get("key");
      if (saved && saved !== key) return new Response("That room is taken", { status: 409 });
      await this.ctx.storage.put("key", key);
      for (const old of hosts) quietClose(old, 4009, "replaced"); // the same host coming back after a dropout
      this.ctx.acceptWebSocket(server, ["host"]);
      server.serializeAttachment({ role: "host" });
      server.send('{"t":"ready"}');
      return new Response(null, { status: 101, webSocket: client });
    }

    const g = "g" + crypto.randomUUID().slice(0, 8);
    this.ctx.acceptWebSocket(server, ["guest", g]);
    if (!hosts.length) { quietClose(server, 4404, "No room with that code"); return new Response(null, { status: 101, webSocket: client }); }
    if (this.ctx.getWebSockets("guest").length > MAX_GUESTS) { quietClose(server, 4008, "The room is full"); return new Response(null, { status: 101, webSocket: client }); }
    server.serializeAttachment({ role: "guest", g });
    send(hosts[0], { t: "open", g });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, data) {
    const a = ws.deserializeAttachment() || {};
    if (typeof data !== "string") data = new TextDecoder().decode(data);
    if (a.role === "host") {
      let m; try { m = JSON.parse(data); } catch { return; }
      const guest = m.g && this.guest(m.g);
      if (m.t === "msg" && guest && typeof m.d === "string") { try { guest.send(m.d); } catch {} }
      else if (m.t === "close" && guest) quietClose(guest, m.code, m.reason);
    } else if (a.role === "guest") {
      const [host] = this.ctx.getWebSockets("host");
      if (!host) { quietClose(ws, 4003, "The host left"); return; }
      send(host, { t: "msg", g: a.g, d: data });
    }
  }

  async webSocketClose(ws, code) { this.gone(ws, code); quietClose(ws, 1000, ""); }
  async webSocketError(ws) { this.gone(ws, 1006); }

  gone(ws, code) {
    const a = ws.deserializeAttachment() || {};
    if (a.role === "host") {
      if (this.ctx.getWebSockets("host").some((h) => h !== ws)) return; // a newer connection from the host took over
      for (const g of this.ctx.getWebSockets("guest")) quietClose(g, code === 1000 ? 4002 : 4003, code === 1000 ? "The host closed the room" : "The host lost their connection");
      if (code === 1000) this.ctx.storage.deleteAll();
    } else if (a.role === "guest") {
      const [host] = this.ctx.getWebSockets("host");
      if (host) send(host, { t: "close", g: a.g });
    }
  }

  guest(g) { return /^g[0-9a-f]{8}$/.test(g) ? this.ctx.getWebSockets(g)[0] || null : null; }
}

function send(ws, m) { try { ws.send(JSON.stringify(m)); } catch {} }
function quietClose(ws, code, reason) {
  code = Number(code) || 1000;
  if (code !== 1000 && (code < 3000 || code > 4999)) code = 1000;
  try { ws.close(code, String(reason || "").slice(0, 100)); } catch {}
}
