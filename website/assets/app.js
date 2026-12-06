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
