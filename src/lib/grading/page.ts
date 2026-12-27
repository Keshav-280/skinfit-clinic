/** The grading page: one self-contained screen, made for a phone held upright. */
export const GRADING_HTML = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<title>Grade photos</title>
<style>
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  body { margin: 0; font: 16px/1.4 system-ui, sans-serif; background: #f6f3ef; color: #1e1b31; }
  button, input { font: inherit; }
  button, .btn { border: 1px solid #c9c3d6; background: #fff; color: #1e1b31; border-radius: 10px; min-height: 44px; padding: 8px 14px; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; }
  button.primary { background: #242a5f; border-color: #242a5f; color: #fff; }
  .box { max-width: 460px; margin: 0 auto; padding: 20px 16px; }
  input[type=text] { width: 100%; min-height: 48px; padding: 8px 12px; border: 1px solid #c9c3d6; border-radius: 10px; margin-bottom: 10px; }
  .top { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 4px 12px; font-size: 14px; }
  .bar { height: 5px; background: #e4dfee; }
  .bar i { display: block; height: 100%; background: #242a5f; }
  .photo { position: sticky; top: 0; z-index: 2; background: #1e1b31; height: 38vh; overflow: auto; display: flex; }
  .photo img { margin: auto; max-width: 100%; max-height: 100%; }
  .photo.zoom img { max-width: none; max-height: none; width: 220%; margin: 0; }
  .rows { padding: 2px 12px; max-width: 560px; margin: 0 auto; }
  .row { margin-bottom: 6px; }
  .row b { font-size: 14px; }
  .five { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; margin-top: 2px; }
  .five button { padding: 0; font-weight: 700; }
  .five button.sel { background: #242a5f; border-color: #242a5f; color: #fff; }
  .nav { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; padding: 4px 12px; max-width: 560px; margin: 0 auto; }
  details { padding: 8px 12px 28px; max-width: 560px; margin: 0 auto; font-size: 14px; }
  details img { width: 100%; border-radius: 8px; }
  .four { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; text-align: center; }
  .four figure { margin: 0; }
  #msg:empty { display: none; }
  #msg { text-align: center; color: #9b2c2c; font-size: 14px; margin: 4px 12px; }
  @media (min-width: 900px) { #app { display: grid; grid-template-columns: minmax(0, 1fr) 480px; height: 100vh; } .photo { height: 100vh; position: static; } .side { overflow: auto; } }
</style>
</head>
<body>
<div id="start" class="box">
  <h1>Grade photos</h1>
  <p>Type your name. Grades are saved under it, so use the same name every time.</p>
  <form id="who"><input type="text" id="name" required autocomplete="off" placeholder="Your name"><button class="primary">Start grading</button></form>
  <p id="have"></p>
  <details>
    <summary>Add photos (needed once)</summary>
    <p><button type="button" id="patients">Add patients' scan photos</button></p>
    <p><label class="btn">Add photos from this device<input type="file" id="files" accept="image/jpeg,image/png,image/webp" multiple hidden></label></p>
    <p id="addmsg" role="status"></p>
    <p><a class="btn" href="/api/grading/export">Download all grades</a></p>
  </details>
</div>

<div id="app" hidden>
  <div class="photo" id="frame"><img id="img" alt="Photo to grade"></div>
  <div class="side">
    <div class="top"><span id="count"></span><button type="button" id="home">Menu</button></div>
    <div class="bar"><i id="progress"></i></div>
    <p id="msg" role="status"></p>
    <div class="rows" id="rows"></div>
    <div class="nav"><button type="button" id="prev">Back</button><button type="button" id="skip">Next ungraded</button><button type="button" id="next" class="primary">Next</button></div>
    <details id="help"><summary>Grading guide</summary><div id="guide"></div></details>
  </div>
</div>

<script>
var CONCERNS = [["acne", "Acne"], ["pigmentation", "Pigmentation"], ["under_eye", "Under-eye"], ["ageing", "Wrinkles and volume"], ["scars", "Scars"]];
var VALUES = ["A", "B", "C", "D", "X"];
var GUIDE = {
  acne: "B mild, C moderate, D severe. Chart grades 1, 2, 3 and 4: B for 1, C for 2, D for 3 or 4, A for clear skin.",
  pigmentation: "Look at colour, depth and spread. Acne marks count under acne and scars, not here.",
  under_eye: "Count pigmentation, hollowness, wrinkles or looseness, and bags. None is A, one is B, two (or a structural change) is C, three or more is D.",
  ageing: "A or B: firm, lines only with expression. C: lines that stay at rest, some volume loss. D: deep lines, marked volume loss, no defined jawline.",
  scars: "A none, B mild, C moderate, D severe."
};
var grader = "", photos = [], grades = {}, charts = [], i = 0, queue = Promise.resolve();
function $(id) { return document.getElementById(id); }
function el(tag, text, cls) { var e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; }
function complete(id) { var g = grades[id] || {}; return CONCERNS.every(function (c) { return g[c[0]]; }); }
function load() {
  return fetch("/api/grading/photos?grader=" + encodeURIComponent(grader)).then(function (r) {
    if (r.status === 401) { location.href = "/clinic/login?next=%2Fgrading"; throw new Error("login"); }
    if (!r.ok) throw new Error("load");
    return r.json();
  }).then(function (d) { photos = d.photos; grades = d.grades; charts = d.charts; });
}
function firstOpen(from) {
  for (var k = 0; k < photos.length; k++) { var n = (from + k) % photos.length; if (!complete(photos[n])) return n; }
  return -1;
}
function show() {
  $("frame").className = "photo";
  $("img").src = "/api/grading/photo?id=" + photos[i];
  $("msg").textContent = "";
  draw();
  window.scrollTo(0, 0);
}
function draw() {
  var done = photos.filter(complete).length;
  $("count").textContent = "Photo " + (i + 1) + " of " + photos.length + ". " + done + " graded.";
  $("progress").style.width = (photos.length ? (100 * done) / photos.length : 0) + "%";
  var mine = grades[photos[i]] || {};
  $("rows").replaceChildren.apply($("rows"), CONCERNS.map(function (c) {
    var row = el("div", "", "row"), five = el("div", "", "five");
    row.append(el("b", c[1]), five);
    VALUES.forEach(function (v) {
      var b = el("button", v, mine[c[0]] === v ? "sel" : "");
      b.type = "button";
      b.setAttribute("aria-label", c[1] + " " + v);
      b.onclick = function () { pick(c[0], v); };
      five.append(b);
    });
    return row;
  }));
}
function pick(key, value) {
  var id = photos[i], was = complete(id);
  var mine = Object.assign({}, grades[id]);
  mine[key] = value;
  grades[id] = mine;
  draw();
  /* one save after another, so an older tap can never overwrite a newer one */
  queue = queue.then(function () {
    return fetch("/api/grading/photos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ grader: grader, id: id, marks: grades[id] }) })
      .then(function (r) { if (!r.ok) throw new Error("save"); $("msg").textContent = ""; })
      .catch(function () { $("msg").textContent = "Not saved. Check the internet, then tap a grade again."; });
  });
  if (!was && complete(id)) setTimeout(function () { if (photos[i] === id && i < photos.length - 1) { i++; show(); } }, 250);
}
function guide() {
  $("guide").replaceChildren.apply($("guide"), CONCERNS.map(function (c) {
    var box = el("div");
    box.append(el("h3", c[1]), el("p", GUIDE[c[0]]));
    if (charts.indexOf(c[0]) >= 0) { var one = el("img"); one.loading = "lazy"; one.alt = c[1] + " chart"; one.src = "/api/grading/photo?chart=" + c[0]; box.append(one); }
    var four = el("div", "", "four");
    ["A", "B", "C", "D"].forEach(function (g) {
      if (charts.indexOf(c[0] + "-" + g) < 0) return;
      var f = el("figure"), im = el("img"); im.loading = "lazy"; im.alt = "Example " + g; im.src = "/api/grading/photo?chart=" + c[0] + "-" + g;
      f.append(im, el("figcaption", g)); four.append(f);
    });
    box.append(four);
    return box;
  }));
}
$("who").onsubmit = function (e) {
  e.preventDefault();
  grader = $("name").value.trim();
  load().then(function () {
    if (!photos.length) { $("have").textContent = "No photos yet. Open Add photos below."; return; }
    try { localStorage.setItem("grader", grader); } catch (x) {}
    i = Math.max(0, firstOpen(0));
    $("start").hidden = true; $("app").hidden = false;
    guide(); show();
  }).catch(function () { $("have").textContent = "Could not load. Use letters or numbers in the name."; });
};
$("prev").onclick = function () { if (i > 0) { i--; show(); } };
$("next").onclick = function () { if (i < photos.length - 1) { i++; show(); } };
$("skip").onclick = function () { var n = firstOpen(i + 1); if (n < 0) $("msg").textContent = "All photos are graded."; else { i = n; show(); } };
$("home").onclick = function () { $("app").hidden = true; $("start").hidden = false; };
$("frame").onclick = function () { $("frame").classList.toggle("zoom"); };
$("patients").onclick = function () {
  $("patients").disabled = true; $("addmsg").textContent = "Adding. This can take a minute.";
  fetch("/api/grading/photos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "patients" }) })
    .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
    .then(function (d) { $("addmsg").textContent = d.added + " patient photos added. " + d.total + " photos in all."; })
    .catch(function () { $("addmsg").textContent = "Could not add them."; })
    .then(function () { $("patients").disabled = false; });
};
$("files").onchange = async function () {
  var files = Array.from($("files").files), added = 0, chart = 0, skipped = 0;
  for (var n = 0; n < files.length; n++) {
    $("addmsg").textContent = "Uploading " + (n + 1) + " of " + files.length;
    var form = new FormData(); form.append("file", files[n]);
    try {
      var r = await fetch("/api/grading/photos", { method: "POST", body: form });
      var d = await r.json();
      if (d.chart) chart++; else if (d.added) added++; else skipped++;
    } catch (x) { skipped++; }
  }
  $("addmsg").textContent = added + " photos added, " + chart + " guide charts, " + skipped + " skipped (already there, over 250, or unreadable).";
  $("files").value = "";
};
try { $("name").value = localStorage.getItem("grader") || ""; } catch (x) {}
</script>
</body>
</html>`;
