export function h(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

let toastTimer = 0;
export function toast(msg) {
  let el = document.querySelector(".toast");
  if (!el) { el = document.createElement("div"); el.className = "toast"; el.setAttribute("role", "status"); document.body.appendChild(el); }
  el.textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 2600);
}

// A styled yes/no dialog. Resolves true if they confirm.
export function confirmBox(title, body, yes = "Yes", no = "Cancel") {
  return new Promise((resolve) => {
    const el = h(`<div class="modal" role="dialog" aria-modal="true" aria-labelledby="mt">
      <div class="panel modal-box">
        <h2 id="mt" style="font-size:24px">${esc(title)}</h2>
        ${body ? `<p class="muted">${esc(body)}</p>` : ""}
        <div class="grid" style="grid-template-columns:1fr 1fr"><button class="btn" data-no>${esc(no)}</button><button class="btn primary" data-yes style="font-size:15px">${esc(yes)}</button></div>
      </div></div>`);
    const done = (v) => { el.remove(); document.removeEventListener("keydown", key); resolve(v); };
    const key = (e) => { if (e.key === "Escape") done(false); };
    el.querySelector("[data-no]").onclick = () => done(false);
    el.querySelector("[data-yes]").onclick = () => done(true);
    el.addEventListener("click", (e) => { if (e.target === el) done(false); });
    document.addEventListener("keydown", key);
    document.body.appendChild(el);
    el.querySelector("[data-yes]").focus();
  });
}
