// Little canvas drawings used by the minigames. Each takes a centre (x, y) and a size r,
// and draws around it. Angles point the way the thing faces.

const TAU = Math.PI * 2;

function shade(hex, k) {
  // k < 0 darkens, k > 0 lightens
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = (c) => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
export { shade };

function circle(g, x, y, r, fill) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = fill; g.fill(); }
function ellipse(g, x, y, rx, ry, rot, fill) { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, TAU); g.fillStyle = fill; g.fill(); }
function shadow(g, x, y, rx, ry) { ellipse(g, x, y, rx, ry, 0, "rgba(0,0,0,0.35)"); }

// Eyes that look in a direction (look = angle) by a fraction of the eye size.
function eyes(g, x, y, gap, er, look, blink) {
  for (const s of [-1, 1]) {
    const ex = x + Math.cos(look + Math.PI / 2) * gap * s, ey = y + Math.sin(look + Math.PI / 2) * gap * s;
    if (blink) { g.strokeStyle = "#0D0D10"; g.lineWidth = Math.max(1.5, er * 0.4); g.beginPath(); g.moveTo(ex - er, ey); g.lineTo(ex + er, ey); g.stroke(); continue; }
    circle(g, ex, ey, er, "#FFFFFF");
    circle(g, ex + Math.cos(look) * er * 0.4, ey + Math.sin(look) * er * 0.4, er * 0.55, "#0D0D10");
    circle(g, ex + Math.cos(look) * er * 0.4 - er * 0.18, ey + Math.sin(look) * er * 0.4 - er * 0.2, er * 0.18, "#FFFFFF");
  }
}

/* Hungry hippo, seen from above, facing `a`. open: 0 (shut) to 1 (wide open). */
export function hippo(g, x, y, a, r, color, open) {
  g.save(); g.translate(x, y); g.rotate(a);
  shadow(g, -r * 0.2, r * 0.12, r * 1.05, r * 0.75);
  // body behind the head
  ellipse(g, -r * 0.55, 0, r * 0.85, r * 0.72, 0, shade(color, -0.25));
  // ears
  for (const s of [-1, 1]) { circle(g, -r * 0.05, s * r * 0.52, r * 0.17, shade(color, -0.35)); circle(g, -r * 0.05, s * r * 0.52, r * 0.09, "#FF9CB5"); }
  // lower jaw (shows when open)
  const gape = open * r * 0.55;
  if (open > 0.05) {
    ellipse(g, r * 0.55, 0, r * 0.62, r * 0.55 + gape * 0.15, 0, shade(color, -0.4));
    ellipse(g, r * 0.6, 0, r * 0.5, r * 0.42, 0, "#5A1A2A");
    g.fillStyle = "#FFFFFF";
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(r * 0.95, s * r * 0.28); g.lineTo(r * 1.08, s * r * 0.2); g.lineTo(r * 1.02, s * r * 0.36); g.fill(); }
  }
  // head / upper jaw, pushed forward when open
  g.save(); g.translate(open * r * 0.12, 0);
  ellipse(g, r * 0.25, 0, r * 0.55, r * 0.5, 0, color);
  ellipse(g, r * 0.62 + gape * 0.2, 0, r * 0.48, r * 0.5, 0, shade(color, 0.15));
  for (const s of [-1, 1]) circle(g, r * 0.85 + gape * 0.2, s * r * 0.17, r * 0.06, shade(color, -0.5));
  eyes(g, r * 0.12, 0, r * 0.27, r * 0.14, 0);
  g.restore();
  g.restore();
}

