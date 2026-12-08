/* The page: a gallery of claims, and one run drawn as six stage panels that fill in as the
   server streams each stage's result. No framework and no build step. All text from the
   server is inserted as text nodes, never as HTML. */
"use strict";

// ---------------------------------------------------------------- small helpers

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
const $ = (id) => document.getElementById(id);
/* Replace an element's children, as h() takes them: nested lists are flattened, and null, undefined and false are left out. */
const fill = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false));
const pct = (k, n) => (n ? (100 * k / n).toFixed(1) + "%" : "n/a");
const short = (s, n = 12) => (s && s.length > n ? s.slice(0, n) + "…" : s || "");
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + "s"}`;

const STATUS = {
  certified: ["ok", "certified"], contradicted: ["bad", "contradicted"],
  indeterminate: ["open", "indeterminate"], assumed: ["assumed", "assumed"], unchecked: ["skip", "unchecked"],
};
function badge(kind, label) { return h("span", { class: "badge " + kind, text: label }); }
function statusBadge(status) { const [k, l] = STATUS[status] || ["skip", status]; return badge(k, l); }

// ---------------------------------------------------------------- the verdict block
/* One block, drawn the same way on a gallery card, at the top of a run and in the report
   (`views.verdict` builds its data). In order: the pipeline's outcome as "Accepted: ..." or
   "Not accepted: ..."; what it rests on in one line; the level verbatim when it says more than
   the outcome; and, for a reference claim only and set apart, what the claim was built to be
   and whether this outcome is the correct one. Every tone carries a glyph and words. */
const V_GLYPH = { ok: "✓", assumed: "◇", open: "?", no: "✕", none: "–" };
const TRUTH_GLYPH = { ok: "✓", bad: "✕", open: "!" };
const OUTCOME_TERM = { "verified": "verified", "established under listed assumptions": "established", "refuted": "refuted",
  "does not follow as stated": "does not follow", "undecided by the data": "undecided", "premise contradicted": "premise contradicted",
  "not established": "not established" };
const glossSlot = (id) => (id ? h("span", { "data-gloss": id }) : null);
function verdictBlock(v, opts) {
  opts = opts || {};
  if (!v) return null;
  const el = h("div", { class: `verdict t-${v.outcome ? v.tone : "pending"}` + (opts.compact ? " compact" : ""), id: opts.id || null, role: "group", "aria-label": "Verdict" });
  if (v.outcome) {
    el.append(h("p", { class: "v-head" }, h("span", { class: "v-glyph", "aria-hidden": "true", text: V_GLYPH[v.tone] || "–" }),
      h("span", { class: "v-acc", text: v.accepted ? "Accepted: " : "Not accepted: " }), h("span", { class: "v-out", text: v.outcome + (v.reason ? " (" + v.reason + ")" : "") }), glossSlot(OUTCOME_TERM[v.outcome])));
    // a name the atlas tables cannot place: said plainly, with what linking it would let the data checkers read
    for (const u of v.unlinked || []) el.append(h("p", { class: "v-line v-unlinked" }, h("span", { class: "v-lab", text: "Not linked" }), opts.compact ? "'" + u.name + "'" : u.text));
    // not accepted: the reason in plain words comes first; "no soundness theorem: ..." says the same in the
    // builders' words and is kept for the Advanced view
    if (v.why) el.append(h("p", { class: "v-line v-why" }, h("span", { class: "v-lab", text: "Why" }), v.why));
    // the compact form (a gallery card) gives counts and the caution's first clause; the run names everything
    for (const c of v.cautions || []) el.append(h("p", { class: "v-caution" }, h("span", { class: "v-glyph", "aria-hidden": "true", text: "!" }),
      h("span", {}, h("b", { text: "Caution. " }), (opts.compact ? c.split(": ")[0] : c) + ".")));
    const noTheorem = v.rests && v.rests.text.startsWith("no soundness theorem");
    if (v.rests && !(noTheorem && v.why && opts.compact)) el.append(h("p", { class: "v-line" + (noTheorem && v.why ? " adv" : "") },
      h("span", { class: "v-lab", text: v.rests_label || "Rests on" }), opts.compact ? v.rests.short : v.rests.text));
    // a card that already gives the reason in plain words leaves the level's wording to the run
    if (v.level_adds && !(opts.compact && v.why)) el.append(h("p", { class: "v-line v-level" }, h("span", { class: "v-lab", text: "Level" }), v.level));
  } else el.append(h("p", { class: "v-head pending" }, h("span", { class: "v-glyph", "aria-hidden": "true", text: "…" }), opts.pending || "No result yet"));
  if (opts.note) el.append(opts.note);
  const t = v.truth;
  if (t) el.append(h("div", { class: "v-truth k-" + (t.kind || "none") },
    h("span", { class: "v-lab" }, opts.compact ? "Reference claim, by construction" : "Reference claim, by construction (not a pipeline output)", opts.compact ? null : glossSlot("built as")),
    h("p", {}, t.kind ? h("span", { class: "v-glyph", "aria-hidden": "true", text: TRUTH_GLYPH[t.kind] }) : null, t.text),
    t.why && !opts.compact ? h("details", {}, h("summary", {}, "How it was built"), h("p", {}, `${t.why} Design label: ${t.label}.`)) : null));
  return el;
}

// ---------------------------------------------------------------- glossary
let GLOSS = null;
/* The public copy is a folder of files made by scripts/build_public_site.py: every answer the
   server would give is a .json file beside the page, and nothing can be run. The builder marks
   the page with data-public="1"; on this machine the mark is absent and the server is asked. */
const PUBLIC = document.documentElement.dataset.public === "1";
const api = (path) => (PUBLIC ? "api/" + path + ".json" : "/api/" + path);
const PUBLIC_WHY = "Not available in the public copy: it shows saved results only. Live runs need the local app.";
function lockPublic(root) {
  if (!PUBLIC) return;
  for (const b of (root || document).querySelectorAll("button")) {
    if (/^Run (live|this claim)/.test(b.textContent.trim()) || (b.getAttribute("aria-label") || "").startsWith("Run live")) { b.disabled = true; b.title = PUBLIC_WHY; }
  }
}
const NO_TERMS = "button, a, textarea, select, input, option, pre, summary, label, h1, h2, .verdict, .bar, .gallery-summary, .rawbox, .info, .term, .quote, .prose, .gold-prose, .gold-said, .src-status, .gold-match, dialog";
const bucketOf = (el) => (el.closest(".adv") ? "adv" : el.closest(".simple-only") ? "simple" : "common");

/* A glossary term is a link to its definition on the About page (#term-<id>), opened in a new
   tab so that a run on this page is not lost. The definition is also the link's tooltip. */
const ABOUT = PUBLIC ? "about.html" : "/about";
const termHref = (t) => `${ABOUT}#term-${encodeURIComponent(t.id)}`;
function termLink(t, text) {
  return h("a", { class: "term", "data-term": t.id, href: termHref(t), target: "_blank", rel: "noopener", title: `${t.term}: ${t.text}`, text });
}
/* Where a term has no word of its own to carry the link (a slot, or a word inside a badge), a small (i) link. */
function infoButton(t) {
  return h("a", { class: "info", "data-term": t.id, href: termHref(t), target: "_blank", rel: "noopener", title: `${t.term}: ${t.text}`,
    "aria-label": `What “${t.term}” means`, text: "i" });
}

/* Make the first occurrence of each glossary term inside `root` a link to its definition. Text
   that is someone's prose, and anything inside a control, is left alone. A term whose only
   occurrence is in a part hidden in one view gets its link there. */
function annotate(root) {
  if (!GLOSS || !root) return;
  root.querySelectorAll("[data-gloss]").forEach((slot) => {
    const t = GLOSS.terms.find((x) => x.id === slot.dataset.gloss);
    if (t) { const b = infoButton(t); b.classList.add("keep"); slot.replaceWith(b); } else slot.remove();
  });
  for (const t of GLOSS.terms) {
    const have = {};
    root.querySelectorAll(`[data-term="${CSS.escape(t.id)}"]`).forEach((b) => (have[bucketOf(b)] = true));
    if (have.common) continue;
    const hits = {}, walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const p = node.parentElement;
      if (!p || p.closest(NO_TERMS)) continue;
      const m = t.re.exec(node.nodeValue);
      if (!m) continue;
      const b = bucketOf(p);
      if (hits[b] || have[b]) continue;
      hits[b] = [node, m];
      if (b === "common") break;
    }
    for (const b of hits.common ? ["common"] : ["adv", "simple"]) {
      if (!hits[b]) continue;
      const [n, m] = hits[b], host = n.parentElement.closest(".badge, .chip, .tag");
      if (host) host.after(infoButton(t));
      else { const word = n.splitText(m.index); word.splitText(m[0].length); word.replaceWith(termLink(t, m[0])); }
    }
  }
}
function openGlossary(termId) {
  const d = $("glossary");
  if (!d.open) d.showModal();
  const row = termId && d.querySelector(`[data-def="${CSS.escape(termId)}"]`);
  if (row) { row.scrollIntoView({ block: "center" }); row.classList.add("flash"); setTimeout(() => row.classList.remove("flash"), 1600); }
}
async function loadGlossary() {
  GLOSS = await (await fetch(api("glossary"))).json();
  for (const t of GLOSS.terms) t.re = new RegExp(t.match, "i");
  $("glossary-body").replaceChildren(...GLOSS.groups.map((g) => h("section", {}, h("h3", { text: g }),
    h("dl", {}, GLOSS.terms.filter((t) => t.group === g).map((t) => [h("dt", { "data-def": t.id, text: t.term }), h("dd", { text: t.text })])))));
  for (const sel of [".masthead", ".chooser", ".foot", ".run-head"]) annotate(document.querySelector(sel));
  if (current) for (const d of Object.values(current.stages || {})) annotate(d.li);
}

function block(title, ...kids) { return h("div", { class: "block" }, h("h4", {}, title), kids); }
/* Simple and Advanced are two presentations of the same page. An element marked "adv" is
   hidden in Simple; one marked "simple-only" is hidden in Advanced. Switching is a class on
   <html>: nothing is fetched or redrawn. */
function adv(el) { if (el && el.classList) el.classList.add("adv"); return el; }
/* A note that explains how to read something. Shown only with "Show explanations" on. A line
   that carries a status, an assumption, a reason or a caveat is never marked this way. */
function xp(text) { return h("p", { class: "small xp", text }); }
function simpleOnly(el) { if (el && el.classList) el.classList.add("simple-only"); return el; }
function raw(label, sections) {
  const inner = h("div", { class: "inner" });
  for (const [name, value] of sections) {
    if (value === "" || value === null || value === undefined) continue;
    inner.append(h("div", { class: "small", text: name }),
      h("pre", { class: "raw", tabindex: "0", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }));
  }
  return h("details", { class: "rawbox adv" }, h("summary", {}, "Raw artefact: " + label), inner);
}
function kv(pairs) {
  const dl = h("dl", { class: "kv" });
  for (const [k, v, advanced] of pairs) if (v !== null && v !== undefined && v !== "") dl.append(h("dt", { class: advanced ? "adv" : null }, k), h("dd", { class: advanced ? "adv" : null }, v));
  return dl;
}

// ---------------------------------------------------------------- Lean text

const KEYWORDS = new Set(["def", "theorem", "axiom", "example", "namespace", "end", "open", "import", "by", "exact",
  "intro", "have", "show", "from", "fun", "simpa", "using", "simp", "decide", "rcases", "cases", "with", "at",
  "assumption", "rfl", "constructor", "obtain", "apply", "refine", "unfold", "List", "Prop", "Type", "in"]);
