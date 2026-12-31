import { ITEMS, MORE, CHECKED } from "./opportunities-data.js?v=6";
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Only ever link to secure web addresses.
const link = (u) => (/^https:\/\//i.test(u) ? esc(u) : "#");
const DAY = 86400000, SOON = 60;
const now = () => new Date();
const ymd = (d, tz) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const daysTo = (iso, tz) => Math.round((Date.parse(ymd(new Date(iso), tz)) - Date.parse(ymd(now(), tz))) / DAY);
const show = (iso, tz, y) => new Intl.DateTimeFormat("en-GB", Object.assign({ timeZone: tz, day: "numeric", month: "short" }, y ? { year: "numeric" } : {})).format(new Date(iso));
const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");

const GROUPS = [
  ["soon", "Closing soon", "Applications close within " + SOON + " days"],
  ["open", "Open now", "Accepting applications"],
  ["rolling", "Open all year", "No deadline, so apply when you are ready"],
  ["next", "Upcoming", "Not open yet, so you have time to find a host"],
  ["expected", "Expected later", "Not announced yet. Timing is based on the last round"],
  ["closed", "Closed for now", "Waiting for the next round"]
];
function status(x) {
  const t = now();
  if (x.rolling) return "rolling";
  if (x.expected) return "expected";
  if (x.approx) return "next";
  if (x.closes && new Date(x.closes) < t) return "closed";
  if (x.opens && new Date(x.opens) > t) return "next";
  const left = x.closes ? daysTo(x.closes, x.tz) : 999;
  if (left <= SOON) return "soon";
  return x.openUnknown ? "next" : "open";
}
// Returns null when the person cannot apply, or a list of conditions that apply to them.
function fit(x, f) {
  const why = [];
  if (f.nat) {
    const n = x.nat, inList = (n.list || []).includes(f.nat);
    if ((n.hide || []).includes(f.nat)) return null;
    if ((n.mode === "only" && !inList) || (n.mode === "except" && inList)) {
      if (!n.other) return null;
      why.push(n.other);
    }
  }
  if (f.phd === "student") {
    if (!x.student) return null;
    why.push(x.student);
  } else if (f.phd && x.phd) {
    const y = Number(f.phd);
    let from = x.phd.from;
    if (x.phd.years) { const d = now(); d.setFullYear(d.getFullYear() - x.phd.years); from = d.toISOString().slice(0, 10); }
    const fy = Number(from.slice(0, 4));
    if (y < fy || (x.phd.to && y > Number(x.phd.to.slice(0, 4)))) return null;
    if (y === fy && from.slice(5) !== "01-01") why.push("Your PhD must be dated on or after " + show(from + "T12:00:00Z", "UTC", true) + ".");
    if (x.phd.soft && y <= Number(x.phd.soft.before.slice(0, 4))) why.push(x.phd.soft.text);
  }
  if (f.dest && !x.dest.includes(f.dest)) return null;
  if (f.dest && x.destNote && !x.destNote.only.includes(f.dest)) why.push(x.destNote.text);
  if (f.field && !x.field.includes(f.field)) return null;
  return why;
}
function tile(x, s) {
  let lab, big, small;
  if (s === "rolling") [lab, big, small] = ["open", "Any time", "no deadline"];
  else if (s === "expected" && new Date(x.sort) < now()) [lab, big, small] = ["may be open", "Check now", "see official page"];
  else if (x.approx) [lab, big, small] = new Date(x.approx.sort) < now() ? ["may be open", "Check now", "see official page"] : [x.approx.lab, x.approx.text, "day to confirm"];
  else if (s === "expected") [lab, big, small] = ["expected", x.expected, "not confirmed"];
  else if (s === "closed") [lab, big, small] = ["closed", show(x.closes, x.tz), ""];
  else if (s === "next" && !x.openUnknown) { const n = daysTo(x.opens, x.tz); [lab, big, small] = ["opens", show(x.opens, x.tz), n < 1 ? "today" : "in " + plural(n, "day")]; }
  else if (!x.closes) [lab, big, small] = ["open since", show(x.opens, x.tz), "may close early"];
  else { const n = daysTo(x.closes, x.tz); [lab, big, small] = [x.closeWord || "closes", show(x.closes, x.tz), n < 1 ? "last day" : plural(n, "day") + " left"]; }
  return '<div class="op-date ' + s + '"><span>' + esc(lab) + '</span><b' + (big.length > 9 ? ' class="long"' : "") + ">" + esc(big) + "</b>" + (small ? "<span>" + esc(small) + "</span>" : "") + "</div>";
}
const fact = (k, v) => "<div><dt>" + k + "</dt><dd>" + v + "</dd></div>";
function card(x, s, why) {
  const lines = [];
  if (x.last) lines.push(x.last);
  if (x.note) lines.push(x.note);
  if (x.conf && s !== "closed") lines.push(x.conf);
  const cal = !x.rolling && !x.expected && !x.approx && s !== "closed" ? '<button type="button" class="op-cal" data-id="' + x.id + '">Add to calendar</button>' : "";
  return '<article class="op-row" id="' + x.id + '">' + tile(x, s) + '<div class="op-main"><h3>' + esc(x.name) + '</h3><p>' + esc(x.text) + '</p><dl class="op-facts">' + fact("Funder", esc(x.org)) + fact("Location", esc(x.place)) +
    (s === "next" && x.closes && !x.openUnknown ? fact(x.closeWord ? "Start by" : "Closes", esc(show(x.closes, x.tz, true))) : "") +
    (x.money ? fact("Funding", esc(x.money)) : "") +
    fact("Key facts", "<ul>" + x.tags.map((t) => "<li>" + esc(t) + "</li>").join("") + "</ul>") + "</dl>" +
    (why.length ? '<p class="op-why"><strong>For you:</strong> ' + esc(why.join(" ")) + "</p>" : "") +
    (lines.length ? '<p class="op-note">' + esc(lines.join(" ")) + "</p>" : "") +
    '</div><div class="op-act"><a class="btn" href="' + link(x.url) + '" target="_blank" rel="noopener" aria-label="Official page: ' + esc(x.name) + '">Official page</a>' + cal + "</div></article>";
}
const key = (x, s) => Date.parse(x.approx ? x.approx.sort : s === "next" ? (x.openUnknown ? x.closes : x.opens) : x.sort || x.closes || x.opens || "2100-01-01");
const moreRow = (x) => '<li><div><strong>' + esc(x.name) + "</strong><span>" + esc(x.place + (x.note ? " · " + x.note : "")) + '</span></div><span class="op-when">' + esc(x.when) + '</span><a href="https://www.google.com/search?q=' + encodeURIComponent(x.name + " " + x.place + " official") + '" target="_blank" rel="noopener" aria-label="Search for ' + esc(x.name) + '">Search</a></li>';
let tab = "all";
function render() {
  const f = { nat: $("#f-nat").value, phd: $("#f-phd").value, dest: $("#f-dest").value, field: $("#f-field").value };
  const hit = ITEMS.map((x) => ({ x, s: status(x), why: fit(x, f) })).filter((r) => r.why).sort((a, b) => key(a.x, a.s) - key(b.x, b.s));
  const key4 = Object.values(f).join("|");
  if (key4 !== scan.key) { scan.key = key4; scan(f); }
  const by = (g) => hit.filter((r) => r.s === g);
  const more = MORE.filter((x) => new Date(x.until + "T23:59:59Z") > now() && (!f.dest || x.dest.includes(f.dest)) && (!f.field || x.field.includes(f.field)));
  if (tab !== "all" && !(tab === "more" ? more : by(tab)).length) tab = "all";
  $("#op-tabs").innerHTML = [["all", "All calls", hit.length]].concat(GROUPS.map((g) => [g[0], g[1], by(g[0]).length]), [["more", "Not confirmed yet", more.length]]).filter((t) => t[2] || t[0] === "all")
    .map((t) => '<button type="button" data-tab="' + t[0] + '" aria-pressed="' + (t[0] === tab) + '">' + t[1] + " <i>" + t[2] + "</i></button>").join("");
  const active = Object.values(f).some(Boolean);
  $("#op-count").textContent = active ? plural(hit.length, "match").replace("matchs", "matches") + " out of " + ITEMS.length : plural(hit.length, "programme");
  $("#op-reset").hidden = !active;
  const extra = more.length && (tab === "all" || tab === "more") ? '<section class="op-sec"><details class="op-more"' + (tab === "more" ? " open" : "") + "><summary><h2>Not confirmed yet</h2><span>" + more.length + " more programmes</span></summary><p>These were reported in funding digests, but we have not found an official page that confirms them. Check with the funder before you rely on them." + (f.nat || f.phd ? " This list is not matched to your nationality or PhD date." : "") + "</p><ul>" + more.map(moreRow).join("") + "</ul></details></section>" : "";
  $("#op-list").innerHTML = (tab === "more" ? "" : hit.length ? GROUPS.filter((g) => (tab === "all" || tab === g[0]) && by(g[0]).length)
    .map((g) => '<section class="op-sec" aria-labelledby="g-' + g[0] + '"><div class="op-head"><h2 id="g-' + g[0] + '">' + g[1] + "</h2><p>" + g[2] + "</p></div>" + by(g[0]).map((r) => card(r.x, r.s, r.why)).join("") + "</section>").join("")
    : '<p class="state">Nothing on the list matches all of these. Try clearing one of the filters.</p>') + extra;
}
// Deadline scanner: one bar for each day in the next 12 months that has a closing date.
const SPAN = 365, pos = (n) => (n / SPAN) * 100;
let days = [], at = -1;
function scan(f) {
  const map = new Map();
  let all = 0, hits = 0;
  ITEMS.forEach((x) => {
    const n = x.closes && !x.approx && !["rolling", "expected", "closed"].includes(status(x)) ? daysTo(x.closes, x.tz) : -1;
    if (n < 0 || n > SPAN) return;
    if (!map.has(n)) map.set(n, { n, date: show(x.closes, x.tz, true), items: [] });
    all++;
    if (fit(x, f)) { map.get(n).items.push(x); hits++; }
    map.get(n).total = (map.get(n).total || 0) + 1;
  });
  days = [...map.values()].sort((a, b) => a.n - b.n);
  const track = $("#scan-track");
  track.textContent = "";
  days.forEach((d) => {
    d.el = document.createElement("i");
    d.el.className = "n" + Math.min(d.items.length || d.total, 4) + (d.items.length ? "" : " off");
    d.el.style.left = pos(d.n) + "%";
    track.appendChild(d.el);
  });
  days = days.filter((d) => d.items.length);
  const beam = document.createElement("span");
  beam.className = "scan-beam"; beam.id = "scan-beam"; beam.hidden = !days.length;
  if (scan.left) beam.style.left = scan.left;
  track.appendChild(beam);
  track.setAttribute("aria-valuemin", 1); track.setAttribute("aria-valuemax", Math.max(days.length, 1));
  $("#scan-count").innerHTML = "<strong>" + (hits < all ? hits + " of " + plural(all, "deadline") : plural(all, "deadline")) + "</strong> in the next 12 months" + (hits < all ? " match your filters" : "");
  at = -1;
  if (days.length) { beam.getBoundingClientRect(); read(0, true); }
  else { $("#scan-read").textContent = "No deadline matches these filters. Calls without a closing date are in the list below."; track.setAttribute("aria-valuenow", 1); track.setAttribute("aria-valuetext", "No matching deadlines"); }
}
function read(i, move) {
  if (i === at || !days[i]) return;
  if (days[at]) days[at].el.classList.remove("on");
  at = i;
  const d = days[i], track = $("#scan-track"), beam = $("#scan-beam");
  d.el.classList.add("on");
  beam.classList.toggle("move", !!move);
  beam.style.left = scan.left = pos(d.n) + "%";
  track.setAttribute("aria-valuenow", i + 1);
  track.setAttribute("aria-valuetext", d.date + ": " + d.items.map((x) => x.name).join(", "));
  $("#scan-read").innerHTML = "<b>" + esc(d.date) + "</b>" + d.items.map((x) => '<a href="#' + x.id + '">' + esc(x.name) + "</a>").join(" ");
}
function months() {
  const t = now(), out = [];
  for (let m = 1; m <= 12; m++) {
    const d = new Date(t.getFullYear(), t.getMonth() + m, 1), n = Math.round((d - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / DAY);
    if (pos(n) < 96) out.push([n, new Intl.DateTimeFormat("en-GB", { month: "short" }).format(d).slice(0, 3)]);
  }
  out.forEach(([n, w]) => { const s = document.createElement("span"); s.textContent = w; s.style.left = pos(n) + "%"; $("#scan-months").appendChild(s); });
}
function ics(x) {
  const s = status(x), open = s === "next" && !x.openUnknown, iso = open ? x.opens : x.closes || x.opens;
  const d = ymd(new Date(iso), x.tz), e = new Date(Date.parse(d) + DAY).toISOString().slice(0, 10);
  const c = (v) => v.replace(/-/g, ""), t = (v) => v.replace(/([,;\\])/g, "\\$1");
  const verb = open || !x.closes ? "opens" : x.closeWord ? "start application today at the latest" : "closes";
  const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//drsubrata.com//Opportunities//EN", "BEGIN:VEVENT", "UID:" + x.id + "-" + c(d) + "@drsubrata.com",
    "DTSTAMP:" + now().toISOString().replace(/[-:]|\.\d+/g, ""), "DTSTART;VALUE=DATE:" + c(d), "DTEND;VALUE=DATE:" + c(e), "SUMMARY:" + t(x.name + ": " + verb),
    "DESCRIPTION:" + t("Confirm the date and time on the official page: " + x.url), "URL:" + x.url, "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + t(x.name), "TRIGGER:-P14D", "END:VALARM", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([body], { type: "text/calendar" })); a.download = x.id + ".ics";
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const CC = "AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI KH CM CA CV CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI KP KR XK KW KG LA LV LB LS LR LY LI LT LU MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MA MZ MM NA NR NP NL NZ NI NE NG MK NO OM PK PW PS PA PG PY PE PH PL PT QA RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA SS ES LK SD SR SE CH SY TW TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB US UY UZ VU VA VE VN YE ZM ZW".split(" ");
const names = new Intl.DisplayNames(["en"], { type: "region" });
$("#f-nat").insertAdjacentHTML("beforeend", CC.map((c) => [c, names.of(c)]).sort((a, b) => a[1].localeCompare(b[1])).map((c) => '<option value="' + c[0] + '">' + esc(c[1]) + "</option>").join(""));
const Y = now().getFullYear();
$("#f-phd").insertAdjacentHTML("beforeend", '<option value="student">Still finishing</option>' + Array.from({ length: 16 }, (_, i) => "<option>" + (Y - i) + "</option>").join(""));
$("#op-checked").textContent = show(CHECKED + "T12:00:00Z", "UTC", true);
$("#op-form").addEventListener("change", render);
$("#op-form").addEventListener("submit", (e) => e.preventDefault());
$("#op-reset").addEventListener("click", () => { $("#op-form").reset(); tab = "all"; render(); });
$("#op-tabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; tab = b.dataset.tab; render(); const n = $('#op-tabs [data-tab="' + tab + '"]'); if (n) n.focus(); });
$("#op-list").addEventListener("click", (e) => { const b = e.target.closest(".op-cal"); if (b) ics(ITEMS.find((x) => x.id === b.dataset.id)); });
months();
render();
const jump = (id) => {
  const el = document.getElementById(id);
  if (!el) return;
  document.querySelectorAll(".found").forEach((n) => n.classList.remove("found"));
  if (el.classList.contains("op-row")) el.classList.add("found");
  el.scrollIntoView();
};
if (ITEMS.some((x) => "#" + x.id === location.hash)) jump(location.hash.slice(1));
const go = (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  e.preventDefault();
  const id = a.getAttribute("href").slice(1);
  if (!document.getElementById(id)) { tab = "all"; render(); }
  if (!document.getElementById(id)) { $("#op-form").reset(); render(); }
  history.replaceState(null, "", "#" + id); jump(id);
};
$("#op-about").addEventListener("click", go);
$("#scan-read").addEventListener("click", go);
const track = $("#scan-track");
const point = (e) => {
  if (!days.length) return;
  const r = track.getBoundingClientRect(), n = ((e.clientX - r.left) / r.width) * SPAN;
  read(days.reduce((b, d, i) => (Math.abs(d.n - n) < Math.abs(days[b].n - n) ? i : b), 0));
};
track.addEventListener("pointerdown", (e) => { track.setPointerCapture(e.pointerId); point(e); });
track.addEventListener("pointermove", (e) => { if (e.buttons || e.pointerType === "touch") point(e); });
track.addEventListener("keydown", (e) => {
  const to = { ArrowRight: at + 1, ArrowUp: at + 1, ArrowLeft: at - 1, ArrowDown: at - 1, Home: 0, End: days.length - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault(); read(Math.max(0, Math.min(days.length - 1, to)));
});
$("#yr").textContent = now().getFullYear();
