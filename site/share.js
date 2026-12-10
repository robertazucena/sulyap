// Share menu for a story: the apps Filipino readers use, a copy-link that works even on plain http
// (local previews), and the phone's own share sheet where the browser offers one.
(() => {
  const enc = encodeURIComponent;
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const ICON = {
    fb: '<path d="M14 8h2.5V4.5H14A4 4 0 0 0 10 8.5V11H7.5v3.5H10V21h3.5v-6.5H16l.5-3.5h-3V8.8c0-.5.2-.8.5-.8Z" fill="currentColor" stroke="none"/>',
    ms: '<path d="M12 3.5c-4.8 0-8.5 3.5-8.5 8 0 2.5 1.2 4.7 3 6.1V21l2.8-1.6c.9.3 1.8.4 2.7.4 4.8 0 8.5-3.5 8.5-8s-3.7-8.3-8.5-8.3Z"/><path d="m7.5 14 3-3.2 2 2 3-3.3"/>',
    vb: '<path d="M12 3c5 0 8 2.2 8 7.6 0 5.5-3 7.4-8 7.4-.8 0-1.5 0-2.2-.2L6.5 21v-3.6C4.6 16.2 4 14 4 10.6 4 5.2 7 3 12 3Z"/><path d="M9.5 8.5c.3 2.6 2 4.4 4.6 5l1-1.1-1.6-1-.7.6c-.8-.4-1.4-1-1.8-1.8l.6-.7-1-1.6Z" fill="currentColor" stroke="none"/>',
    wa: '<path d="M4 20.5 5.2 17A8.3 8.3 0 1 1 8 19.5Z"/><path d="M9.2 8.6c.2 2.9 2.4 5.3 5.6 5.9l1-1.2-1.7-1-.8.6c-.9-.4-1.6-1.1-2-2l.6-.8-1-1.7Z" fill="currentColor" stroke="none"/>',
    x: '<path d="m5 4 6.2 8.5L5.3 20h1.6l5-5.9 4.2 5.9H20l-6.4-8.9L19.2 4h-1.6l-4.6 5.4L9.2 4Z" fill="currentColor" stroke="none"/>',
    em: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4 7 8 6 8-6"/>',
    cp: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
    more: '<circle cx="6" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="18" cy="12" r="1.4" fill="currentColor"/>',
    x2: '<path d="M6 6l12 12M18 6 6 18"/>',
  };
  const svg = (k) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    // plain http (local preview): the old way still works
    const ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy"); ta.remove();
    return ok ? Promise.resolve() : Promise.reject();
  }
  const say = (m) => (window.toast ? toast(m) : alert(m));

  let dlg;
  window.SULYAP_SHARE = (story, url = location.href) => {
    const title = story?.title || document.title, t = enc(title), u = enc(url), tu = enc(`${title} ${url}`);
    const opts = [
      ["fb", "Facebook", `https://www.facebook.com/sharer/sharer.php?u=${u}`],
      ...(mobile ? [["ms", "Messenger", `fb-messenger://share/?link=${u}`]] : []),
      ["vb", "Viber", `viber://forward?text=${tu}`],
      ["wa", "WhatsApp", `https://wa.me/?text=${tu}`],
      ["x", "X", `https://x.com/intent/post?text=${t}&url=${u}`],
      ["em", "Email", `mailto:?subject=${t}&body=${tu}`],
    ];
    dlg?.remove();
    dlg = document.createElement("dialog");
    dlg.className = "shr";
    dlg.setAttribute("aria-labelledby", "shr-h");
    dlg.innerHTML = `<div class="shr-top"><h2 id="shr-h">Share this story</h2><button type="button" class="shr-x" data-shr="close" aria-label="Close">${svg("x2")}</button></div>
      <p class="shr-t">${esc(title)}</p>
      <div class="shr-link"><input type="text" readonly value="${esc(url)}" aria-label="Story link"><button type="button" class="shr-copy" data-shr="copy">${svg("cp")}<span>Copy link</span></button></div>
      <ul class="shr-apps">${opts.map(([k, n, h]) => `<li><a href="${esc(h)}" target="_blank" rel="noopener" data-shr="app"><span class="shr-ic shr-${k}">${svg(k)}</span>${n}</a></li>`).join("")}
        ${navigator.share ? `<li><button type="button" data-shr="native"><span class="shr-ic">${svg("more")}</span>More</button></li>` : ""}</ul>`;
    document.body.appendChild(dlg);
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) return dlg.close(); // tap outside
      const b = e.target.closest("[data-shr]"); if (!b) return;
      const k = b.dataset.shr;
      if (k === "close") dlg.close();
      else if (k === "copy") copy(url).then(() => { b.querySelector("span").textContent = "Copied"; b.classList.add("ok"); say("Link copied"); },
        () => { const i = dlg.querySelector("input"); i.focus(); i.select(); say("Press and hold the link to copy it"); });
      else if (k === "native") navigator.share({ title, url }).then(() => dlg.close()).catch(() => {});
      else if (k === "app") setTimeout(() => dlg.close(), 300);
    });
    dlg.addEventListener("close", () => dlg.remove());
    dlg.showModal();
    dlg.querySelector(".shr-copy").focus();
  };
})();