/* A snack that bounces around the hippo pit. */
export function snack(g, x, y, r, kind, spin) {
  g.save(); g.translate(x, y); g.rotate(spin || 0);
  shadow(g, r * 0.15, r * 0.3, r, r * 0.55);
  if (kind === "chilli") {
    g.fillStyle = "#FF3B2F"; g.beginPath(); g.moveTo(-r * 0.9, -r * 0.2);
    g.quadraticCurveTo(0, -r * 0.9, r * 0.9, r * 0.4); g.quadraticCurveTo(0, r * 0.2, -r * 0.9, r * 0.25); g.closePath(); g.fill();
    g.fillStyle = "#3DDC84"; g.fillRect(-r * 1.1, -r * 0.15, r * 0.35, r * 0.3);
    circle(g, -r * 0.3, -r * 0.3, r * 0.12, "rgba(255,255,255,0.5)");
  } else if (kind === "donut") {
    circle(g, 0, 0, r, "#E9B26B"); circle(g, 0, 0, r * 0.85, "#FF7AC6");
    for (let i = 0; i < 6; i++) { const t = (i / 6) * TAU; g.fillStyle = ["#FFFFFF", "#FFC93C", "#4D8DFF"][i % 3]; g.fillRect(Math.cos(t) * r * 0.6 - 2, Math.sin(t) * r * 0.6 - 1, 4, 2); }
    circle(g, 0, 0, r * 0.32, "#22222A");
  } else if (kind === "melon") {
    g.fillStyle = "#3DDC84"; g.beginPath(); g.arc(0, 0, r, 0, Math.PI); g.fill();
    g.fillStyle = "#FF5A6E"; g.beginPath(); g.arc(0, 0, r * 0.82, 0, Math.PI); g.fill();
    g.fillStyle = "#0D0D10"; [-0.4, 0, 0.4].forEach((k) => g.fillRect(k * r - 1, r * 0.35, 2, 4));
  } else {
    // cherry pair
    g.strokeStyle = "#3DDC84"; g.lineWidth = 2; g.beginPath(); g.moveTo(-r * 0.4, 0); g.quadraticCurveTo(0, -r * 1.2, r * 0.4, 0); g.stroke();
    circle(g, -r * 0.4, r * 0.25, r * 0.55, "#E8304A"); circle(g, r * 0.45, r * 0.3, r * 0.55, "#E8304A");
    circle(g, -r * 0.55, r * 0.1, r * 0.15, "rgba(255,255,255,0.6)");
  }
  g.restore();
}

/* Fish swimming towards angle a. kind: fish | gold | boot */
export function fish(g, x, y, a, r, kind, t) {
  g.save(); g.translate(x, y); g.rotate(a);
  if (kind === "boot") {
    g.fillStyle = "#6B4A2E"; g.fillRect(-r * 0.9, -r * 0.6, r * 0.9, r * 1.1); g.fillRect(-r * 0.9, r * 0.1, r * 1.8, r * 0.5);
    g.fillStyle = "#4A321F"; g.fillRect(-r * 0.9, r * 0.45, r * 1.8, r * 0.18);
    g.strokeStyle = "#E6D3B3"; g.lineWidth = 1.5; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(-r * 0.8, -r * 0.4 + i * r * 0.25); g.lineTo(-r * 0.1, -r * 0.4 + i * r * 0.25); g.stroke(); }
    g.restore(); return;
  }
  const gold = kind === "gold", body = gold ? "#FFC93C" : "#7FD3FF", dark = gold ? "#E0951F" : "#3C8EC9";
  const wag = Math.sin((t || 0) * 12) * 0.35;
  g.save(); g.translate(-r * 1.05, 0); g.rotate(wag);
  g.fillStyle = dark; g.beginPath(); g.moveTo(0, 0); g.lineTo(-r * 0.8, -r * 0.6); g.lineTo(-r * 0.6, 0); g.lineTo(-r * 0.8, r * 0.6); g.closePath(); g.fill();
  g.restore();
  ellipse(g, 0, 0, r * 1.25, r * 0.7, 0, body);
  g.fillStyle = dark; g.beginPath(); g.moveTo(-r * 0.2, -r * 0.6); g.quadraticCurveTo(r * 0.1, -r * 1.05, r * 0.4, -r * 0.55); g.fill();
  ellipse(g, -r * 0.1, r * 0.25, r * 0.7, r * 0.22, 0, "rgba(255,255,255,0.35)");
  circle(g, r * 0.7, -r * 0.18, r * 0.2, "#FFFFFF"); circle(g, r * 0.75, -r * 0.18, r * 0.11, "#0D0D10");
  if (gold) { g.strokeStyle = "rgba(255,255,255,0.8)"; g.lineWidth = 1.5; const k = (t * 4) % 1; g.beginPath(); g.moveTo(-r * 0.4 + k * r, -r * 1.1); g.lineTo(-r * 0.4 + k * r, -r * 0.8); g.stroke(); }
  g.restore();
}

