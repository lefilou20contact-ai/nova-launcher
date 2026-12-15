const menuButton = document.querySelector(".menu-toggle");
const nav = document.querySelector(".main-nav");

menuButton?.addEventListener("click", () => {
  const opened = nav.classList.toggle("open");
  menuButton.setAttribute("aria-expanded", String(opened));
  menuButton.setAttribute("aria-label", opened ? "Fermer le menu" : "Ouvrir le menu");
});

nav?.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => {
    nav.classList.remove("open");
    menuButton?.setAttribute("aria-expanded", "false");
  });
});

const ua = navigator.userAgent;
let platform = "ton système";
if (/Windows/i.test(ua)) platform = "Windows";
else if (/Macintosh|Mac OS X/i.test(ua)) platform = "macOS";
else if (/Linux/i.test(ua)) platform = "Linux";

const detected = document.querySelector("#detected-os");
if (detected) detected.textContent = `Système détecté : ${platform} · Consulte les versions publiées`;

const year = document.querySelector("#year");
if (year) year.textContent = new Date().getFullYear();

// ---- Catalogue dynamique (catalog.json généré depuis les manifestes nova-app.json) ----
(async () => {
  const list = document.querySelector("#catalog-list");
  const search = document.querySelector("#catalog-search");
  if (!list) return;
  const osKey = /Windows/i.test(ua) ? "windows" : /Macintosh|Mac OS X/i.test(ua) ? "macos" : /Linux/i.test(ua) ? "linux" : null;
  const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const matches = (pattern, name) =>
    new RegExp("^" + pattern.replace(/[.+^${}()|[\]\\?]/g, "\\$&").replace(/\*/g, ".*") + "$", "i").test(name);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const link = (href, label, cls) => {
    const a = el("a", cls, label);
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    return a;
  };

  let apps;
  try {
    const res = await fetch("catalog.json", { cache: "no-cache" });
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    apps = Array.isArray(data.apps) ? data.apps : [];
  } catch {
    return; // on garde la carte statique de secours
  }
  if (apps.length === 0) return;

  const card = (app) => {
    const release = (app.releases || []).find((r) => !r.prerelease) || (app.releases || [])[0];
    const article = el("article", "project-card");
    article.append(el("div", "project-symbol", (app.name || "?").slice(0, 1).toUpperCase()));
    const info = el("div", "project-info");
    info.append(el("span", "tag", String(app.category || "").toUpperCase()), el("h3", "", app.name), el("p", "", app.description || ""));
    info.append(el("p", "project-meta", [app.publisher, release ? "version " + release.version : "aucune version publiée"].filter(Boolean).join(" · ")));
    const actions = el("div", "project-actions");
    const spec = osKey && app.platforms ? app.platforms[osKey] : null;
    if (release && spec) {
      const seen = new Set();
      for (const pattern of [spec.preferredAsset, spec.fallbackAsset].filter(Boolean)) {
        for (const asset of release.assets || []) {
          if (!seen.has(asset.name) && matches(pattern, asset.name)) {
            seen.add(asset.name);
            actions.append(link(asset.url, "Télécharger · " + asset.name.split(".").pop(), "button button-outline"));
          }
        }
      }
    }
    if (release && release.url) actions.append(link(release.url, "Notes de version ↗", "text-link"));
    else actions.append(link("https://github.com/" + app.repository, "Voir le projet ↗", "button button-outline"));
    article.append(info, actions);
    article.dataset.search = norm([app.name, app.description, app.publisher, app.category, ...(app.tags || [])].join(" "));
    return article;
  };

  list.replaceChildren(...apps.map(card));
  if (search) {
    search.hidden = false;
    search.addEventListener("input", () => {
      const terms = norm(search.value).split(/\s+/).filter(Boolean);
      list.querySelectorAll("article").forEach((a) => {
        a.hidden = !terms.every((t) => a.dataset.search.includes(t));
      });
    });
  }
})();