const TOKEN = /(--[^\n]*)|([\p{L}_][\p{L}\p{N}_'!?]*)|(\d+)|(\s+)|([^\s\p{L}\p{N}_])/gu;

/* Lean text with light highlighting. A name the claim's constants table knows is shown with
   what it stands for beside it (and in its title). */
function lean(text, constants, opts) {
  const el = h("code", { class: "lean" + (opts && opts.box ? " box" : "") });
  for (const m of String(text || "").matchAll(TOKEN)) {
    const [tok, comment, ident, num] = m;
    if (comment) el.append(h("span", { class: "cm", text: tok }));
    else if (num) el.append(h("span", { class: "d", text: tok }));
    else if (ident) {
      const c = constants && Object.prototype.hasOwnProperty.call(constants, tok) ? constants[tok] : null;
      if (c) {
        el.append(h("span", { class: "c", title: `${c.label} · ${c.kind}${c.identifier ? " · " + c.identifier : ""}`, text: tok }),
          h("span", { class: "g", text: c.label }));
      } else if (KEYWORDS.has(tok)) el.append(h("span", { class: "k", text: tok }));
      else if (/^(h|a)\d+$/.test(tok)) el.append(h("span", { class: "h", text: tok }));
      else if (/^[A-Z]/.test(tok)) el.append(h("span", { class: "p", text: tok }));
      else el.append(tok);
    } else el.append(tok);
  }
  return el;
}

function statementBlock(st, constants) {
  const g = h("div", { class: "stmt" });
  if (st.definitions.length) {
    g.append(h("div", { class: "sub", text: "Definitions" }));
    for (const d of st.definitions) g.append(h("span", { class: "lab", text: "def" }), lean(d, constants));
  }
  if (st.params.length) {
    g.append(h("div", { class: "sub", text: "Model parameters (always assumed)" }));
    for (const p of st.params) g.append(h("span", { class: "lab", text: p.name }),
      h("div", {}, lean(p.type, constants), p.note ? h("div", { class: "small", text: p.note }) : null));
  }
  g.append(h("div", { class: "sub" }, "Premises", h("span", { class: "adv", text: " Γ" }), st.premises.length ? h("span", { class: "simple-only sub-note", text: " (what the conclusion is drawn from)" }) : ": none"));
  for (const p of st.premises) {
    g.append(h("span", { class: "lab" }, p.name, p.implicit ? h("span", { class: "tag", title: "Not stated in the prose; made explicit by the formalization", text: "implicit" }) : null),
      h("div", {}, lean(p.prop, constants), p.note ? h("div", { class: "small", text: p.note }) : null));
  }
  g.append(h("div", { class: "sub" }, "Conclusion", h("span", { class: "adv", text: " c" })), h("span", { class: "lab", text: "c" }), lean(st.conclusion, constants));
  return g;
}

/* What the model formalizer wrote for the reviewer beside the statement: how it read each
   term of art, what its self-check still found, and other candidate statements. Empty for a
   gold statement. */
function generic(obj) {
  return kv(Object.entries(obj).filter(([, val]) => val !== "" && val !== null && !(Array.isArray(val) && !val.length))
    .map(([k, val]) => [k.replaceAll("_", " "), Array.isArray(val) && val.every((x) => typeof x === "string")
      ? h("ul", { class: "plain" }, val.map((x) => h("li", { text: x })))
      : typeof val === "object" ? JSON.stringify(val) : String(val)]));
}
function modelNotes(st, constants, fold) {
  const out = [];
  if (st.label) out.push(h("p", {}, h("b", { text: "Reading this statement takes: " }), st.label));
  if ((st.readings || []).length) out.push(adv(block("Readings of terms of art (written by the model)", h("div", { class: "premise-list" },
    st.readings.map((r) => h("div", { class: "premise" }, h("div", { class: "premise-head" }, h("span", { class: "name", text: r.term })), generic({ ...r, term: "" })))))));
  if ((st.remaining_differences || []).length) {
    // in the review form the differences are what the reviewer reads, so they are open; afterwards they fold to one line
    const list = h("div", { class: "premise-list" }, st.remaining_differences.map((d) => h("div", { class: "premise open" }, generic(d))));
    const n = st.remaining_differences.length;
    out.push(block("Self-check by the model: differences between the sentence and the statement read back",
      fold ? h("details", { class: "rows" }, h("summary", {}, `${plural(n, "difference")} found: show ${n === 1 ? "it" : "them"}`), list) : list,
      h("p", { class: "small", text: "The self-check never decides fidelity. Only the reviewer does." })));
  }
  const lintFindings = (st.lint || []);
  if (lintFindings.length) out.push(adv(block("Statement lint", h("ul", { class: "plain" }, lintFindings.map((f) => h("li", { text: `${f.severity || ""}: ${f.message || JSON.stringify(f)}` }))))));
  if ((st.alternatives || []).length) out.push(adv(block("Other candidate statements the model offered",
    st.alternatives.map((alt, i) => h("details", {}, h("summary", {}, `Candidate ${i + 2}: ${alt.label || "(no label)"}`),
      h("div", { class: "lean box" }, statementBlock(alt, constants)), alt.back_translation ? h("p", { class: "bt", text: alt.back_translation }) : null)),
    h("p", { class: "small", text: "The web app applies the verdict to the first candidate, shown above. Choosing another candidate is not wired here; mark the statement ambiguous or changed if the first is not the faithful one." }))));
  if ((st.alternatives || []).length) out.push(simpleOnly(h("p", { class: "small", text: `The model offered ${st.alternatives.length} other candidate statement(s); they are shown in the Advanced view.` })));
  return out;
}

function backTranslation(segments) {
  const p = h("p", { class: "bt" });
  for (const s of segments) {
    if ("value" in s) p.append(h("span", { class: "pv", title: "The protocol's value of " + s.field }, String(s.value), h("small", { text: s.field })));
    else p.append(s.text);
  }
  return p;
}

function proseWithMentions(prose, entities) {
  const q = h("p", { class: "quote" });
  const mentions = [...new Set(entities.map((e) => e.mention).filter((m) => m && prose.includes(m)))]
    .sort((a, b) => b.length - a.length);
  if (!mentions.length) { q.textContent = prose; return q; }
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp("(" + mentions.map(esc).join("|") + ")", "g");
  for (const part of prose.split(re)) q.append(mentions.includes(part) ? h("mark", { text: part }) : part);
  return q;
}

function entityTable(entities) {
  const ordered = [...entities.filter((e) => e.match_rule !== "pinned"), ...entities.filter((e) => e.match_rule === "pinned")];
  const rows = ordered.map((e) => h("tr", { class: e.match_rule === "pinned" ? "pinned adv" : null },
    h("td", {}, h("span", { class: "mention", text: e.mention }), h("div", { class: "small" + (e.origin === "named in the prose" ? " adv" : ""), text: e.origin })),
    e.not_linked
      ? h("td", { class: "not-linked" }, h("span", { class: "nl-glyph", "aria-hidden": "true", text: "? " }), h("b", { text: "Not linked. " }), e.match_rule.replace(/^not linked: /, "").replace(/^./, (c) => c.toUpperCase()) + ".",
        (e.link || {}).reason ? h("div", { class: "small", text: e.link.reason }) : null)
      : h("td", {}, h("span", { class: "link-arrow", "aria-hidden": "true", text: "→ " }), h("b", { text: e.name || e.mention }),
      h("span", { class: "small kind", text: " " + e.kind }), h("div", { class: "idline adv", text: e.identifier })),
    h("td", { class: "adv" }, e.match_rule, h("div", { class: "small", text: e.source })),
    h("td", { class: "adv" }, h("code", { text: e.lean_name }), h("div", { class: "idline adv", text: ": " + e.lean_type }),
      e.lean_value ? h("details", {}, h("summary", {}, "value"), h("code", { class: "lean", text: e.lean_value })) : null)));
  return h("div", { class: "table-scroll" }, h("table", { class: "links" },
    h("thead", {}, h("tr", {}, h("th", { text: "Name in the sentence" }), h("th", { text: "Atlas entry" }), h("th", { class: "adv", text: "Match rule and source" }), h("th", { class: "adv", text: "Lean constant" }))),
    h("tbody", {}, rows)));
}

// ---------------------------------------------------------------- stage renderers

function renderStage1(v, rawData) {
  const out = [];
  out.push(block("Names found in the sentence", proseWithMentions(v.prose, v.entities)));
  if (!v.entities.length) return out;
  const members = v.entities.filter((e) => e.origin.startsWith("member of the list"));
  out.push(block(h("span", {}, "Each name and the atlas entry it was linked to", h("span", { class: "adv", text: ", with its Lean constant" })), entityTable(v.entities.filter((e) => !members.includes(e))),
    members.length ? h("p", { class: "small", text: `${members.length} more names, one per member of a list the claim covers, are shown with the list below; each was matched by exact atlas name.` }) : null,
    xp("A constant is named from the atlas identifier, never from the prose, so a statement cannot carry a reading in a name.")));
  for (const s of v.sets) {
    out.push(block(`Certified list ${s.name}`,
      h("p", {}, `${plural(s.members.length, "cell type")} that the claim speaks about as a group (“every”, “no”, “among”). `,
        s.certificate_id ? h("span", { class: "adv" }, "Certificate ", h("code", { text: s.certificate_id }), ".") : null),
      h("div", { class: "chips" }, s.members.map((m) => h("span", { class: "chip", title: "Lean constant " + m.lean_name }, m.label, h("span", { class: "cm adv", text: "  " + m.lean_name }))))));
  }
  const notes = [];
  if (v.notes.c4_gene) {
    const n = v.notes.c4_gene;
    notes.push(h("p", {}, `The prose names no gene. Rule fixed in advance: ${n.rule}. ${n.genes_passing_in_every_present_subclass} genes pass Expressed in every present subclass; the rule picks `, h("b", { text: n.chosen || "none" }), "."));
  }
  if (v.notes.comparison_set_rule) notes.push(h("p", {}, "Comparison set: " + v.notes.comparison_set_rule + "."));
  if (notes.length) out.push(block("Choices made here", notes));
  const sc = v.scope || {};
  out.push(adv(block("Dataset and protocol", kv([
    ["Scope", sc.cells ? `${sc.cells.toLocaleString()} cells, ${plural(sc.donors, "donor")}, chemistry ${(sc.chemistry || []).join(", ")}, ${plural((sc.genotypes || []).length, "genotype")}` : ""],
    ["Selection", h("code", { text: v.selection_rule })], ["Manifest", h("code", { text: v.manifest })],
    ["Protocol hash", h("code", { title: v.protocol_hash, text: short(v.protocol_hash, 16) })],
    ["Reading", sc.statement]]))));
  out.push(raw("entities and dataset fields of the claim record", [["entities", rawData.entities], ["dataset", rawData.dataset]]));
  return out;
}

function statementCols(v) {
  return h("div", { class: "cols stmt-cols" },
    block("The formal statement (Lean)", h("div", { class: "lean box" }, statementBlock(v.statement, v.constants))),
    block("The sentence, and the formal statement read back in words", h("p", { class: "quote small-quote", text: v.prose }),
      h("div", { class: "sub-lab", text: "Read back (back-translation)" }), backTranslation(v.back_translation),
      h("p", { class: "small adv", text: "Written by the autoformalizer. Protocol field names are replaced by the values in config/protocol.toml." }),
      h("details", { class: "adv" }, h("summary", {}, "All protocol values"),
        h("div", { class: "chips" }, Object.entries(v.protocol_fields).map(([k, val]) => h("span", { class: "chip", text: `${k} = ${val}` }))))));
}

function renderStage2(v, rawData) {
  const out = [];
  if (v.elaborates === null) return [block("The sentence (no formal statement was written for it)", h("p", { class: "quote", text: v.prose }))];
  out.push(statementCols(v), ...modelNotes(v.statement, v.constants, true));
  const origin = v.statement.origin === "gold" ? "the gold file (hand-written; what the autoformalizer is expected to produce)" : "the model (untrusted)";
  out.push(v.elaborates
    ? h("div", { class: "callout ok adv" }, h("b", { text: "The statement elaborates. " }), h("span", {},
        `Source of the statement: ${origin}. `, isReplay() ? (v.cached ? "In the saved run the elaboration result was read from the bridge's cache." : "Elaborated in the saved run.")
          : v.cached ? "Elaboration result read from the cache (unchanged text, toolchain and library)." : "Elaborated just now."))
    : h("div", { class: "callout bad" }, h("b", { text: "The statement does not elaborate. " }), "The reviewer is not asked to judge it."));
  out.push(raw("the statement file the bridge wrote, and the elaborator's output", [
    ["Statement file", v.lean_file], ["Elaborator output", v.elaboration_output || "(no output)"], ["statement field of the claim record", rawData.statement]]));
  return out;
}

function renderReviewRequest(v, run) {
  const notes = h("textarea", { rows: "3", id: "rv-notes", placeholder: "What you read each phrase as; what was added or lost." });
  const who = h("input", { type: "text", id: "rv-who", placeholder: "name or role", value: localStorage.getItem("biolib-reviewer") || "" });
  const error = h("p", { class: "small", role: "alert" });
  const buttons = [];
  const send = async (body) => {
    buttons.forEach((b) => (b.disabled = true));
    error.textContent = "";
    if (body.reviewer) localStorage.setItem("biolib-reviewer", body.reviewer);
    const r = await fetch(`/api/runs/${run.id}/review`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) { error.textContent = (await r.json()).detail || "The decision was not accepted."; buttons.forEach((b) => (b.disabled = false)); }
  };
  const verdict = (name, gloss) => {
    const b = h("button", { type: "button", class: "v-" + name, onclick: () => send({ verdict: name, notes: notes.value, reviewer: who.value }) },
      h("span", { text: name }), h("small", { text: gloss }));
    buttons.push(b);
    return b;
  };
  const form = h("div", { class: "review-form" },
    h("p", { class: "small", text: "Does the formal statement, as read back above, say what the sentence says?" }),
    h("div", { class: "verdicts", role: "group", "aria-label": "Fidelity verdict" },
      verdict("faithful", "Same meaning. The statement is frozen by hash and the run continues."),
      verdict("changed", "The statement says something else. The claim stops here."),
      verdict("ambiguous", "The prose does not fix this reading. The claim stops here.")),
    h("div", { class: "fields" }, h("label", {}, "Notes", notes), h("label", {}, "Reviewer", who)), error);
  if (!v.recorded.available && v.recorded.note) form.append(h("div", { class: "recorded" }, h("span", { text: v.recorded.note })));
  if (v.recorded.available && !v.recorded.faithful) {
    const b = h("button", { type: "button", onclick: () => send({ use_recorded: true }) }, "Apply the recorded decision");
    buttons.push(b);
    form.append(h("div", { class: "recorded" }, b,
      h("span", {}, "A decision for this reference claim is recorded in claims/reference_claims.json, by: ", h("b", { text: v.recorded.reviewer }), ". It is not \u201cfaithful\u201d, so applying it stops the claim here.")));
  }
  // The default: go on. With a recorded "faithful" decision that decision is used; without
  // one, fidelity is assumed and the report says so.
  const go = h("button", { type: "button", class: "primary", id: "rv-continue", onclick: () => send({ assume: true }) },
    v.recorded.faithful ? "Continue with the recorded decision (faithful)" : "Continue, fidelity assumed");
  buttons.push(go);
  const first = h("div", { class: "review-form continue" },
    h("p", { class: "q", text: "Continue without reviewing" }),
    h("div", { class: "recorded" }, go, v.recorded.faithful
      ? h("span", {}, "A \u201cfaithful\u201d decision for this statement is recorded in claims/reference_claims.json, by: ", h("b", { text: v.recorded.reviewer }), ". The run uses it.")
      : h("span", {}, "Nobody has accepted this statement as faithful. The run goes on with ", h("b", { text: "fidelity assumed, not reviewed" }),
          "; that assumption is listed under \u201cRests on\u201d, so the level cannot be \u201cverified\u201d.")));
  form.prepend(h("p", { class: "q", text: "Or review it yourself" }));
  return [first, 
    h("div", { class: "cols" }, block("The sentence", proseWithMentions(v.prose, v.entities)), block("The formal statement read back in words (back-translation)", backTranslation(v.back_translation))),
    adv(block("The formal statement (Lean), as in stage 2", h("div", { class: "lean box" }, statementBlock(v.statement, v.constants)))),
    simpleOnly(h("p", { class: "small", text: "The formal statement and the linked names are in stages 2 and 1 above." })),
    ...modelNotes(v.statement, v.constants),
    adv(block("Entity bindings, as in stage 1", entityTable(v.entities.filter((e) => e.match_rule !== "pinned")),
      h("details", { class: "adv" }, h("summary", {}, "Protocol values the statement's predicates use"),
        h("div", { class: "chips" }, Object.entries(v.protocol_fields).map(([k, val]) => h("span", { class: "chip", text: `${k} = ${val}` })))))),
    form];
}

function renderStage3(v, rawData) {
  const r = v.review;
  const kind = { faithful: "ok", changed: "bad", ambiguous: "open" }[r.verdict] || "skip";
  const out = v.fidelity_assumed ? [h("div", { class: "callout assumed", role: "note" },
    h("p", {}, "Fidelity: ", badge("assumed", "assumed, not reviewed"), " Nobody accepted this statement as saying what the prose said. " +
      "The run went on anyway, with fidelity as a declared assumption; it is listed under \u201cRests on\u201d and the level cannot be \u201cverified\u201d."))]
  : [h("div", { class: "callout " + (r.verdict ? kind : "open") + (r.verdict === "faithful" ? " xp" : "") },
    h("p", {}, "Fidelity: ", badge(r.verdict ? kind : "open", r.verdict || "not reviewed"), " ",
      r.verdict === "faithful" ? "The statement says what the prose said, in this reviewer's judgement."
        : r.verdict ? "The reviewer did not accept the statement as what the prose said, so the claim stops here. Nothing was changed to recover it."
        : "No fidelity decision applies to this statement, so the claim stops here. " + (v.stop_reason || "")))];
  out.push(kv([
    ["Reviewer", r.reviewer, true],
    ["Decision", v.fidelity_assumed ? "none: fidelity assumed, not reviewed" : r.recorded ? "recorded decision, read from claims/reference_claims.json (not made in this session)" : `made in this session${r.seconds_statement !== null ? `, ${r.seconds_statement} s after the statement was shown` : ""}`, true],
    ["Notes", r.notes || "(none)"],
    ["Frozen statement", v.hash ? h("span", {}, "SHA-256 ", h("code", { title: v.hash, text: short(v.hash, 20) }), ". It covers the statement text, the entity bindings and the generated constants; the bridge refuses to check anything whose hash differs.") : "not frozen: only a faithful statement is frozen", true]]));
  if (v.hash) out.push(simpleOnly(xp("The statement is now frozen by hash: later stages cannot edit it.")));
  out.push(raw("review field of the claim record", [["review", rawData]]));
  return out;
}

function sweepBlock(sweep, reference, label) {
  const entries = Object.entries(sweep || {});
  if (!entries.length) return null;
  const diff = entries.filter(([, val]) => String(val) !== String(reference));
  const chips = h("div", { class: "chips" }, entries.map(([k, val]) =>
    h("span", { class: "chip" + (String(val) !== String(reference) ? " diff" : ""), text: `${k}: ${val}` })));
  const summary = diff.length
    ? `Threshold sweep: ${diff.length} of ${entries.length} settings change the ${label} (reference: ${reference})`
    : `Threshold sweep: the ${label} is the same at all ${entries.length} settings (${reference})`;
  return h("details", diff.length ? { open: true, class: "adv" } : { class: "adv" }, h("summary", {}, summary), chips,
    xp("One value changed at a time around the reference protocol. The sweep informs the reader; it does not change the status."));
}

function meter(k, n, lo, hi, kind) {
  if (!n) return null;
  const m = h("div", { class: "meter " + kind, role: "img", "aria-label": `${pct(k, n)} of cells; gap band from ${lo}% to ${hi}%` });
  const fill = h("div", { class: "fill" }); fill.style.width = (100 * k / n) + "%";
  const band = h("div", { class: "band" }); band.style.left = lo + "%"; band.style.width = (hi - lo) + "%";
  const t1 = h("span", { class: "tick", text: `≤ ${lo}%` }); t1.style.left = lo + "%";
  const t2 = h("span", { class: "tick", text: `≥ ${hi}%` }); t2.style.left = hi + "%";
  m.append(fill, band, t1, t2);
  return m;
}

function certificateDetails(ids, certs) {
  return (ids || []).filter((id) => certs[id]).map((id) => {
    const c = certs[id];
    return h("details", { class: "adv" }, h("summary", {}, `Certificate ${id} · ${c.predicate.name || ""}`),
      h("div", { class: "inner" }, lean(c.proposition, null, { box: true }),
        kv([["Decision rule", c.decision_rule],
          ["Quantities", c.quantities.map((q) => `${q.name}: ${Array.isArray(q.value) ? q.value.join(" → ") : q.value} ${q.unit || ""}`).join("; ")],
          ["Lean axiom", h("code", { text: c.lean_name })],
          ["Checker source hash", h("code", { title: c.checker_source_hash, text: short(c.checker_source_hash, 16) })]])));
  });
}

function evidenceFor(item, v) {
  const n = item.numbers || {}, f = v.protocol_fields, kind = (STATUS[item.status] || ["skip"])[0], out = [];
  if ("cells_at_or_above_theta" in n) {
    out.push(h("p", { class: "count" }, h("b", { text: `${n.cells_at_or_above_theta} of ${n.cells}` }),
      ` cells have at least ${n.theta} raw counts of the gene (${pct(n.cells_at_or_above_theta, n.cells)}), from `, h("b", { text: String(n.donors) }), ` donors. The data checker reads this as: ${n.verdict}.`));
    out.push(meter(n.cells_at_or_above_theta, n.cells, f.notExpressedPct, f.expressedPct, kind));
    out.push(h("p", { class: "small adv", text: `Protocol: Expressed needs at least ${f.expressedPct}% of at least ${f.minCells} cells from at least ${f.minDonors} donors; NotExpressed needs at most ${f.notExpressedPct}%. Between the two (hatched) neither holds.` }));
    if (n.per_donor) out.push(h("p", { class: "small adv" }, "Per donor: " + Object.entries(n.per_donor).map(([d, [k, m]]) => `${d}: ${k} of ${m}`).join("; ") + "."));
    out.push(sweepBlock(n.sweep, n.verdict, "reading"));
  } else if ("k" in n && "n" in n) {
    out.push(h("p", { class: "count" }, h("b", { text: `${n.k} of ${n.n}` }), ` cells have both genes at or above the count threshold (${pct(n.k, n.n)})${n.donors ? `, ${n.donors} donors` : ""}. The data checker reads this as: ${n.status}.`));
    out.push(meter(n.k, n.n, f.notCoexprPct, f.coexprPct, kind));
    out.push(sweepBlock(n.sweep, n.status, "reading"));
  } else if ("present" in n) {
    out.push(h("p", { class: "count" }, h("b", { text: String(n.present) }), ` subclasses meet the presence floors (at least ${f.minCells} cells from at least ${f.minDonors} donors).`));
    if (n.sweep && n.sweep.present_count) out.push(sweepBlock(n.sweep.present_count, n.present, "number present"));
  } else if (Array.isArray(n.rows)) {
    out.push(xp("A quantified premise takes the worst status of its members."));
    const table = h("div", { class: "table-scroll" }, h("table", {},
      h("thead", {}, h("tr", {}, h("th", { text: "Cell type" }), h("th", { text: "Cells at or above θ" }), h("th", { text: "Donors" }), h("th", { text: "Status" }))),
      h("tbody", {}, n.rows.map((r) => h("tr", {}, h("td", { text: r.cell_type }), h("td", { class: "num", text: `${r.k} of ${r.n} (${pct(r.k, r.n)})` }),
        h("td", { class: "num", text: String(r.donors) }), h("td", {}, statusBadge(r.status)))))));
    // a long list whose members are all certified folds to one line; any other status keeps every row in view
    const allCertified = n.rows.every((r) => r.status === "certified");
    out.push(allCertified && n.rows.length > 6
      ? h("details", { class: "rows" }, h("summary", {}, `All ${n.rows.length} members certified: show the counts`), table) : table);
  } else if (Array.isArray(n.path)) {
    out.push(h("p", { class: "count" }, "Parent links in the atlas region hierarchy: ", h("b", { text: n.path.join(" → ") }), ". One certificate per link."));
  } else if ("run_record" in n) {
    const known = ["run_record", "emitter", "hashes_recomputed", "reason"];
    out.push(adv(kv([["Run record", h("code", { text: n.run_record })], ["Emitter", n.emitter],
      ["Matrix hashes recomputed", "hashes_recomputed" in n && n.hashes_recomputed !== null ? (n.hashes_recomputed ? "yes: rebuilt from the pinned data" : "no: taken as recorded") : ""],
      ...Object.entries(n).filter(([k]) => !known.includes(k)).map(([k, val]) => [k.replaceAll("_", " "), typeof val === "object" ? JSON.stringify(val) : String(val)])])));
  } else if (Object.keys(n).length) {
    out.push(h("pre", { class: "raw adv", text: JSON.stringify(n, null, 2) }));
  }
  return out;
}

/* A checker's reason that ends in a Lean proposition ("...establish the opposite: NotExpressed protocol_ref ...")
   is cut before the proposition in Simple; Advanced shows it whole. */
function reasonText(reason) {
  const m = /^(.+?): (?:¬\s*)?[A-Z][A-Za-z]+ \S*(?:_|\d)\S*/.exec(reason || "");
  return m ? [simpleOnly(h("span", { text: m[1] + "." })), adv(h("span", { text: reason + "." }))] : [reason + "."];
}

function premiseCard(item, v, isAux) {
  const kind = (STATUS[item.status] || ["skip"])[0];
  const card = h("div", { class: "premise " + kind },
    h("div", { class: "premise-head" }, h("span", { class: "name", text: item.name }), statusBadge(item.status),
      item.implicit ? h("span", { class: "tag", text: "implicit: made explicit by the formalization" }) : null,
      isAux ? h("span", { class: "tag", text: "not a premise of the claim" }) : null),
    lean(item.prop, v.constants), item.note ? h("p", { class: "small", text: item.note }) : null);
  card.append(...evidenceFor(item, v).filter(Boolean));
  if (item.status === "assumed") {
    card.append(h("p", {}, h("b", { text: `Assumed (${item.assumption_kind}). ` }), item.reason + ". ",
      h("span", { class: "adv" }, "It enters the soundness theorem as the axiom ", h("code", { text: "Assumed." + item.assumed_name }), " and is listed under “Rests on”.")));
  } else if (item.reason) {
    card.append(h("p", {}, h("b", { text: item.status === "indeterminate" ? "Why indeterminate: " : "Data checker's note: " }), reasonText(item.reason)));
  }
  if (item.diagnostic) {
    const d = item.diagnostic;
    card.append(h("p", {}, h("b", { text: "Diagnostic: " }), `${d.name}${d.value ? " = " + d.value : ""}; reading: `,
      badge({ supports: "ok", adverse: "bad", neutral: "skip", "not run": "skip" }[d.reading] || "skip", d.reading),
      h("span", { class: "xp", text: " A diagnostic informs the reader; it never turns an assumption into a certificate." })));
  }
  const ids = (item.certificate_ids && item.certificate_ids.length) ? item.certificate_ids : (item.certificate_id ? [item.certificate_id] : []);
  card.append(...certificateDetails(ids, v.certificates));
  if (item.discharge) card.append(h("details", { class: "adv" }, h("summary", {}, "How the soundness theorem discharges it"),
    lean(item.discharge, v.constants, { box: true }),
    h("p", { class: "small", text: "A term the bridge writes from this claim's certificates and proved library rules; where it says “by decide” the kernel evaluates the protocol's thresholds on the certified counts." })));
  return card;
}

function lineageBlock(items) {
  if (!items || !items.length) return null;
  return block("Run-record lineage checks", h("div", { class: "premise-list" }, items.map((e) => {
    const kind = (STATUS[e.status] || ["skip"])[0];
    return h("div", { class: "premise " + kind },
      h("div", { class: "premise-head" }, h("span", { class: "name", text: e.check }), statusBadge(e.status)),
      h("p", {}, e.reason + "."),
      h("p", { class: "small" }, `Run record ${e.run_record}; emitter: ${e.emitter}.` + (e.note ? ` ${e.note[0].toUpperCase()}${e.note.slice(1)}.` : "")));
  })), xp("Read from the run record's lineage: which matrix the grouping was computed from and which matrix the test used."));
}

function renderStage4(v, rawData) {
  const out = [];
  const counts = Object.entries(v.status_counts);
  void counts;        // the counts by status are the stage's head line; each card below carries its own status
  const cards = v.premises.map((p) => premiseCard(p, v, false));
  for (const p of v.params) {
    cards.push(h("div", { class: "premise assumed" },
      h("div", { class: "premise-head" }, h("span", { class: "name", text: p.name }), statusBadge("assumed"), h("span", { class: "tag", text: "model parameter" })),
      lean(p.type, v.constants),
      h("p", {}, h("b", { text: `Assumed (${p.kind}). ` }), p.note + ". It enters the soundness theorem as the axiom ", h("code", { text: "Assumed." + p.assumed_name }), ".")));
  }
  out.push(block("Each premise, checked against the data", cards.length ? h("div", { class: "premise-list" }, cards)
    : h("p", { class: "callout", text: "The statement has no premises, so no data checker ran for one." })));
  if (v.aux_facts.length > 3) {
    const f = v.protocol_fields;
    out.push(block("Other facts the derivation uses (auxiliary certified facts)", h("p", { class: "small", text: `One certified count per member of the list, for the derivation to use. Gap band: above ${f.notCoexprPct}% and below ${f.coexprPct}%.` }),
      h("div", { class: "table-scroll" }, h("table", {},
        h("thead", {}, h("tr", {}, h("th", { text: "Fact" }), h("th", { text: "Cell type" }), h("th", { text: "Cells with both genes" }), h("th", { text: "Status" }), h("th", { class: "adv", text: "Certificate" }))),
        h("tbody", {}, v.aux_facts.map((a) => h("tr", {}, h("td", { class: "num", text: a.name }),
          h("td", {}, (v.constants[a.label] || {}).label || a.numbers.name || a.label),
          h("td", { class: "num", text: "k" in a.numbers ? `${a.numbers.k} of ${a.numbers.n} (${pct(a.numbers.k, a.numbers.n)})` : "" }),
          h("td", {}, statusBadge(a.status), a.reason ? h("div", { class: "small", text: a.reason }) : null),
          h("td", { class: "num adv", text: a.certificate_id || (a.certificate_ids || []).join(", ") }))))))));
  } else if (v.aux_facts.length) {
    out.push(block("Other facts the derivation uses (auxiliary certified facts)", h("div", { class: "premise-list" }, v.aux_facts.map((a) => premiseCard(a, v, true)))));
  }
  out.push(lineageBlock(v.process_evidence));
  if (v.declared_assumptions.length) out.push(block("Declared assumptions (informal; not Lean propositions)",
    h("ul", { class: "plain" }, v.declared_assumptions.map((a) => h("li", { text: a }))),
    h("p", { class: "small", text: "Any entry here caps the claim at “established under listed assumptions”." })));
  out.push(raw("premises, auxiliary facts, lineage checks and full certificates", [["premises", rawData.premises], ["auxiliary facts", rawData.aux_facts],
    ["process evidence", rawData.process_evidence], ["certificates", rawData.certificates]]));
  return out.filter(Boolean);
}

const AXIOM_KIND = { certificate: "ok", "assumed premise": "assumed", "standard axiom": "skip", unknown: "bad" };
function axiomList(axioms) {
  return h("ul", { class: "axioms" }, axioms.map((a) => h("li", {},
    badge(AXIOM_KIND[a.tag] || "open", a.tag), h("span", { class: "ax", text: a.axiom }),
    a.detail ? h("span", { class: "detail", text: a.detail }) : null)));
}

function renderStage5(v, rawData) {
  const out = [], derived = v.verdict === "c derived" || v.verdict === "not c derived";
  const added = (v.added_premises || []).length ? block("Premises a derivation would need added (the claim did not state them)",
    v.added_premises.map((a) => h("div", { class: "premise " + ((STATUS[a.status] || ["skip"])[0]), "data-status": a.status || "" },
      h("div", { class: "premise-head" }, a.name ? h("span", { class: "name", text: a.name }) : null, a.status ? statusBadge(a.status) : null),
      h("p", { text: a.reading || a.plain || a.note || a.description || a.text || a.prop || JSON.stringify(a) }),
      a.prop && (a.reading || a.plain || a.note || a.description || a.text) ? adv(lean(a.prop, v.constants)) : null,
      a.reason || a.detail ? h("p", { class: "small", text: a.reason || a.detail }) : null)),
    h("p", { class: "small", text: "An added premise is not part of the claim as stated. Its status comes from a data checker, as for any premise." })) : null;
  if (v.verdict === "none found") {
    out.push(h("div", { class: "callout open" }, h("b", { text: "No derivation found from the stated premises. " }), v.reason + "."),
      h("p", { class: "small" }, "“None found” is an abstention, not evidence that the argument is invalid.",
        v.reached_lean ? null : h("span", { class: "adv", text: " No proof body was handed to the bridge, so the kernel did not run on the claim as stated." })));
    if (added) out.push(added);
    out.push(raw("derivation field of the claim record", [["derivation", rawData]]));
    return out;
  }
  if (added) out.push(added);
  const target = v.target === "not c" ? "¬c, the negation of the conclusion" : v.target === "not rule" ? "¬(the statement as a rule for every case it covers), by a counterexample" : "c, the conclusion";
  out.push(block(h("span", {}, "Derivation ", h("small", {}, `of ${target} · proposed by ${v.origin === "gold" ? "the gold file" : "the model"} (untrusted)`, h("span", { class: "adv", text: ` · attempt ${v.attempts}` }))),
    lean(v.proof_body, v.constants, { box: true }),
    xp("Only this proof body comes from the autoformalizer. The bridge writes the imports, the certificate axioms and the theorem headers from the frozen statement.")));
  const res = h("div", { class: "results" });
  res.append(h("div", { class: "result wide" + (v.verdict === "c derived" ? " adv" : "") }, h("h5", { text: "Kernel check" }),
    derived
      ? h("p", {}, badge("ok", v.verdict === "c derived" ? "c derived" : "¬c derived"), " ",
          simpleOnly(h("span", { text: "The kernel checked the derivation." })), h("span", { class: "adv" },
          isReplay() ? (v.cached ? "In the saved run this result was read from the bridge's cache: the kernel had checked the same files in a run before it. Nothing was checked for this replay."
              : `The kernel checked the derivation in the saved run (${v.elapsed_seconds} s). Nothing was checked for this replay.`)
            : v.cached ? h("span", {}, "The kernel checked this derivation in an earlier run. ", h("b", { text: "Result read from the cache: the generated files, toolchain, library and registry are unchanged, so the kernel did not run this time." }))
            : `The kernel checked the derivation. Fresh check, ${v.elapsed_seconds} s.`))
      : h("p", {}, badge("bad", v.verdict), " " + (v.reason || "") + (v.reached_lean ? "" : " The bridge refused the proof body before Lean ran.")),
    derived && v.verdict === "not c derived" ? h("p", { class: "small", text: v.target === "not rule" ? (v.note || "A counterexample to the general rule; nothing is decided about the particular case.") : "The conclusion is false under the library's definitions, given the certified facts used. This is a statement about the library's definitions and this dataset." }) : null));
  if (v.reached_lean) {
    res.append(h("div", { class: "result adv" }, h("h5", { text: "Validity theorem (claim_valid): axioms" }),
      v.axioms_valid.length ? h("ul", { class: "plain" }, v.axioms_valid.map((a) => h("li", {}, h("code", { text: a }))))
        : h("p", { text: derived ? "None. The derivation holds from the premises as hypotheses alone." : "Not available." })));
    res.append(h("div", { class: "result" }, h("h5", { text: "Second, independent check (leanchecker replay)" }),
      h("p", {}, v.replay === "passed" ? badge("ok", "passed") : badge(v.replay ? "open" : "skip", v.replay || "not run"),
        h("span", { class: "xp", text: " The compiled claim file replayed through the kernel, independently of the elaborator that produced it." }))));
    res.append(h("div", { class: "result wide" + (v.soundness_theorem ? " adv" : "") }, h("h5", { text: "Soundness theorem (claim_sound): what the conclusion rests on" }),
      !v.soundness_theorem
        ? h("p", {}, badge("open", "not generated"), " No soundness theorem, because a premise or auxiliary fact is indeterminate: there is nothing to discharge that hypothesis with. Only validity was checked.")
        : v.axioms_sound.length ? axiomList(v.axioms_sound) : h("p", { text: derived ? "No axioms." : "Not available." })));
    res.append(h("div", { class: "result" + (v.unused_premises.length ? "" : " adv") }, h("h5", { text: "Unused premises" }),
      v.unused_premises.length
        ? h("p", {}, badge("open", "unused"), " ", v.unused_premises.map((n) => h("code", { text: n + " " })), "The derivation does not use " + (v.unused_premises.length === 1 ? "this premise." : "these premises."))
        : h("p", { text: "None: the derivation uses every premise." })));
    res.append(h("div", { class: "result adv" }, h("h5", { text: "Registry rules the derivation names" }),
      v.rules_used.length ? h("ul", { class: "plain" }, v.rules_used.map((r) => h("li", {}, h("code", { text: r.rule }), h("span", { class: "tag", text: r.tag }))))
        : h("p", { text: "None." })));
  }
  out.push(res);
  out.push(raw("the claim file the bridge assembled, the audit file, and Lean's output", [
    ["Claim file", v.claim_file], ["Audit file", v.audit_file], ["Kernel and audit output", v.kernel_output], ["derivation field of the claim record", rawData]]));
  return out;
}

/* "Rests on" for the Simple view: how many certificates, and every assumption by name in
   plain words. Nothing the conclusion rests on beyond data certificates and Lean's standard
   axioms is left out. */
function restsPlain(axioms, ro, run, why) {
  const s4 = (run.views && run.views[4]) || { premises: [], params: [] };
  const words = (a) => {
    const name = a.axiom.replace("Assumed.", "");
    const p = s4.premises.find((x) => x.assumed_name === name);
    if (p) return `${p.assumption_kind} assumption (premise ${p.name}): ${p.note || p.reason}`;
    return (a.detail || a.axiom).replace(/^(\w[\w ]*): /, "$1 assumption: ");
  };
  const certs = axioms.filter((a) => a.tag === "certificate").length;
  const items = [];
  if (certs) items.push(h("li", {}, badge("ok", "certified"), ` ${plural(certs, "certificate")} issued by data checkers for this claim`));
  for (const a of axioms.filter((x) => x.tag === "assumed premise")) items.push(h("li", {}, badge("assumed", "assumed"), " " + words(a)));
  for (const a of axioms.filter((x) => !["certificate", "assumed premise", "standard axiom"].includes(x.tag)))
    items.push(h("li", {}, badge(AXIOM_KIND[a.tag] || "open", a.tag), " ", h("code", { text: a.axiom }), a.tag === "unknown" ? "" : ": a rule of the library that is taken as given, not derived"));
  for (const d of (ro.declared_assumptions || []).filter((x) => !x.startsWith("Fidelity is assumed"))) items.push(h("li", {}, badge("assumed", "declared assumption"), " " + d));
  if (!items.length) return h("p", { text: axioms.length ? "Nothing beyond Lean's standard axioms." : "Nothing: the conclusion was not derived from the stated premises, so there is nothing for it to rest on." + (why ? " The reason is in the “Why” line above." : "") });
  return h("ul", { class: "plain rests-plain" }, items);
}

/* The verdict block's data: built by the server for this run, or, for a run saved before the
   block existed, built when the saved run was read. */
function verdictOf(v, run) {
  return (run && run.replay && run.replay.verdict) || (v && v.verdict)
    || { outcome: v.outcome || v.level, accepted: Boolean(v.accepted), headline: v.level, tone: v.accepted === "verified" ? "ok" : v.accepted ? "assumed" : "none",
      level: v.level, level_adds: true, cautions: [], rests: null, truth: null };
}

function renderStage6(v, rawData, run, ev) {
  const out = [verdictBlock(verdictOf(v, run)), h("p", { class: "small five-lead", text: "The same result in the report's five parts:" })];
  const ro = v.rests_on || {}, rests = h("div", { class: "rests" });
  const axioms = ro.axioms || [];
  if (v.fidelity_assumed) rests.append(h("div", { class: "callout assumed", role: "note" },
    h("p", {}, badge("assumed", "fidelity assumed, not reviewed"), " " + v.fidelity_assumption)));
  rests.append(simpleOnly(restsPlain(axioms, ro, run, verdictOf(v, run).why)));
  rests.append(h("div", { class: "adv" }, h("h5", { text: "Axioms of the soundness theorem" }),
    axioms.length ? axiomList(axioms) : h("p", { class: "small", text: "None listed: this claim has no soundness theorem (it stopped, no derivation was found, or a premise is indeterminate)." })));
  if ((ro.declared_assumptions || []).length) rests.append(h("div", { class: "adv" }, h("h5", { text: "Declared assumptions" }), h("ul", { class: "plain" }, ro.declared_assumptions.map((a) => h("li", { text: a })))));
  if ((ro.diagnostics || []).length) rests.append(h("div", {}, h("h5", { text: "Diagnostics on assumed premises" }),
    h("ul", { class: "plain" }, ro.diagnostics.map((d) => h("li", {}, `${d.premise}: ${d.name}${d.value ? " = " + d.value : ""}; reading: `,
      badge({ supports: "ok", adverse: "bad" }[d.reading] || "skip", d.reading))))));
  if ((ro.registry_rules_used || []).length) rests.append(h("div", { class: "adv" }, h("h5", { text: "Registry rules used (these add no axiom)" }),
    h("div", { class: "chips" }, ro.registry_rules_used.map((r) => h("span", { class: "chip", text: `${r.rule} · ${r.tag}` })))));
  if ((ro.unused_premises || []).length) rests.append(h("div", {}, h("h5", { text: "Unused premises" }), h("p", { text: ro.unused_premises.join(", ") })));
  out.push(h("dl", { class: "five" },
    h("dt", { text: "Meaning" }), h("dd", {}, v.meaning),
    h("dt", { text: "Evidence" }), h("dd", {}, v.evidence, v.indeterminate.length ? h("div", { class: "small", text: "Indeterminate: " + v.indeterminate.join(", ") }) : null),
    h("dt", { text: "Derivation" }), h("dd", {}, v.derivation),
    h("dt", { text: "Rests on" }), h("dd", {}, rests)));
  out.push(lineageBlock(ro.process_evidence));
  out.push(adv(block("Summary", h("p", { text: v.summary }))));
  const extra = [];
  if (v.kernel_contribution) extra.push(["What the kernel-checked derivation contributed", v.kernel_contribution]);
  extra.push(["Where each result came from", Object.entries(v.mode).map(([k, val]) => `${k}: ${val}`).join("; ")]);
  if (v.expected) extra.push(["Outcome the spec expected", v.expected]);
  out.push(adv(kv(extra)));
  out.push(h("p", { class: "small adv", text: v.trusted }));
  out.push(h("p", { class: "small adv" }, "Whole claim record: ", h("a", { href: run.recordUrl, target: "_blank", rel: "noopener", text: "open as JSON" }),
    ev.record_file && !run.replay ? ` · saved to ${ev.record_file}` : run.replay ? " (as saved with this run)" : ""));
  out.push(raw("report field of the claim record", [["report", rawData]]));
  return out.filter(Boolean);
}

// The titles shown; a run saved earlier carries the titles of its day ("Resolve"), so the page keeps its own.
const STAGE_TITLE = { 1: "Link the names", 2: "Formalize", 3: "Review fidelity", 4: "Check premises", 5: "Derive and check", 6: "Report" };
const RENDER = { 1: renderStage1, 2: renderStage2, 3: renderStage3, 4: renderStage4, 5: renderStage5, 6: renderStage6 };
const STATE_LABEL = { pending: ["skip", "waiting"], running: ["run", "running"], review: ["run", "your decision needed"],
  done: ["ok", "done"], stopped: ["bad", "stopped here"], skipped: ["skip", "not run"] };

// ---------------------------------------------------------------- the run

let current = null;      // { id, source, stages: {n: {...dom}}, timer, recordUrl, replay }
const isReplay = () => Boolean(current && current.replay);
const when = (iso) => (iso || "").replace("T", " ").replace(/:\d\dZ$/, " UTC");

function announce(text) { $("announce").textContent = text; }

const explainOn = () => document.documentElement.classList.contains("explain-on");

/* A stage card: number, title, one result line, and the body. What the stage does is one click
   away ("What this step does"), or open everywhere with "Show explanations". The rail in the
   top bar has one link per stage with its state as a glyph and in words. */
function buildTimeline(stages) {
  const tl = $("timeline"), rail = $("rail");
  tl.replaceChildren(); rail.replaceChildren();
  const dom = {};
  for (const n of [1, 2, 3, 4, 5, 6]) {
    const s = { ...stages[n], title: STAGE_TITLE[n] || stages[n].title };
    const li = h("li", { class: "stage", id: "stage-" + n, "data-state": "pending" });
    const state = h("span", { class: "state" }), headline = h("p", { class: "headline", text: "Waiting for the earlier stages." }), meta = h("span", { class: "meta adv" });
    const body = h("div", { class: "stage-body" });
    const does = h("p", { class: "does", id: `stage-${n}-does`, hidden: !explainOn() }, s.does, h("span", { class: "stops", text: "Stops the claim when: " + s.stops_when + "." }));
    const what = h("button", { type: "button", class: "what", "aria-expanded": String(explainOn()), "aria-controls": does.id,
      onclick: () => { does.hidden = !does.hidden; what.setAttribute("aria-expanded", String(!does.hidden)); } },
      h("span", { class: "q", "aria-hidden": "true", text: "?" }), "What this step does");
    li.append(h("section", { class: "card", "aria-labelledby": `stage-${n}-h` },
      h("div", { class: "stage-head" }, h("span", { class: "n", "aria-hidden": "true", text: String(n) }),
        h("div", { class: "head-main" }, h("h3", { id: `stage-${n}-h` }, h("span", { class: "sr-only", text: `Stage ${n}: ` }), s.title), state, headline),
        meta, what),
      does, body));
    tl.append(li);
    const railGlyph = h("span", { class: "g", "aria-hidden": "true" }), railState = h("span", { class: "sr-only", "aria-hidden": "true" });
    const railLi = h("li", { "data-state": "pending" }, h("a", { href: "#stage-" + n, title: `Stage ${n}: ${s.title}` },
      h("span", { class: "n", text: String(n) }), railGlyph, h("span", { class: "t", text: s.title }), railState));
    rail.append(railLi);
    dom[n] = { li, state, headline, meta, body, railLi, railGlyph, railState, messages: [], name: `Stage ${n}, ${s.title}` };
    setState(dom[n], "pending");
  }
  return dom;
}

/* A stage that finished is not thereby a success: an indeterminate premise, "none found" or a
   "neither" level gets its own tone, so the header does not show a green tick for it. */
function toneOf(ev) {
  const v = ev.view || {};
  if (ev.state !== "done") return "";
  if (ev.stage === 1) return (v.entities || []).some((e) => e.not_linked) ? "open" : "ok";
  if (ev.stage === 3) return v.fidelity_assumed ? "assumed" : "ok";
  if (ev.stage === 4) return v.status_counts.contradicted ? "bad" : v.status_counts.indeterminate ? "open"
    : (v.process_evidence || []).some((e) => e.status !== "certified") ? "open" : v.status_counts.assumed ? "assumed" : "ok";
  // the opposite of the conclusion derived: the stage worked, but a green tick would read as the claim passing
  if (ev.stage === 5) return v.verdict === "rejected" ? "bad" : v.verdict === "none found" ? "open" : v.verdict === "not c derived" ? "no" : v.soundness_theorem ? "ok" : "open";
  if (ev.stage === 6) {             // the report takes the verdict's tone; a false acceptance of a reference claim is the one "bad"
    const vd = verdictOf(v, current);
    return vd.truth && vd.truth.kind === "bad" ? "bad" : vd.tone;
  }
  return "ok";
}

const TONE_GLYPH = { ok: "✓", assumed: "◇", open: "?", bad: "✕", no: "✕", none: "–" };
const RAIL_GLYPH = { pending: "", running: "…", review: "!", stopped: "✕", skipped: "–" };
function setState(d, state, tone) {
  d.li.dataset.state = state; d.railLi.dataset.state = state;
  d.li.dataset.tone = tone || ""; d.railLi.dataset.tone = tone || "";
  const [k, label] = STATE_LABEL[state];
  d.state.replaceChildren(state === "done" ? "" : badge(k, label));      // a finished stage's result line says how it ended
  d.railGlyph.textContent = state === "done" ? (TONE_GLYPH[tone] || "✓") : RAIL_GLYPH[state];
  d.railState.textContent = ": " + label;
  d.railLi.firstChild.setAttribute("aria-label", `${d.name}: ${label}`);
}

function stopTimer() { if (current && current.timer) { clearInterval(current.timer); current.timer = null; } }

function showProgress(d, doing, startedAt) {
  const timer = h("span", { class: "timer", text: "0 s" });
  const list = h("ul", {});
  d.progressList = list;
  d.body.replaceChildren(h("div", { class: "progress", role: "status" }, h("div", { class: "line" }, h("span", { class: "spinner", "aria-hidden": "true" }), h("span", { text: doing }), timer), list));
  for (const m of d.messages) list.append(h("li", { text: m }));
  stopTimer();
  current.timer = setInterval(() => { timer.textContent = Math.max(0, Math.round(Date.now() / 1000 - startedAt)) + " s"; }, 500);
}

/* The one result line in a stage's head. Timings and cache notes go to the Advanced meta.
   Stops, statuses, "none found" and its reason are kept word for word. */
function stageSummary(ev) {
  const v = ev.view || {};
  // the "stopped here" badge already says it stopped; the line gives the reason
  if (ev.state !== "done") return (ev.headline || "").replace(/^Stopped: /, "").replace(/^./, (c) => c.toUpperCase());
  if (ev.stage === 1) return ev.headline.replace(", plus the dataset and the protocol", "").replace(/^(\d+) entit(y|ies) linked/, (m, n) => `${n} ${n === "1" ? "name" : "names"} linked to the atlas`)
    .replace(/, carried as (an unnamed constant|unnamed constants)$/, " (nothing about it can be checked)");
  if (ev.stage === 2) return "Formal statement written; it is well-formed (it elaborates)";
  if (ev.stage === 3) {
    const r = v.review || {};
    return v.fidelity_assumed ? "Fidelity assumed, not reviewed"
      : `Fidelity: ${r.verdict || "not reviewed"} (${r.recorded ? "recorded decision" : "decided in this session"}${r.reviewer ? " by " + r.reviewer : ""})`;
  }
  if (ev.stage === 5 && (v.verdict === "c derived" || v.verdict === "not c derived"))
    return (v.verdict === "c derived" ? "The conclusion was derived (c derived)" : v.target === "not rule" ? "A counterexample to the statement as a rule was derived (¬c derived)" : "The opposite of the conclusion was derived (¬c derived)") + "; the kernel checked the derivation"
      + (v.soundness_theorem ? "" : " (validity only: a premise is indeterminate)");
  if (ev.stage === 5 && v.verdict === "none found")      // the reason is in the panel, once
    return "No derivation found" + ((v.added_premises || []).length ? " from the stated premises; the conclusion is derived only with added premises" : "");
  if (ev.stage === 6) return "";            // the verdict block is the first thing in the panel
  return ev.headline;
}

/* The verdict at the top of the run, and its short form in the top bar. */
function drawTopVerdict(v, pending) {
  $("verdict-top-box").replaceChildren(verdictBlock(v || { outcome: null, truth: null }, { id: "verdict-top", pending }));
  annotate($("verdict-top-box"));
  const chip = $("bar-verdict");
  chip.hidden = !(v && v.outcome);
  if (v && v.outcome) {
    chip.className = "bar-verdict t-" + v.tone;
    chip.replaceChildren(h("span", { "aria-hidden": "true", text: V_GLYPH[v.tone] + " " }), v.accepted ? "Accepted" : "Not accepted");
    chip.title = v.headline; chip.setAttribute("aria-label", "Verdict: " + v.headline + ". Jump to it.");
  }
}

function showRun() {
  document.body.classList.replace("mode-home", "mode-run");
  $("run").hidden = false; $("bar-run").hidden = false; $("bar-title").hidden = true;
}
/* Start over: close the run and return to the top of the gallery. */
function goHome() {
  resetRun(null);
  current = null;
  document.body.classList.replace("mode-run", "mode-home");
  $("run").hidden = true; $("bar-run").hidden = true; $("bar-title").hidden = false; $("bar-verdict").hidden = true;
  $("timeline").replaceChildren(); $("rail").replaceChildren(); $("verdict-top-box").replaceChildren();
  setUrl(null);
  window.scrollTo({ top: 0, behavior: "instant" });
  $("top-h").focus({ preventScroll: true });
  announce("Back at the claim gallery.");
}
/* Keep the address in step with what is shown, so a reload reopens the same saved run. */
function setUrl(claimId) {
  const q = new URLSearchParams(location.search);
  for (const k of ["claim", "replay", "review"]) q.delete(k);
  let qs = q.toString();
  if (claimId) qs = `claim=${encodeURIComponent(claimId)}&replay` + (qs ? "&" + qs : "");
  history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
}

const handlers = {
  run(ev) {
    showRun();
    const src = /^(.*?)( \(claims\/[^)]*\))$/.exec(ev.source || "");
    $("run-meta").replaceChildren(`${ev.reference ? "Reference claim " + ev.claim_id : "Entered claim"} · ${ev.kind}` + (ev.source ? ` · ${src ? src[1] : ev.source}` : ""), src ? h("span", { class: "adv", text: src[2] }) : "",
      h("span", { class: "adv", text: ` · statement and derivation from ${ev.mode === "gold" ? "the gold files" : "the model"}` }));
    $("bar-claim").replaceChildren(ev.reference ? ev.claim_id : "Entered claim", h("span", { class: "tag " + (isReplay() ? "replay-tag" : "live-tag"), text: isReplay() ? "replay" : "live run" }));
    $("run-h").textContent = ev.prose;
    current.stages = buildTimeline(ev.stages);
    drawTopVerdict(null, isReplay() ? "Not shown yet: the replay has not reached the report." : "No result yet: the run has not reached the report.");
    if (isReplay()) for (const d of Object.values(current.stages)) d.headline.textContent = "Not shown yet.";
  },
  stage_start(ev) {
    const d = current.stages[ev.stage];
    setState(d, "running");
    drawTopVerdict(null, `No result yet: stage ${ev.stage} of 6 is running.`);
    d.headline.textContent = ev.doing;
    showProgress(d, ev.doing, ev.at);
  },
  progress(ev) {
    const d = current.stages[ev.stage];
    d.messages.push(ev.message);
    if (d.progressList) d.progressList.append(h("li", { text: ev.message }));
    else { d.headline.textContent = ev.message; }
  },
  review_request(ev) {
    stopTimer();
    const d = current.stages[3];
    setState(d, "review");
    d.headline.textContent = "The run is paused until you decide whether the statement is faithful to the prose.";
    drawTopVerdict(null, "No result yet: the run is waiting at stage 3 for a fidelity decision.");
    d.body.replaceChildren(...renderReviewRequest(ev.view, current));
    annotate(d.li);
    announce("Stage 3 needs your fidelity decision.");
    d.li.scrollIntoView({ block: "start" });
  },
  stage(ev) {
    stopTimer();
    const d = current.stages[ev.stage];
    setState(d, ev.state, toneOf(ev));
    current.views = current.views || {}; current.views[ev.stage] = ev.view;
    const tone = toneOf(ev), summary = stageSummary(ev);
    d.headline.replaceChildren(...(ev.state === "done" && summary ? [h("span", { class: "hg", "aria-hidden": "true", text: TONE_GLYPH[tone] || "✓" })] : []), summary);
    d.railLi.firstChild.setAttribute("aria-label", `${d.name}: ${STATE_LABEL[ev.state][1]}. ${ev.stage === 6 ? verdictOf(ev.view, current).headline : summary}`);
    d.progressList = null;
    const bits = [];
    if (ev.seconds !== null && ev.seconds !== undefined) bits.push(isReplay() ? `${ev.seconds} s in the saved run` : ev.seconds + " s");
    if (ev.cached) bits.push(isReplay() ? "Lean result came from the bridge's cache then" : "Lean result from the cache");
    d.meta.textContent = bits.join(" · ");
    if (ev.state === "skipped") d.body.replaceChildren();
    else {
      try {
        d.body.replaceChildren(...RENDER[ev.stage](ev.view, ev.raw, current, ev));
      }
      catch (err) { d.body.replaceChildren(h("p", { class: "callout bad", text: "This panel could not be drawn: " + err.message }), raw("stage result as sent", [["view", ev.view]])); }
    }
    annotate(d.li);
    announce(`Stage ${ev.stage} ${STATE_LABEL[ev.state][1]}: ${ev.headline}`);
    if (ev.stage === 6) drawTopVerdict(verdictOf(ev.view, current));
  },
  done() { const live = !isReplay(); finish(); if (live) loadCatalog().catch(() => {}); },
  error(ev) {
    const running = Object.values(current.stages || {}).find((d) => ["running", "review"].includes(d.li.dataset.state));
    const msg = h("p", { class: "callout bad", role: "alert" }, h("b", { text: "The run failed. " }), ev.message + " No level is reported for this run.");
    if (running) { setState(running, "stopped"); running.headline.textContent = "Error: the pipeline code raised an exception."; running.body.replaceChildren(msg); }
    else $("timeline").prepend(h("li", {}, msg));
    announce("The run failed: " + ev.message);
    finish();
  },
};

function finish() {
  stopTimer();
  if (current && current.source) { current.source.close(); current.source = null; }
  syncFreeText();
}

function resetRun(claimId) {
  if (current && current.source) current.source.close();
  if (current && current.replay) clearTimeout(current.replay.tick);
  stopTimer();
  selected = claimId || null;
  
  $("replay-banner").hidden = true;
}

async function startRun(body) {
  if (PUBLIC) return;
  resetRun(body.claim_id);
  const r = await fetch("/api/runs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await r.json();
  showRun();
  if (!r.ok) {
    $("run-meta").textContent = "Not started"; $("bar-claim").textContent = "Not started"; $("verdict-top-box").replaceChildren();
    $("run-h").textContent = body.prose || body.claim_id;
    $("rail").replaceChildren();
    $("timeline").replaceChildren(h("li", {}, h("p", { class: "callout bad", role: "alert", text: data.detail || "The server refused the run." })));
    return;
  }
  current = { id: data.run, stages: {}, timer: null, source: new EventSource(data.events), recordUrl: `/api/runs/${data.run}/record`, replay: null };
  for (const type of Object.keys(handlers)) {
    current.source.addEventListener(type, (e) => { if (e.data) handlers[type](JSON.parse(e.data)); });
  }
  window.scrollTo({ top: 0, behavior: "instant" });
  $("run-h").focus({ preventScroll: true });
}

// ---------------------------------------------------------------- replay of a saved run

const READING_MS = 3500;

/* Feed a saved run's events through the same handlers a live run uses. Only the events that
   carry results are shown ("run", "stage", "done"): progress lines and the review form belong
   to the run as it happened and would look live. All stages are shown at once; with `step`
   one stage is revealed at a time, at reading speed. */
async function startReplay(claimId, savedId, step) {
  resetRun(claimId);
  const r = await fetch(api(`history/${claimId}/${savedId}`));
  showRun();
  if (!r.ok) {
    $("run-meta").textContent = "Saved run not available"; $("bar-claim").textContent = claimId; $("run-h").textContent = claimId; $("rail").replaceChildren();
    $("verdict-top-box").replaceChildren();
    $("timeline").replaceChildren(h("li", {}, h("p", { class: "callout bad", role: "alert", text: "That saved run could not be read." })));
    return;
  }
  const data = await r.json();
  const queue = data.events.filter((e) => e.type === "stage" || e.type === "done");
  current = { id: null, stages: {}, timer: null, source: null, recordUrl: api(`history/${claimId}/${savedId}/record`),
    replay: { header: data.header, stale: data.stale, verdict: data.verdict, queue, playing: Boolean(step), tick: null, claimId, savedId } };
  handlers.run(data.events.find((e) => e.type === "run"));
  setUrl(claimId);
  window.scrollTo({ top: 0, behavior: "instant" });
  $("run-h").focus({ preventScroll: true });
  replayStep(!step);
}

function replayStep(all) {
  const rp = current && current.replay;
  if (!rp) return;
  clearTimeout(rp.tick);
  do {
    const ev = rp.queue.shift();
    if (!ev) break;
    if (ev.type === "stage") handlers.stage(ev);
    if (ev.type === "done") { rp.playing = false; stopTimer(); announce("End of the replay."); }
    // skipped stages have nothing to read: pass over them without waiting
  } while (all || (rp.queue[0] && (rp.queue[0].type === "done" || rp.queue[0].state === "skipped")));
  if (rp.playing && rp.queue.length) rp.tick = setTimeout(() => replayStep(false), READING_MS);
  drawBanner();
}

/* The one place that says this is a replay, when it was saved, and whether it is out of date
   (the top bar repeats the single word "replay" while the run is open). */
function drawBanner() {
  const rp = current.replay, hd = rp.header, left = rp.queue.filter((e) => e.type === "stage").length;
  const rv = hd.review;
  const live = () => (hd.reference === false
    ? startRun({ prose: hd.prose, mode: "model", review: "live", source_id: hd.source_id || null })
    : startRun({ claim_id: rp.claimId, mode: caps && caps.model_statement ? $("opt-mode").value : "gold", review: $("opt-live").checked ? "live" : "recorded" }));
  const b = $("replay-banner");
  b.hidden = false;
  b.className = "replay-banner" + (rp.stale.length ? " stale" : "");
  b.replaceChildren(...[
    h("div", { class: "replay-text" },
      h("p", {}, h("b", { text: "Replay" }), glossSlot("replay"), hd.from_record ? ` of the benchmark's run of ${when(hd.saved_at)}, cut from the record that run saved. Nothing is computed now, and stage times were not kept.` : ` of the run saved ${when(hd.saved_at)}. Nothing is computed now.`,
        hd.from_record ? h("span", { class: "adv", text: ` Record: ${hd.from_record.file}.` }) : null,
        h("span", { class: "adv" }, ` Statement and derivation in that run came from ${hd.mode === "gold" ? "the gold files" : "the model"}. `,
          rv && rv.assumed ? "Fidelity in that run: assumed, not reviewed."
            : rv ? `Fidelity decision in that run: ${rv.verdict || "not reviewed"}, by ${rv.reviewer || "nobody"} (${rv.made}).`
            : "That run did not reach the fidelity review.")),
      rp.stale.length ? h("p", { class: "stale-line", role: "status" }, h("b", { text: "This saved run is out of date. " }),
        simpleOnly(h("span", { text: "The code, the library or the claim has changed since it was saved, so a live run may give a different result." })),
        adv(h("span", { text: "Since it was saved, " + rp.stale.join("; ") + ". A live run may give a different result." }))) : null),
    h("div", { class: "replay-controls" },
      left ? h("button", { type: "button", onclick: () => { rp.playing = !rp.playing; rp.playing ? replayStep(false) : (clearTimeout(rp.tick), drawBanner()); } }, rp.playing ? "Pause" : "Play") : null,
      left ? h("button", { type: "button", onclick: () => { rp.playing = false; replayStep(false); } }, "Next stage") : null,
      left ? h("button", { type: "button", onclick: () => { rp.playing = false; replayStep(true); } }, "Show all stages") : null,
      left ? h("span", { class: "small", text: `${left} of 6 not shown yet` }) : null,
      left ? null : h("button", { type: "button", onclick: () => startReplay(rp.claimId, rp.savedId, true) }, "Step through"),
      h("button", { type: "button", class: rp.stale.length ? "primary" : null, onclick: live }, "Run live"))].filter(Boolean));
  annotate(b);
  lockPublic(b);
}

// ---------------------------------------------------------------- the one table of claims
/* Every claim the page knows is a row of one table, served by /api/catalog in one shape:
   reference and sample claims, gold standard claims, claims extracted from sources. The
   filters above the table narrow it; a row offers the newest saved run of its sentence
   ("Open saved run"), a live run, and its details. Filters are kept in the address. */

let caps = null;
let selected = null;
if (PUBLIC) $("free-note").textContent = "Switched off in the public copy. Live runs need the local app, which has the atlas data and model access.";
else $("free-note").textContent = "Checking whether the model formalizer is available…";
let CAT = null, catPage = 0;
const catOpen = new Set();
const CAT_PAGE = 25;
const SET_SHORT = { samples: "reference and sample", gold: "gold standard", extracted: "extracted" };
const G_ORIGIN = { data: "written from the data", prose: "a sentence from a source" };
const G_TONE = { accepted: "ok", "contradicted or refuted": "stop", undecided: "open", stopped: "stop", "not run": "" };
const G_GLYPH = { accepted: "✓", "contradicted or refuted": "✕", undecided: "?", stopped: "■", "not run": "–" };
// read by the details of an extracted claim and by a run's panels
const ST_GLYPH = { level: "✓", against: "✕", undecided: "?", unlinked: "?", stage1: "■", stage2: "■", stopped: "■", none: "–" };
const FACETS = ["set", "kind", "label", "outcome", "match", "saved", "fit"];
const DEFAULT_SET = "gold";      // the table opens on the gold standard; ?set=all lists every source

function syncFreeText() {
  if (!caps) return;
  const ok = caps.free_text;
  $("free-prose").disabled = !ok; $("free-go").disabled = !ok;
  for (const b of document.querySelectorAll('.ex-run[aria-label^="Run live"]')) b.disabled = !ok;   // rows drawn before the server answered
  const note = $("free-note");
  if (PUBLIC) { lockPublic(); return; }
  if (ok) note.replaceChildren("Your sentence is sent to the model API, which costs money, and goes through the six stages. The run pauses at stage 3 for you to confirm the statement says what you meant.");
  else note.replaceChildren("Your own sentences cannot run on this machine yet; the reference claims in the table can. Missing:",
    h("ul", {}, caps.free_text_missing.map((m) => h("li", { text: m }))));
}


let exFrom = null;

function useExample(e, run) {
  const box = $("free-prose");
  box.value = e.prose; exFrom = { id: e.id, prose: e.prose, fitness: e.fitness || null };
  drawFreeFrom();
  if (run && caps && caps.free_text) { startRun({ prose: e.prose, mode: "model", review: "live", source_id: e.id }); return; }
  $("freetext").scrollIntoView({ block: "center" });
  (box.disabled ? $("free-go") : box).focus({ preventScroll: true });
  announce("The sentence is in the claim box, above the table.");
}
/* Under the claim box: where the sentence in it came from and, when it is an extracted sentence
   that already has a fitness label, that label. A sentence typed here gets no label first: the
   label comes from a model call, and none is made before a run. */
function fitWords(f) { return f ? (f.fit ? "fit" : "not fit") + (f.category ? ` (${f.category})` : "") : "not labelled"; }
function drawFreeFrom() {
  const el = $("free-from"), same = exFrom && $("free-prose").value.trim() === exFrom.prose.trim();
  el.hidden = !exFrom;
  if (!exFrom) return;
  const f = exFrom.fitness;
  fill(el, same ? `This is the sentence of ${exFrom.id}, unchanged.` : `Edited from the sentence of ${exFrom.id}.`,
    f && same ? [" A model labelled it ", h("b", { text: fitWords(f) }), f.fit ? " for the pipeline to check." : ": not a sentence the pipeline should check.", f.reason ? ` Its reason: ${f.reason}` : ""]
      : f ? " The fitness label of the original does not carry over to an edited sentence." : null);
}

const exTag = (text, kind, title) => h("span", { class: "tag" + (kind ? " tag-" + kind : ""), text, title: title || null });

function liveOf(r) {
  return r.live.claim_id
    ? () => startRun({ claim_id: r.live.claim_id, mode: caps.model_statement ? $("opt-mode").value : "gold", review: $("opt-live").checked ? "live" : "recorded" })
    : () => useExample({ id: r.id, prose: r.prose, fitness: r.detail.fitness || null }, true);
}

async function loadCatalog() {
  const state = $("cat-state");
  try { CAT = await (await fetch(api("catalog"))).json(); }
  catch (err) { state.className = "callout bad"; state.textContent = "The claims could not be loaded: " + err.message; throw err; }
  state.hidden = true; $("cat-body").hidden = false;
  caps = CAT.capabilities;
  $("mode-box").hidden = !caps.model_statement;
  const rows = CAT.rows, uniq = (f) => [...new Set(rows.map(f).filter(Boolean))].sort();
  const opts = (id, values, label) => $("cat-" + id).replaceChildren(h("option", { value: "", text: "any" }), ...values.map((v) => h("option", { value: v, text: label ? label(v) : v })));
  opts("set", Object.keys(CAT.sets).filter((k) => CAT.counts[k]), (k) => `${CAT.sets[k]} (${CAT.counts[k]})`);
  opts("kind", uniq((r) => r.kind.toLowerCase()));
  opts("label", uniq((r) => r.label));
  opts("outcome", CAT.outcomes.filter((o) => rows.some((r) => r.outcome === o)));
  // filters named in the address; the old addresses (?section=gold, ?tab=sources) still open the right set
  const q = new URLSearchParams(location.search);
  const old = q.get("section") === "gold" ? "gold" : q.get("tab") === "sources" ? "extracted" : q.has("tab") ? "samples" : "";
  for (const f of FACETS) {
    let v = q.get(f) || (f === "set" ? old || DEFAULT_SET : "");
    if (f === "set" && v === "all") v = "";
    $("cat-" + f).value = v && [...$("cat-" + f).options].some((o) => o.value === v) ? v : "";
  }
  $("cat-q").value = q.get("q") || "";
  drawCatalog(); syncFreeText();
  annotate(document.querySelector(".chooser"));
}

function catFiltered() {
  const v = (f) => $("cat-" + f).value, q = $("cat-q").value.trim().toLowerCase(), m = v("match"), sv = v("saved"), fit = v("fit");
  return CAT.rows.filter((r) => (!q || r.prose.toLowerCase().includes(q) || r.id.toLowerCase() === q)
    && (!v("set") || r.set === v("set")) && (!v("kind") || r.kind.toLowerCase() === v("kind"))
    && (!v("label") || r.label === v("label")) && (!v("outcome") || r.outcome === v("outcome"))
    && (!m || (m === "yes" ? r.matches === true : m === "no" ? r.matches === false : r.matches === null))
    && (!sv || (sv === "yes") === Boolean(r.saved))
    && (!fit || (fit === "yes" ? r.fit === true : fit === "no" ? r.fit === false : r.fit === null)));
}

function srcDetail(c) {
  const line = (label, ...kids) => h("p", {}, h("b", { text: label + " " }), kids);
  const st = c.status;
  return h("div", { class: "src-detail" }, [
    c.context.length ? line("Context in the source.", c.context.join(" … ")) : line("Context in the source.", "none recorded with this claim."),
    c.names.length ? h("div", {}, h("p", {}, h("b", { text: "Names and what each linked to" }), ` (from the ${c.names_from}).`),
      h("table", { class: "src-names" }, h("thead", {}, h("tr", {}, ["Name in the sentence", "Kind", "Linked to", "How", "Reviewed"].map((t) => h("th", { scope: "col", text: t })))),
        h("tbody", {}, c.names.map((n) => h("tr", {}, h("td", { text: n.mention }), h("td", { text: n.kind }),
          h("td", { text: n.status === "unresolved" ? "✕ not linked" + (n.reason ? ": " + n.reason : "") : (n.status === "set" ? "a set: " : "") + n.to }),
          h("td", { text: (n.tier || "–") + (n.by_model ? ", chosen by the model" + (n.via ? " among candidates, from the tier " + n.via : "") : "") }),
          h("td", { text: n.reviewed ? "reviewed" : n.flag_unreviewed === false ? "from an ontology" + (n.source ? ": " + n.source : "") : "not reviewed" }))))))
      : line("Names.", "the extraction lists no atlas name in this sentence."),
    c.link_stop ? line("Stage 1 linking:", c.link_stop) : null,
    line("Proposed predicates (the extractor's reading):", c.predicates.length ? c.predicates.join(", ") : "none"),
    line("Concepts the extractor found missing from the library:", c.missing.length ? c.missing.join(", ") : "none"),
    line("Addressable, by the extractor's estimate:", c.addressable ? "yes" : "no" + (c.not_addressable_because ? ": " + c.not_addressable_because : "")),
    c.criterion && c.criterion !== "none" || c.threshold && c.threshold !== "none" ? line("Criterion and threshold:", `criterion ${c.criterion || "none"}, threshold ${c.threshold || "none"}`) : null,
    c.kind_note ? line("Note on the kind:", c.kind_note) : null,
    st.key === "none" ? line("Saved result:", "none; this claim has not been run.")
      : line("Saved result", `(${st.run}): `, st.detail || st.label, c.ran_as && c.ran_as !== c.prose ? " That run was given the sentence with its context appended." : ""),
  ].filter(Boolean));
}

function goldDetail(c) {
  const line = (label, ...kids) => h("p", {}, h("b", { text: label + " " }), kids);
  const numbers = c.truth.numbers, r = c.result;
  return h("div", { class: "src-detail" }, [
    c.why ? line("Why it has this label:", c.why) : null,
    numbers !== null && numbers !== undefined ? line("The numbers behind the label, computed from the raw data:", h("code", { text: typeof numbers === "string" ? numbers : JSON.stringify(numbers) }))
      : line("The numbers behind the label:", "none recorded with this claim."),
    Object.keys(c.truth.other || {}).length ? line("Also recorded with the label:", Object.entries(c.truth.other).map(([k, v]) => `${k.replaceAll("_", " ")}: ${typeof v === "string" ? v : JSON.stringify(v)}`).join("; ")) : null,
    c.truth.computed_by.length ? line("Computed by:", c.truth.computed_by.join("; ")) : null,
    c.origin === "prose" && c.source ? line("Source of the sentence:", c.source + (c.candidate ? `, extracted claim ${c.candidate}` : "")) : null,
    c.written_by ? line("Written by:", c.written_by) : null,
    c.edit ? line("How the source's sentence was changed:", c.edit.kind || "", c.edit.from || c.edit.to ? ` (“${c.edit.from || ""}” became “${c.edit.to || ""}”)` : "",
      c.edit.original ? [". The source's own sentence: ", h("span", { class: "gold-original", text: c.edit.original })] : "") : null,
    c.source_run ? line("Record of the analysis run it is about:", c.source_run + (c.record_steps.length ? `, steps ${c.record_steps.join(", ")}` : "") + ". A live run of this sentence, unchanged, is given this record.") : null,
    r ? line("Pipeline's saved outcome:", r.outcome, r.stage ? `; stage reached: ${r.stage}` : "", r.stop_class ? `; why it stopped: ${r.stop_class}` : "", r.level ? [". Level: ", h("span", { text: r.level })] : "",
      r.outcome_from === "level" ? " (The results file gives no outcome word for this claim; it was read from the level.)" : "")
      : line("Pipeline's saved outcome:", "none; the benchmark has no result for this claim."),
    r && r.best ? line("Best outcome a correct checker could reach on this data:", { accept: "accept", contradict: "contradict", stop: "stop (part of the sentence cannot be decided from this data)" }[r.best.best] || r.best.best,
      r.best.not_checkable ? `. Not checkable: ${r.best.not_checkable}` : "", r.best.why ? `. ${r.best.why}` : "",
      r.best.against ? ` Compared with the saved outcome: ${r.best.against}.` : "", r.best.status ? ` (${r.best.status})` : "") : null,
  ].filter(Boolean));
}

function catDetail(r) {
  const line = (label, ...kids) => h("p", {}, h("b", { text: label + " " }), kids);
  const d = r.detail, sv = r.saved;
  const own = d.what === "gold" ? goldDetail(d) : d.what === "extracted" ? srcDetail(d)
    : d.what === "sample" ? h("div", { class: "src-detail" }, [
      d.exercises ? line("What it exercises:", d.exercises) : null,
      d.observed ? line("Observed in one earlier run:", `${d.observed.date}: ${d.observed.level}. Model mode varies between runs.`) : line("Observed:", d.tested ? "run once, level not recorded." : "not run yet."),
    ].filter(Boolean))
    : h("div", { class: "src-detail" }, [
      d.expected ? line("What the claim was written to show:", d.expected) : null,
      d.design && d.design.label ? line("How it was built:", d.design.label, d.design.why ? `. ${d.design.why}` : "") : null,
      d.uses_run_record ? line("Run record:", "this claim is about a recorded analysis run.") : null,
      sv ? line("Level of the saved run:", sv.level) : line("Saved run:", "none yet."),
    ].filter(Boolean));
  const common = h("div", { class: "src-detail" }, [
    line("Source:", CAT.sets[r.set] + "."), line("Came from:", r.from + "."),
    r.fit !== null ? line("Fit for the pipeline to check, by a model's label:", r.fit ? "yes" : "no", d.fitness && d.fitness.category ? ` (${d.fitness.category})` : "", d.fitness && d.fitness.reason ? `. Its reason: ${d.fitness.reason}` : "") : null,
    sv ? line("Saved run:", `${when(sv.saved_at)}, level: ${sv.level}`, sv.stale && sv.stale.length ? `. Out of date: since it was saved, ${sv.stale.join("; ")}.` : "") : null,
  ].filter(Boolean));
  return h("tr", { class: "gold-detail", id: "cat-d-" + r.set + "-" + r.id }, h("td", { colspan: "8" }, common, own));
}
function catRow(r) {
  const key = r.set + "/" + r.id, open = catOpen.has(key), sv = r.saved, staleRun = sv && sv.stale && sv.stale.length;
  const toggle = h("button", { type: "button", class: "ex-run", "aria-expanded": String(open), "aria-controls": "cat-d-" + r.set + "-" + r.id,
    onclick: () => { open ? catOpen.delete(key) : catOpen.add(key); drawCatalog(key); } }, open ? "Hide details" : "Details");
  toggle.dataset.detailFor = key;
  const live = liveOf(r);
  const row = h("tr", { class: open ? "open" : null, "data-claim": r.id },
    h("th", { scope: "row", class: "ex-id", text: r.id }),
    h("td", { class: "gold-prose" }, r.live.claim_id ? h("span", { class: "ex-text plain", text: r.prose })
      : h("button", { type: "button", class: "ex-text", title: "Put this sentence in the claim box", onclick: () => useExample({ id: r.id, prose: r.prose, fitness: r.detail.fitness || null }, false) }, r.prose)),
    h("td", {}, SET_SHORT[r.set], h("span", { class: "small gold-family", text: r.origin })),
    h("td", {}, r.kind || "not recorded", r.detail.family ? h("span", { class: "small gold-family", text: r.detail.family }) : null),
    h("td", { text: r.label || "–" }),
    h("td", { class: "src-status " + (G_TONE[r.outcome] || ""), title: r.outcome_note || null }, h("span", { "aria-hidden": "true", class: "st-glyph", text: G_GLYPH[r.outcome] || "·" }), " ", r.outcome,
      staleRun ? h("span", { class: "tag stale-tag", title: sv.stale.join("; "), text: "saved run out of date" }) : null),
    h("td", { class: "gold-match " + (r.matches === true ? "ok" : r.matches === false ? "bad" : "") }, r.matches === true ? "✓ yes" : r.matches === false ? "✕ no" : "–"),
    h("td", { class: "gold-act" }, h("div", { class: "src-act" },
      sv ? h("button", { type: "button", class: "ex-run" + (staleRun ? "" : " primary"), "data-act": "replay", onclick: () => startReplay(sv.claim_id, sv.id, false) }, "Open saved run") : null,
      h("button", { type: "button", class: "ex-run", "data-act": "live", disabled: !(r.live.claim_id || (caps && caps.free_text)), "aria-label": "Run live: " + r.prose.slice(0, 80), onclick: live }, "Run live"),
      toggle)));
  return open ? [row, catDetail(r)] : [row];
}
function drawCatalog(focusKey) {
  if (!CAT) return;
  const rows = catFiltered(), pages = Math.max(1, Math.ceil(rows.length / CAT_PAGE));
  catPage = Math.max(0, Math.min(catPage, pages - 1));
  const shown = rows.slice(catPage * CAT_PAGE, (catPage + 1) * CAT_PAGE), withRun = rows.filter((r) => r.saved).length;
  $("cat-count").textContent = `${rows.length.toLocaleString("en")} of ${CAT.rows.length.toLocaleString("en")} claims; ${withRun} with a saved run. `
    + (PUBLIC ? "“Run live” is switched off in the public copy." : "“Run live” on anything but a reference claim calls the model API, which costs money unless the answer is cached.");
  $("cat-rows").replaceChildren(...(shown.length ? shown.flatMap(catRow) : [h("tr", {}, h("td", { colspan: "8", class: "small", text: "No claim matches these filters." }))]));
  $("cat-pager").hidden = rows.length <= CAT_PAGE;
  $("cat-range").textContent = rows.length ? `${catPage * CAT_PAGE + 1} to ${catPage * CAT_PAGE + shown.length} of ${rows.length}` : "";
  $("cat-prev").disabled = catPage === 0; $("cat-next").disabled = catPage >= pages - 1;
  lockPublic($("cat-rows"));
  if (focusKey) { const b = [...$("cat-rows").querySelectorAll("[data-detail-for]")].find((x) => x.dataset.detailFor === focusKey); if (b) b.focus(); }
}
function catChanged() {
  catPage = 0;
  const q = new URLSearchParams(location.search);
  for (const k of ["section", "tab"]) q.delete(k);
  for (const f of FACETS) { const v = $("cat-" + f).value; if (v) q.set(f, v); else q.delete(f); }
  if ($("cat-set").value === DEFAULT_SET) q.delete("set"); else if (!$("cat-set").value) q.set("set", "all");
  const text = $("cat-q").value.trim(); if (text) q.set("q", text); else q.delete("q");
  const qs = q.toString();
  history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
  drawCatalog();
}
for (const f of FACETS) $("cat-" + f).addEventListener("change", catChanged);
$("cat-q").addEventListener("input", catChanged);
$("cat-clear").addEventListener("click", () => { for (const f of FACETS) $("cat-" + f).value = ""; $("cat-q").value = ""; catChanged(); });
$("cat-prev").addEventListener("click", () => { catPage -= 1; drawCatalog(); $("cat-table").scrollIntoView({ block: "start" }); });
$("cat-next").addEventListener("click", () => { catPage += 1; drawCatalog(); $("cat-table").scrollIntoView({ block: "start" }); });

async function pollServer() {
  const el = $("server-state");
  if (PUBLIC) { el.dataset.state = "ready"; el.textContent = "Public copy: saved runs and saved results only. Nothing is computed here."; return; }
  try {
    const s = (await (await fetch("/api/status")).json()).pipeline;
    el.dataset.state = s.state;
    el.textContent = { "not loaded": "Atlas view not loaded yet; the first run loads it.", loading: "Loading the atlas view and the data checkers…",
      ready: "Atlas view and data checkers loaded. Pipeline code is live.", failed: "The pipeline could not be loaded: " + s.error }[s.state];
    if (s.state === "ready" || s.state === "failed") return;
  } catch { el.dataset.state = "failed"; el.textContent = "The server is not reachable."; }
  setTimeout(pollServer, 1500);
}

/* One presentation: the simple view, with explanations shown. The switches for an advanced view
   and for hiding explanations were removed on 2026-12-08; elements marked "adv" stay in the page,
   hidden, and `?view=advanced` in the address still shows them (for whoever maintains the page). */
{
  const advanced = new URLSearchParams(location.search).get("view") === "advanced";
  document.documentElement.classList.toggle("view-advanced", advanced);
  document.documentElement.classList.toggle("view-simple", !advanced);
  document.documentElement.classList.add("explain-on");
}
$("start-over").addEventListener("click", goHome);
$("start-over-end").addEventListener("click", goHome);
$("glossary-open").addEventListener("click", () => openGlossary());
$("glossary-close").addEventListener("click", () => $("glossary").close());
$("glossary").addEventListener("click", (e) => { if (e.target === $("glossary")) $("glossary").close(); });   // the backdrop
loadGlossary().catch(() => {});
$("opt-gloss").addEventListener("change", (e) => document.body.classList.toggle("no-gloss", !e.target.checked));
$("freetext").addEventListener("submit", (e) => {
  e.preventDefault();
  const prose = $("free-prose").value.trim();
  // the example's id goes with the run while the box still holds text that came from it
  if (prose && caps && caps.free_text) startRun({ prose, mode: "model", review: "live", source_id: exFrom && prose ? exFrom.id : null });
});
$("free-prose").addEventListener("input", (e) => { if (!e.target.value.trim()) exFrom = null; drawFreeFrom(); });
/* A link can start a run: /?claim=C3 runs live (add &review=recorded to apply the recorded
   decision); /?claim=C3&replay replays the newest saved run. */
function startFromLink() {
  const q = new URLSearchParams(location.search), id = q.get("claim");
  if (!id) return;
  if (q.get("review") === "recorded") $("opt-live").checked = false;
  const row = CAT.rows.find((r) => r.id === id);
  if ((q.has("replay") || PUBLIC) && row && row.saved) startReplay(row.saved.claim_id, row.saved.id, false);   // /?claim=C3&replay : the newest saved run
  else if (q.has("replay") && !row) startReplay(id, "model", false);   // a saved run of a sentence the table no longer lists
  else if (row && row.live.claim_id) startRun({ claim_id: id, mode: "gold", review: $("opt-live").checked ? "live" : "recorded" });
}
loadCatalog().then(startFromLink).catch(() => {});
pollServer();

if (PUBLIC) {
  // the labelling page writes to a file on the owner's machine, so the public copy has no link to it
  document.querySelectorAll(".label-link").forEach((e) => (e.hidden = true));
  document.querySelectorAll('a[href="/label"]').forEach((a) => a.remove());
  new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) lockPublic(n.tagName === "BUTTON" ? n.parentNode : n); })
    .observe(document.body, { childList: true, subtree: true });
}