/* Cannon on wheels, barrel pointing at angle aim. charge 0..1 makes the barrel glow. */
export function cannon(g, x, y, aim, r, color, charge) {
  g.save(); g.translate(x, y);
  shadow(g, 0, r * 0.35, r * 1.1, r * 0.55);
  g.save(); g.rotate(aim);
  const L = r * (1.5 + (charge > 0 ? charge * 0.25 : 0));
  g.fillStyle = "#3A3A44"; g.beginPath(); g.moveTo(0, -r * 0.42); g.lineTo(L, -r * 0.3); g.lineTo(L, r * 0.3); g.lineTo(0, r * 0.42); g.closePath(); g.fill();
  g.fillStyle = "#24242B"; g.fillRect(L - r * 0.2, -r * 0.36, r * 0.24, r * 0.72);
  g.fillStyle = color; g.fillRect(r * 0.45, -r * 0.38, r * 0.2, r * 0.76);
  if (charge > 0) { circle(g, L, 0, r * 0.22 * charge + 2, `rgba(255,201,60,${0.4 + charge * 0.5})`); }
  g.restore();
  // wheels
  circle(g, 0, 0, r * 0.62, "#6B4A2E"); circle(g, 0, 0, r * 0.45, "#8A6440");
  g.strokeStyle = "#4A321F"; g.lineWidth = 2;
  for (let i = 0; i < 4; i++) { const t = aim + (i * Math.PI) / 4; g.beginPath(); g.moveTo(Math.cos(t) * r * 0.55, Math.sin(t) * r * 0.55); g.lineTo(-Math.cos(t) * r * 0.55, -Math.sin(t) * r * 0.55); g.stroke(); }
  circle(g, 0, 0, r * 0.14, "#2A2A32");
  g.restore();
}

/* Castle seen from slightly above. hp out of max: damage shows as cracks and missing bricks. */
export function castle(g, x, y, r, color, hp, max, flagT) {
  g.save(); g.translate(x, y);
  shadow(g, 0, r * 0.75, r * 1.15, r * 0.3);
  const wall = "#B8B2A7", dark = "#8C877D";
  // keep
  g.fillStyle = wall; g.fillRect(-r * 0.75, -r * 0.35, r * 1.5, r * 1.05);
  // towers
  for (const s of [-1, 1]) {
    g.fillStyle = dark; g.fillRect(s * r * 0.75 - r * 0.28, -r * 0.65, r * 0.56, r * 1.35);
    for (let i = 0; i < 2; i++) { g.fillStyle = dark; g.fillRect(s * r * 0.75 - r * 0.28 + i * r * 0.36, -r * 0.82, r * 0.2, r * 0.2); }
  }
  for (let i = 0; i < 4; i++) { g.fillStyle = wall; g.fillRect(-r * 0.6 + i * r * 0.36, -r * 0.5, r * 0.2, r * 0.18); }
  // door
  g.fillStyle = "#4A321F"; g.beginPath(); g.moveTo(-r * 0.22, r * 0.7); g.lineTo(-r * 0.22, r * 0.25); g.arc(0, r * 0.25, r * 0.22, Math.PI, 0); g.lineTo(r * 0.22, r * 0.7); g.fill();
  // flag
  g.strokeStyle = "#ECECEF"; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -r * 0.35); g.lineTo(0, -r * 1.25); g.stroke();
  const wv = Math.sin((flagT || 0) * 6) * r * 0.08;
  g.fillStyle = color; g.beginPath(); g.moveTo(0, -r * 1.25); g.quadraticCurveTo(r * 0.35, -r * 1.2 + wv, r * 0.65, -r * 1.1); g.lineTo(0, -r * 0.88); g.closePath(); g.fill();
  // damage
  const dmg = max - hp;
  g.strokeStyle = "#3A3A44"; g.lineWidth = 2;
  if (dmg >= 1) { g.beginPath(); g.moveTo(-r * 0.5, -r * 0.3); g.lineTo(-r * 0.3, 0); g.lineTo(-r * 0.45, r * 0.25); g.stroke(); }
  if (dmg >= 2) { g.beginPath(); g.moveTo(r * 0.55, -r * 0.6); g.lineTo(r * 0.4, -r * 0.2); g.lineTo(r * 0.6, r * 0.1); g.stroke(); g.fillStyle = BGC; g.fillRect(r * 0.6, -r * 0.82, r * 0.2, r * 0.2); }
  g.restore();
}
const BGC = "#22222A";

