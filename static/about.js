/* The About page: the six stages as the server describes them, and the glossary with one
   anchor per term (#term-<id>), which the term links on the other pages point at. */
const PUBLIC = document.documentElement.dataset.public === "1";
const api = (path) => (PUBLIC ? "api/" + path + ".json" : "/api/" + path);
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) { if (v === null || v === undefined) continue; if (k === "text") el.textContent = v; else el.setAttribute(k, v); }
  el.append(...kids.flat(Infinity).filter((k) => k !== null && k !== undefined));
  return el;
}
function showTarget() {
  const el = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (!el) return;
  el.scrollIntoView({ block: "center" });
  el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 2400);
}
async function load() {
  const p = await (await fetch(api("pipeline"))).json();
  document.getElementById("pipe").replaceChildren(...p.stages.map((s) => h("li", { class: "pipe-stage" },
    h("span", { class: "pipe-n", "aria-hidden": "true", text: String(s.n) }),
    h("h3", { text: s.title }),
    h("p", { text: s.does }),
    h("p", { class: "small" }, h("b", { text: "Stops the claim when: " }), s.stops_when + "."))));
  const g = await (await fetch(api("glossary"))).json();
  document.getElementById("about-glossary").replaceChildren(...g.groups.map((group) => h("section", {}, h("h3", { text: group }),
    h("dl", { class: "about-levels" }, g.terms.filter((t) => t.group === group).map((t) => [h("dt", { id: "term-" + t.id, text: t.term }), h("dd", { text: t.text })])))));
  showTarget();
}
window.addEventListener("hashchange", showTarget);
load().catch((err) => { document.getElementById("pipe").replaceChildren(h("li", { class: "callout bad", text: "The page could not be loaded: " + err.message })); });
