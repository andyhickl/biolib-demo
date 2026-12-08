/* The Evaluation page: every number is drawn from /api/evaluation as served. A rate the server
   sends as null was not measured and is shown in those words, never as 0. */
const PUBLIC = document.documentElement.dataset.public === "1";
const api = (path) => (PUBLIC ? "api/" + path + ".json" : "/api/" + path);
const HOME = PUBLIC ? "index.html" : "/";
const $ = (id) => document.getElementById(id);
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) { if (v === null || v === undefined) continue; if (k === "text") el.textContent = v; else el.setAttribute(k, v); }
  el.append(...kids.flat(Infinity).filter((k) => k !== null && k !== undefined));
  return el;
}
const pct = (r) => (r === null || r === undefined ? "not measured" : (100 * r).toFixed(r === 1 || r === 0 ? 0 : 1) + "%");
const NAME = { accept: "Accept", contradict: "Contradict", undecided: "Leave undecided" };
const DID = { accept: "accepted", contradict: "contradicted or refuted", undecided: "left undecided" };
const row = (cells, head) => h("tr", {}, cells.map((c, i) => (head || i === 0 ? h("th", { scope: head ? "col" : "row" }, c) : h("td", {}, c))));
const table = (id, head, body) => $(id).replaceChildren(h("thead", {}, row(head, true)), h("tbody", {}, body));

function draw(e) {
  $("ev-state").hidden = true;
  if (!e.available) { $("ev-state").hidden = false; $("ev-state").className = "callout"; $("ev-state").textContent = e.missing; return; }
  $("ev-body").hidden = false;
  const hd = e.headline, n = e.with_outcome;
  const stat = (label, value, sub, tone) => h("div", { class: "gold-stat" + (tone ? " " + tone : "") }, h("dt", { text: label }), h("dd", {}, h("b", { text: value }), sub ? h("span", { class: "small", text: sub }) : null));
  $("ev-headline").replaceChildren(
    stat("False claims accepted", `${hd.false_acceptances} of ${hd.labelled_not_accept}`, "claims labelled “not accept” that the pipeline accepted. This is the error that matters most.", hd.false_acceptances ? "bad" : "ok"),
    stat("Right answer, of three", `${hd.three_way_agree} of ${n} (${pct(hd.three_way_rate)})`, `accept, contradict or leave undecided. By the stricter standard, where a correct stop must also say the checkable part holds: ${hd.three_way_agree_strict} (${pct(hd.three_way_rate_strict)}).`),
    stat("Decided correctly, of the decidable claims", `${hd.decidable_right} of ${hd.decidable} (${pct(hd.decidable_rate)})`, `${hd.decidable_wrong} decided wrongly; ${hd.decidable - hd.decidable_right - hd.decidable_wrong} left undecided that could have been decided.`, hd.decidable_wrong ? "bad" : ""),
    stat("Left undecided, of the claims that cannot be decided", `${hd.undecidable_right} of ${hd.undecidable} (${pct(hd.undecidable_rate)})`, `${hd.undecidable_right_strict} of them also report that the checkable part holds.`),
    stat("Right, when it gives a verdict", `${hd.decided_right} of ${hd.decided_by_pipeline} (${pct(hd.decided_rate)})`, "of the claims the pipeline accepted or contradicted.", hd.decided_right === hd.decided_by_pipeline ? "ok" : "bad"));
  const f = e.results.fields || {};
  $("ev-basis").textContent = `${e.claims_in_set} claims in the set; ${n} have a saved outcome` + (e.without_outcome ? ` and ${e.without_outcome} do not, and are left out of every count` : "")
    + `. The right answer comes from the gold label for ${e.truth_from["gold label"]} claims and from a best-outcome label for ${e.truth_from["best-outcome label"]}.`
    + (e.results.for_this_set === false ? " The saved outcomes were made with a different version of the set than the one read now." : "")
    + (Object.keys(f).length ? " Results file: " + Object.entries(f).map(([k, v]) => `${k} ${v}`).join("; ") + "." : "");

  const A = e.answers, m = e.matrix;
  table("ev-matrix", ["Right answer", ...A.map((a) => "Pipeline " + DID[a]), "Claims"],
    A.map((t) => h("tr", {}, h("th", { scope: "row", text: NAME[t] }),
      A.map((p) => h("td", { class: t === p ? "ev-diag" : m[t][p] ? (p === "undecided" ? "ev-miss" : "ev-wrong") : "ev-zero", text: String(m[t][p]) })),
      h("td", { text: String(A.reduce((s, p) => s + m[t][p], 0)) }))));
  const wrong = A.flatMap((t) => A.filter((p) => p !== t && p !== "undecided").map((p) => m[t][p])).reduce((s, x) => s + x, 0);
  $("ev-matrix-note").textContent = `${wrong} claims were given a verdict that is wrong. Every disagreement off the diagonal is a claim left undecided that could have been decided.`.replace(/^0 claims were given a verdict that is wrong\. Every/, "No claim was given a wrong verdict: every").replace(/^(\d+ claims were given a verdict that is wrong\.) Every.*/, "$1");

  const pr = (x) => [`${x.tp}`, `${x.fp}`, `${x.fn}`, `${pct(x.precision)}`, `${pct(x.recall)}`];
  const d = e.decidability;
  table("ev-decidability", ["Question", "Right", "Wrongly included", "Missed", "Precision", "Recall"], [
    row(["Decidable, and the pipeline gave a verdict", ...pr(d.decidable)]),
    row(["Not decidable, and the pipeline held back", ...pr(d.undecidable)])]);
  table("ev-inference", ["Answer", "Right", "Wrongly given", "Missed", "Precision", "Recall"], A.map((a) => row([NAME[a], ...pr(e.inference[a])])));
  const group = (title, list) => list.map((g) => row([`${title}: ${g.value === "data" ? "written from the data" : g.value === "prose" ? "a sentence from a source" : g.value}`, String(g.claims), `${g.agree} (${pct(g.rate)})`, String(g.false_acceptances)]));
  table("ev-by", ["Group", "Claims", "Right answer, of three", "False claims accepted"], [...group("Kind", e.by_kind), ...group("Came from", e.by_origin)]);

  const miss = e.disagreements;
  $("ev-miss-note").textContent = miss.length ? `${miss.length} claims, by the stricter standard. Each id opens the saved run.` : "None.";
  table("ev-miss", ["Claim", "Kind", "Right answer", "Pipeline", "What was not checkable, or why"], miss.map((r) => h("tr", {},
    h("th", { scope: "row" }, h("a", { href: `${HOME}?claim=${encodeURIComponent(r.id)}&replay`, text: r.id })),
    h("td", { text: r.kind }), h("td", { text: NAME[r.truth] + (r.truth_from === "best-outcome label" ? "" : " (gold label)") }),
    h("td", { text: DID[r.pipeline] + (r.agrees ? ", without saying the checkable part holds" : "") }),
    h("td", { text: [r.not_checkable, r.why].filter(Boolean).join(". ") || "–" }))));
  $("ev-caveats").replaceChildren(...e.caveats.map((c) => h("li", { text: c })), h("li", { text: e.statement }));
}
fetch(api("evaluation")).then((r) => r.json()).then(draw).catch((err) => { $("ev-state").className = "callout bad"; $("ev-state").textContent = "The measures could not be loaded: " + err.message; });