export function cannonball(g, x, y, r, height) {
  shadow(g, x, y + height * 0.4 + r * 0.6, r, r * 0.45);
  circle(g, x, y, r, "#2A2A32"); circle(g, x - r * 0.3, y - r * 0.3, r * 0.3, "rgba(255,255,255,0.35)");
}

export function boom(g, x, y, r, t) {
  // t from 1 (fresh) to 0 (gone)
  const k = 1 - t;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + i, d = r * (0.3 + k * 0.9);
    circle(g, x + Math.cos(a) * d, y + Math.sin(a) * d, r * 0.28 * t + 1, i % 2 ? `rgba(255,159,67,${t})` : `rgba(255,201,60,${t})`);
  }
  circle(g, x, y, r * (0.5 + k * 0.4), `rgba(255,90,78,${t * 0.8})`);
}

/* Sumo wrestler blob, top-down, facing aim. */
export function sumo(g, x, y, r, color, aim, t, hurt) {
  g.save(); g.translate(x, y);
  shadow(g, r * 0.1, r * 0.2, r * 1.05, r * 0.95);
  // arms
  for (const s of [-1, 1]) { const a = aim + s * 1.2; circle(g, Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95, r * 0.3, shade(color, -0.2)); }
  circle(g, 0, 0, r, color);
  circle(g, -r * 0.3, -r * 0.35, r * 0.3, "rgba(255,255,255,0.25)");
  // headband
  g.strokeStyle = "#ECECEF"; g.lineWidth = r * 0.16; g.beginPath(); g.arc(0, 0, r * 0.72, aim + 1.9, aim - 1.9 + TAU); g.stroke();
  // face
  eyes(g, Math.cos(aim) * r * 0.42, Math.sin(aim) * r * 0.42, r * 0.26, r * 0.17, aim, hurt);
  g.restore();
}

/* Penguin for curling, top-down, facing a. */
export function penguin(g, x, y, r, color, a, moving) {
  g.save(); g.translate(x, y); g.rotate(a);
  shadow(g, r * 0.1, r * 0.15, r * 1.1, r * 0.9);
  if (moving) for (const s of [-1, 1]) ellipse(g, -r * 0.2, s * r * 0.95, r * 0.45, r * 0.16, s * 0.4, "#1A1A22");
  ellipse(g, 0, 0, r * 1.05, r * 0.85, 0, "#1A1A22");
  ellipse(g, r * 0.12, 0, r * 0.75, r * 0.6, 0, "#F4F4F6");
  g.strokeStyle = color; g.lineWidth = r * 0.22; g.beginPath(); g.arc(-r * 0.05, 0, r * 0.62, -1.2, 1.2); g.stroke();
  g.fillStyle = "#FF9F43"; g.beginPath(); g.moveTo(r * 1.0, -r * 0.15); g.lineTo(r * 1.35, 0); g.lineTo(r * 1.0, r * 0.15); g.fill();
  circle(g, r * 0.7, -r * 0.28, r * 0.11, "#0D0D10"); circle(g, r * 0.7, r * 0.28, r * 0.11, "#0D0D10");
  g.restore();
}

/* Balloon on a string. */
export function balloon(g, x, y, r, color, t) {
  const sway = Math.sin((t || 0) * 2.3) * r * 0.06;
  g.strokeStyle = "#9A9AA4"; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(x + sway, y + r * 1.15); g.quadraticCurveTo(x - r * 0.2, y + r * 1.6, x + sway, y + r * 2.1); g.stroke();
  g.fillStyle = shade(color, -0.25); g.beginPath(); g.moveTo(x + sway - r * 0.12, y + r * 1.2); g.lineTo(x + sway + r * 0.12, y + r * 1.2); g.lineTo(x + sway, y + r * 1.02); g.fill();
  ellipse(g, x + sway, y, r * 0.88, r * 1.08, 0, color);
  ellipse(g, x + sway - r * 0.32, y - r * 0.4, r * 0.18, r * 0.3, -0.5, "rgba(255,255,255,0.45)");
}

