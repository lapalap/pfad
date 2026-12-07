const themeButton = document.querySelector(".theme");
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const label = theme === "dark" ? "Switch to light theme" : "Switch to dark theme";
  themeButton.textContent = theme === "dark" ? "☼" : "☾";
  themeButton.title = label;
  themeButton.setAttribute("aria-label", label);
}
try {
  setTheme(localStorage.getItem("pfad-theme") === "light" ? "light" : "dark");
} catch { setTheme("dark"); }
themeButton.hidden = false;
themeButton.addEventListener("click", () => {
  const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  setTheme(theme);
  try { localStorage.setItem("pfad-theme", theme); } catch { /* Storage is optional. */ }
});

const copy = document.querySelector("#copy");
if (navigator.clipboard) {
  copy.hidden = false;
  copy.addEventListener("click", async () => {
    const status = document.querySelector("#status");
    try {
      await navigator.clipboard.writeText(document.querySelector("#bib").textContent);
      status.textContent = "Citation copied.";
    } catch { status.textContent = "Select the citation to copy it, or use Download .bib."; }
  });
}

const links = [...document.querySelectorAll(".outline a")];
const sections = links.map(link => document.querySelector(link.hash));
let pending = false;
function updateOutline() {
  let index = 0;
  sections.forEach((section, i) => {
    if (section.getBoundingClientRect().top <= window.innerHeight * 0.32) index = i;
  });
  links.forEach((link, i) => {
    link.classList.toggle("current", index === i);
    if (i === index) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  });
  pending = false;
}
function scheduleOutline() {
  if (!pending) { pending = true; requestAnimationFrame(updateOutline); }
}
addEventListener("scroll", scheduleOutline, {passive:true});
addEventListener("resize", scheduleOutline);
updateOutline();