/* Cartoon bomb with a sparking fuse. */
export function bomb(g, x, y, r, t, ring) {
  shadow(g, x + r * 0.1, y + r * 0.85, r * 0.9, r * 0.3);
  g.fillStyle = "#3A3A44"; g.fillRect(x + r * 0.35, y - r * 1.0, r * 0.4, r * 0.35);
  circle(g, x, y, r, "#24242B");
  if (ring) { g.lineWidth = 4; g.strokeStyle = ring; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); }
  circle(g, x - r * 0.35, y - r * 0.35, r * 0.25, "rgba(255,255,255,0.25)");
  g.strokeStyle = "#C8B58A"; g.lineWidth = 3; g.beginPath(); g.moveTo(x + r * 0.55, y - r * 1.0);
  g.quadraticCurveTo(x + r * 0.9, y - r * 1.6, x + r * 1.3, y - r * 1.35); g.stroke();
  const sx = x + r * 1.3, sy = y - r * 1.35;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + t * 20, d = r * (0.18 + 0.12 * Math.sin(t * 40 + i));
    g.strokeStyle = i % 2 ? "#FFC93C" : "#FF5A4E"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + Math.cos(a) * d, sy + Math.sin(a) * d); g.stroke();
  }
  circle(g, sx, sy, r * 0.1, "#FFFFFF");
}

/* Little critter for Crowd Count. */
export function critter(g, x, y, r, color, kind, t) {
  shadow(g, x, y + r * 0.85, r * 0.8, r * 0.25);
  if (kind === 1) { // bunny ears
    for (const s of [-1, 1]) ellipse(g, x + s * r * 0.35, y - r * 0.95, r * 0.2, r * 0.5, s * 0.2, color);
  } else if (kind === 2) { // antenna
    g.strokeStyle = color; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y - r * 0.8); g.lineTo(x + r * 0.2, y - r * 1.4); g.stroke();
    circle(g, x + r * 0.2, y - r * 1.4, r * 0.18, "#FFFFFF");
  }
  circle(g, x, y, r, color);
  circle(g, x - r * 0.3, y - r * 0.35, r * 0.22, "rgba(255,255,255,0.35)");
  eyes(g, x, y - r * 0.1, r * 0.3, r * 0.22, Math.PI / 2, Math.sin((t || 0) * 3 + x) > 0.97);
}

/* Runner for Sprint, seen from above, heading angle a. */
export function runner(g, x, y, r, color, a, step, tripped) {
  g.save(); g.translate(x, y); g.rotate(a);
  shadow(g, 0, r * 0.3, r * 1.1, r * 0.6);
  const sw = tripped ? 0 : Math.sin(step) * r * 0.55;
  for (const s of [-1, 1]) ellipse(g, sw * s, s * r * 0.4, r * 0.35, r * 0.2, 0, "#ECECEF");
  ellipse(g, 0, 0, r * 0.55, r * 0.75, 0, color);
  circle(g, r * 0.25, 0, r * 0.42, tripped ? "#6C6C76" : "#F1C7A0");
  if (tripped) { g.strokeStyle = "#FFC93C"; g.lineWidth = 2; for (let i = 0; i < 3; i++) { const t = i * 2.1; g.beginPath(); g.arc(r * 0.25 + Math.cos(t) * r * 0.7, Math.sin(t) * r * 0.7, 2, 0, TAU); g.stroke(); } }
  g.restore();
}

/* A coin, for the Greedy Jar. */
export function coin(g, x, y, r) {
  ellipse(g, x, y + r * 0.15, r, r * 0.5, 0, "#C8901F");
  ellipse(g, x, y, r, r * 0.5, 0, "#FFC93C");
  ellipse(g, x, y, r * 0.6, r * 0.28, 0, "#FFD873");
}
