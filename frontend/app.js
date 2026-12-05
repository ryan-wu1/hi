/* CanopyQuest frontend: plain JS, talks to the Flask API. */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const GREENS = ["#edf8e9","#c7e9c0","#a1d99b","#74c476","#41ab5d","#238b45","#005a32"];
const giColor = gi => GREENS[Math.min(6, Math.floor(gi / 100 * 6.999))];
const ICON = {bus:"🚌",go_train:"🚆",bike:"🚲",walk:"🚶",car:"🚗",refill:"♻️",errand:"🛍️"};
const LABEL = {bus:"Bus",go_train:"GO Train",bike:"Bike",walk:"Walk",car:"Car",refill:"Refill",errand:"Car-free errand"};
const fmt = (n, d = 1) => Number(n).toLocaleString(undefined, {maximumFractionDigits: d, minimumFractionDigits: d});

const state = {me: Number(localStorage.getItem("cq_me")) || 1, users: [], zones: null, board: "zones", stats: null, selectedZone: null};

async function api(path, opts = {}) {
  const o = {...opts};
  if (o.json !== undefined) { o.body = JSON.stringify(o.json); o.headers = {"Content-Type": "application/json"}; delete o.json; }
  const r = await fetch(path, o);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `Request failed (${r.status})`);
  return data;
}
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 2600); }
function initials(name) { return (name || "?").replace(/\(.*?\)/g, "").trim().split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase(); }
function paintAvatar(el, u) {
  if (u.avatar) { el.style.backgroundImage = `url("${u.avatar}")`; el.dataset.ini = ""; [...el.childNodes].forEach(n => n.nodeType === 3 && n.remove()); }
  else { el.style.backgroundImage = ""; [...el.childNodes].forEach(n => n.nodeType === 3 && n.remove()); el.prepend(document.createTextNode(initials(u.name))); }
}
function avatarHTML(u, size = "md") {
  return u.avatar ? `<span class="avatar ${size}" style="background-image:url('${esc(u.avatar)}')"></span>` : `<span class="avatar ${size}">${esc(initials(u.name))}</span>`;
}

/* ---------- clock ---------- */
function tick() {
  const d = new Date();
  $("#clockTime").textContent = d.toLocaleTimeString([], {hour: "numeric", minute: "2-digit", second: "2-digit"});
  $("#clockDate").textContent = d.toLocaleDateString([], {weekday: "short", month: "short", day: "numeric", year: "numeric"});
}
setInterval(tick, 1000); tick();

/* ---------- tabs ---------- */
$$(".tab").forEach(b => b.onclick = () => showTab(b.dataset.tab));
function showTab(name) {
  $$(".tab").forEach(b => b.classList.toggle("active", b.dataset.tab === name));
  $$(".tabpane").forEach(p => p.classList.toggle("active", p.id === "tab-" + name));
  location.hash = name;
  if (name === "hood") { ensureMap(); setTimeout(() => map && map.invalidateSize(), 50); refreshHood(); }
  if (name === "profile") loadProfile();
}

/* ---------- users ---------- */
async function loadUsers() {
  state.users = await api("/api/users");
  if (!state.users.find(u => u.id === state.me)) state.me = state.users[0]?.id;
  for (const sel of [$("#userSelect"), $("#profileSwitch")]) {
    sel.innerHTML = state.users.map(u => `<option value="${u.id}">${esc(u.name)}</option>`).join("");
    sel.value = state.me;
  }
  const me = state.users.find(u => u.id === state.me);
  if (me) { paintAvatar($("#meAvatar"), me); $("#dashName").textContent = me.name; }
}
async function switchUser(id) {
  state.me = Number(id); localStorage.setItem("cq_me", state.me);
  await loadUsers(); await refreshAll();
  if ($("#tab-profile").classList.contains("active")) loadProfile();
}
$("#userSelect").onchange = e => switchUser(e.target.value);
$("#profileSwitch").onchange = e => switchUser(e.target.value);

/* ---------- logging ---------- */
$$(".chip").forEach(c => c.onclick = () => { $("#km").value = c.dataset.km; syncChips(); });
$("#km").oninput = syncChips;
function syncChips() { $$(".chip").forEach(c => c.classList.toggle("active", c.dataset.km === String(Number($("#km").value)))); }
$$(".mode").forEach(b => b.onclick = () => logAction(b.dataset.mode, $("#km").value, "tap", b));

async function logAction(mode, km, source = "tap", btn) {
  const out = $("#logResult");
  try {
    const r = await api("/api/log", {method: "POST", json: {user_id: state.me, mode, km: mode === "refill" ? null : km, source}});
    const i = r.impact;
    let msg;
    if (mode === "car") msg = `🚗 Car trip logged, ${fmt(i.km)} km (${fmt(i.car_kg, 2)} kg CO2e emitted, estimated). Next time, try the bus!`;
    else if (mode === "refill") msg = `${ICON[mode]} Refill logged: <b>${fmt(i.co2e_avoided_kg, 2)} kg</b> CO2e avoided <span class="tag est">estimated</span>`;
    else msg = `${ICON[mode]} ${LABEL[mode]} ${fmt(i.km)} km: <b>${fmt(i.co2e_avoided_kg, 2)} kg</b> CO2e avoided vs driving (car ${fmt(i.car_kg, 2)} kg, ${LABEL[mode].toLowerCase()} ${fmt(i.this_kg, 2)} kg) <span class="tag est">estimated</span>`;
    if (r.zone.after !== r.zone.before) msg += `<div class="tiny">Zone ${r.zone.id} Green Index ${fmt(r.zone.before)} → <b>${fmt(r.zone.after)}</b></div>`;
    out.innerHTML = `<div class="ok">${msg}</div>`;
    if (btn) { btn.classList.remove("flash"); void btn.offsetWidth; btn.classList.add("flash"); }
    renderStats(r.stats);
    refreshSide();
    if (r.new_badges.length) showBadges(r.new_badges);
    return r;
  } catch (e) { out.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
}

function showBadges(list) {
  const queue = [...list];
  const next = () => {
    const b = queue.shift(); if (!b) return;
    $("#bmIcon").textContent = b.icon; $("#bmText").innerHTML = `<b>${esc(b.name)}</b><br>${esc(b.desc)}`;
    const box = $("#badgeModal .modalbox"); $("#badgeModal").hidden = false; box.classList.remove("pop"); void box.offsetWidth; box.classList.add("pop");
    $("#bmClose").onclick = () => { $("#badgeModal").hidden = true; next(); };
    $("#bmClose").focus();
  };
  next();
}

/* ---------- dashboard ---------- */
function renderStats(s) {
  state.stats = s;
  animateNum($("#tKg"), s.total_kg, 2);
  animateNum($("#tStreak"), s.streak, 0);
  $("#tLevel").textContent = s.level;
  $("#tLevelBar").style.width = (s.level_progress * 100) + "%";
  $("#tLevelNext").textContent = `${fmt(s.next_level_kg, 2)} kg to level ${s.level + 1}`;
  weekChart(s.week);
  const badgeHTML = s.badges.map(b => `<span class="badge ${b.unlocked ? "" : "locked"}" title="${esc(b.desc)}${b.unlocked ? " · unlocked " + esc(b.unlocked_at) : " · locked"}"><span class="bi">${b.icon}</span><span>${esc(b.name)}</span></span>`).join("");
  $("#badgeRow").innerHTML = badgeHTML;
  $("#badgeGrid").innerHTML = s.badges.map(b => `<div class="badge ${b.unlocked ? "" : "locked"}"><span class="bi">${b.icon}</span><b>${esc(b.name)}</b><span class="tiny muted">${esc(b.desc)}</span><span class="tiny">${b.unlocked ? "Unlocked " + esc(b.unlocked_at) : "Locked"}</span></div>`).join("");
  $("#recent").innerHTML = s.recent.length ? s.recent.map(a => `<li><span>${ICON[a.mode]}</span><span>${esc(a.label)}${a.km ? " · " + fmt(a.km) + " km" : ""}${a.source === "scan" ? ' <span class="tag">scanned</span>' : ""}<br><span class="tiny muted">${esc(a.day)}</span></span><span class="kg" title="kg CO2e avoided (estimated)">${a.car_free ? fmt(a.co2e_avoided_kg, 2) + " kg saved" : "0 kg"}</span><button class="undo" data-id="${a.id}" title="Undo">✕</button></li>`).join("") : `<li class="muted">No actions yet. Tap a mode above.</li>`;
  $$("#recent .undo").forEach(b => b.onclick = async () => { const r = await api(`/api/actions/${b.dataset.id}`, {method: "DELETE"}); renderStats(r.stats); refreshSide(); toast("Action removed"); });
}
function animateNum(el, to, d) {
  const from = parseFloat(el.dataset.v || 0); el.dataset.v = to;
  const t0 = performance.now(), dur = 600;
  const step = t => { const p = Math.min(1, (t - t0) / dur), v = from + (to - from) * (1 - Math.pow(1 - p, 3)); el.textContent = fmt(v, d); if (p < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

/* Single-series bar chart, 7 days. Rounded data-end, recessive axis, hover tooltip. */
function weekChart(week) {
  const W = 520, H = 170, pad = {l: 34, r: 8, t: 16, b: 24};
  const max = Math.max(1, ...week.map(w => w.kg)); const nice = Math.ceil(max * 2) / 2;
  const bw = (W - pad.l - pad.r) / week.length, ih = H - pad.t - pad.b;
  const y = v => pad.t + ih - v / nice * ih;
  const today = week[week.length - 1].day;
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="kg CO2e avoided per day, last 7 days">`;
  for (const v of [0, nice / 2, nice]) svg += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" stroke="#e1e7e2"/><text x="${pad.l - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#5d6b62">${fmt(v, nice < 2 ? 1 : 0)}</text>`;
  week.forEach((w, i) => {
    const x = pad.l + i * bw + bw * 0.2, bwid = bw * 0.6, h = Math.max(0, ih - (y(w.kg) - pad.t));
    const dd = new Date(w.day + "T12:00"); const lab = w.day === today ? "Today" : dd.toLocaleDateString([], {weekday: "short"});
    if (h > 0) { const r = Math.min(4, h, bwid / 2); svg += `<path d="M${x},${y(0)} V${y(w.kg) + r} Q${x},${y(w.kg)} ${x + r},${y(w.kg)} H${x + bwid - r} Q${x + bwid},${y(w.kg)} ${x + bwid},${y(w.kg) + r} V${y(0)} Z" fill="${w.day === today ? "#005a32" : "#41ab5d"}"/>`; }
    svg += `<rect class="hit" data-i="${i}" x="${pad.l + i * bw}" y="${pad.t}" width="${bw}" height="${ih}" fill="transparent"/>`;
    svg += `<text x="${pad.l + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle" font-size="11" fill="${w.day === today ? "#1b2620" : "#5d6b62"}" font-weight="${w.day === today ? 700 : 400}">${lab}</text>`;
  });
  svg += `</svg><div class="tip"></div>`;
  const el = $("#weekChart"); el.innerHTML = svg;
  const tip = el.querySelector(".tip");
  el.querySelectorAll(".hit").forEach(r => {
    r.onmouseenter = () => { const w = week[r.dataset.i]; tip.textContent = `${w.day}: ${fmt(w.kg, 2)} kg CO2e avoided (est.)`; const bb = r.getBoundingClientRect(), pb = el.getBoundingClientRect(); tip.style.left = (bb.left - pb.left + bb.width / 2) + "px"; tip.style.top = (el.querySelector("svg").getBoundingClientRect().height * (y(w.kg) / H)) + "px"; tip.style.opacity = 1; r.setAttribute("fill", "rgba(65,171,93,.08)"); };
    r.onmouseleave = () => { tip.style.opacity = 0; r.setAttribute("fill", "transparent"); };
  });
}

/* ---------- challenge, headline, board ---------- */
async function refreshSide() {
  const [c, lb] = await Promise.all([api(`/api/challenge/${state.me}`), api(`/api/leaderboard?user_id=${state.me}`)]);
  const html = `<div class="row between"><span><b>Zone ${c.zone_id}</b> · ${esc(c.zone_name)}</span><span class="muted">${c.car_free_7d} / ${c.target} car-free actions</span></div>
    <div class="progress" role="progressbar" aria-valuenow="${c.car_free_7d}" aria-valuemax="${c.target}"><div style="width:${c.progress * 100}%"></div></div>
    <div class="tiny">${esc(c.line)} Zone total: ${fmt(c.kg_7d, 2)} kg CO2e this week (est.).</div>`;
  $("#challengeHome").innerHTML = html; $("#challengeHood").innerHTML = html;
  $("#headline").textContent = "📣 " + lb.headline;
  state.lb = lb; renderBoard();
  if (map) refreshMap();
}
function renderBoard() {
  const lb = state.lb; if (!lb) return;
  const myZone = state.users.find(u => u.id === state.me)?.zone_id;
  $("#board").innerHTML = state.board === "zones"
    ? lb.zones.map(z => `<li class="${z.id === myZone ? "me" : ""}">Zone ${z.id} · ${esc(z.name)}<span class="r">${fmt(z.kg_7d, 1)} kg</span></li>`).join("")
    : lb.users.map(u => `<li class="${u.id === state.me ? "me" : ""}">${esc(u.name)}<span class="r">${fmt(u.week_kg, 1)} kg</span></li>`).join("");
}
$$(".segb").forEach(b => b.onclick = () => { state.board = b.dataset.board; $$(".segb").forEach(x => x.classList.toggle("active", x === b)); renderBoard(); });

/* ---------- map ---------- */
let map, zoneLayer, labels = [];
function ensureMap() {
  if (map || !window.L) { if (!window.L) $("#map").innerHTML = '<p class="muted" style="padding:1rem">Leaflet did not load (frontend/vendor/leaflet is missing).</p>'; return; }
  map = L.map("map", {scrollWheelZoom: false}).setView([43.46, -79.70], 12);
  const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {maxZoom: 18, attribution: "&copy; OpenStreetMap contributors"}).addTo(map);
  tiles.once("tileerror", () => { $("#map").style.background = "#dfe9e1"; toast("Street map tiles need internet. Zones still work offline."); });
  $("#mapLegend").innerHTML = `Green Index <span>0</span><span class="ramp">${GREENS.map(c => `<span style="background:${c}"></span>`).join("")}</span><span>100</span> · thick outline = your zone`;
  refreshMap();
}
async function refreshMap() {
  const gj = await api("/api/zones"); state.zones = gj;
  const myZone = state.users.find(u => u.id === state.me)?.zone_id;
  if (zoneLayer) zoneLayer.remove(); labels.forEach(l => l.remove()); labels = [];
  zoneLayer = L.geoJSON(gj, {
    style: f => ({fillColor: giColor(f.properties.green_index), fillOpacity: .72, color: f.properties.id === myZone ? "#0b3d22" : "#ffffff", weight: f.properties.id === myZone ? 4 : 1.5}),
    onEachFeature: (f, layer) => {
      const p = f.properties;
      layer.bindTooltip(`<b>Zone ${p.id}: ${esc(p.name)}</b><br>Green Index ${fmt(p.green_index)}<br>${fmt(p.kg_7d, 2)} kg CO2e avoided this week (est.)<br>${p.actions_7d} actions · ${p.residents} users`, {sticky: true});
      layer.on("click", () => { state.selectedZone = p.id; renderZoneCard(p); });
      layer.on("mouseover", () => layer.setStyle({fillOpacity: .9})); layer.on("mouseout", () => layer.setStyle({fillOpacity: .72}));
      labels.push(L.tooltip({permanent: true, direction: "center", className: "zonelabel"}).setLatLng(layer.getBounds().getCenter()).setContent(`${p.id} · ${fmt(p.green_index, 0)}`).addTo(map));
    }
  }).addTo(map);
  if (!refreshMap.fitted) { map.fitBounds(zoneLayer.getBounds(), {padding: [10, 10]}); refreshMap.fitted = true; }
  const sel = gj.features.find(f => f.properties.id === (state.selectedZone || myZone));
  if (sel) renderZoneCard(sel.properties);
}
function renderZoneCard(p) {
  const t = p.trees;
  $("#zoneCard").innerHTML = `<h2>Zone ${p.id} · ${esc(p.name)}</h2>
    <p><span class="gi" style="background:${giColor(p.green_index)};color:${p.green_index > 45 ? "#fff" : "#0b3d22"}">Green Index ${fmt(p.green_index)}</span></p>
    <div class="kv">
      <span>CO2e avoided, last 7 days</span><b>${fmt(p.kg_7d, 2)} kg</b>
      <span>Actions this week</span><b>${p.actions_7d}</b>
      <span>Users in zone</span><b>${p.residents}</b>
      <span>Tree canopy (${esc(p.land_use)})</span><b>${fmt(p.canopy_pct)}%</b>
      <span>Cooling from canopy</span><b>−${fmt(t.cooling_c, 2)} °C</b>
      <span>Rain caught by canopy</span><b>${fmt(t.rain_litres / 1e6, 0)} million L</b>
      <span>Zone area (approx.)</span><b>${fmt(p.area_km2, 1)} km²</b>
    </div>
    <p class="note">All estimated. Canopy % is the 2006 Oakville tree study value for the zone's main land use. Cooling = 0.3 °C per 10% canopy (WRI). Rain = 66 L per m² of canopy (US study, Selbig et al. 2022).</p>`;
}

/* ---------- what-if ---------- */
let whatT;
$("#whatif").oninput = e => { $("#whatPct").textContent = e.target.value; clearTimeout(whatT); whatT = setTimeout(refreshWhat, 120); };
async function refreshWhat() {
  const r = await api(`/api/whatif?pct=${$("#whatif").value}`);
  const W = 360, H = 120, max = Math.max(r.after_kg, 1) * 1.1, bars = [["Now", r.before_kg, "#9aa59e"], ["What if", r.after_kg, "#238b45"]];
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="weekly CO2e avoided before and after">`;
  bars.forEach(([lab, v, c], i) => { const y = 14 + i * 50, w = (W - 120) * v / max; svg += `<text x="0" y="${y + 20}" font-size="12" fill="#1b2620">${lab}</text><rect x="64" y="${y}" width="${Math.max(w, 2)}" height="30" rx="4" fill="${c}"/><text x="${70 + w}" y="${y + 20}" font-size="12" fill="#1b2620" font-weight="700">${fmt(v, 1)} kg</text>`; });
  svg += `</svg>`;
  $("#whatChart").innerHTML = svg + `<p class="tiny">If ${r.pct}% more bus trips were taken (${r.bus_trips_7d} logged this week), all zones together would avoid <b>${fmt(r.gain_kg, 2)} kg</b> more CO2e this week. <span class="tag est">estimated</span></p>`;
}

/* ---------- 3D ---------- */
$("#load3d").onclick = async () => {
  $("#view3d").innerHTML = '<span class="muted">Loading 3D…</span>';
  try { const m = await import("./view3d.js"); const gj = state.zones || await api("/api/zones"); m.render($("#view3d"), gj, state.users.find(u => u.id === state.me)?.zone_id); }
  catch (e) { $("#view3d").innerHTML = `<p class="muted">3D view could not load: ${esc(e.message)}</p>`; }
};

/* ---------- webcam scan ---------- */
let stream;
$("#camBtn").onclick = async () => {
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; $("#video").srcObject = null; $("#camBtn").textContent = "Start camera"; $("#snapBtn").disabled = true; $("#scanPlaceholder").hidden = false; $(".scanbox").classList.remove("live"); return; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({video: {width: {ideal: 1920}, height: {ideal: 1080}, facingMode: "environment"}});
    $("#video").srcObject = stream; await $("#video").play();
    $("#camBtn").textContent = "Stop camera"; $("#snapBtn").disabled = false; $("#scanPlaceholder").hidden = true; $(".scanbox").classList.add("live");
  } catch (e) { $("#scanOut").innerHTML = `<p class="err">Camera not available: ${esc(e.message)}. You can upload a photo instead.</p>`; }
};
$("#snapBtn").onclick = () => {
  const v = $("#video"), c = $("#canvas"); c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext("2d").drawImage(v, 0, 0); c.toBlob(b => sendScan(b), "image/jpeg", 0.92);
};
$("#fileInput").onchange = e => { const f = e.target.files[0]; if (f) sendScan(f); e.target.value = ""; };
async function sendScan(blob) {
  const out = $("#scanOut"); out.innerHTML = `<p class="muted">🔍 Reading…</p>`;
  const fd = new FormData(); fd.append("image", blob, "scan.jpg");
  let r;
  try { r = await api("/api/scan", {method: "POST", body: fd}); } catch (e) { r = {ok: false, error: e.message}; }
  showConfirm(r);
}
function showConfirm(r) {
  const out = $("#scanOut");
  const found = r.ok && r.mode;
  const title = !r.ok ? `⚠️ ${esc(r.error)}` : found ? `Found: <b>${ICON[r.mode]} ${LABEL[r.mode]}</b> <span class="tag">${esc(r.confidence)} confidence</span>` : `Couldn't tell what this is. Pick it below.`;
  const extras = r.ok ? [r.date && `date ${esc(r.date)}`, r.amount != null && `amount $${fmt(r.amount, 2)}`, r.keywords?.length && `matched: ${esc(r.keywords.join(", "))}`].filter(Boolean).join(" · ") : "";
  out.innerHTML = `<div class="confirm"><div>${title}</div>${extras ? `<div class="tiny muted">${extras}</div>` : ""}
    <div class="fields2"><label>Habit<select id="cMode">${Object.keys(LABEL).filter(m => m !== "car").map(m => `<option value="${m}" ${m === (r.mode || "bus") ? "selected" : ""}>${LABEL[m]}</option>`).join("")}</select></label>
    <label>Distance (km)<input id="cKm" type="number" min="0.1" step="0.1" value="${r.km || $("#km").value}" style="width:6rem"></label>
    <button class="btn primary" id="cOk">✓ Confirm and log</button><button class="btn ghost" id="cNo">Discard</button></div>
    ${r.text ? `<details><summary class="tiny">What the camera read</summary><pre>${esc(r.text)}</pre></details>` : ""}</div>`;
  const syncKm = () => $("#cKm").disabled = $("#cMode").value === "refill"; $("#cMode").onchange = syncKm; syncKm();
  $("#cOk").onclick = async () => { const res = await logAction($("#cMode").value, $("#cKm").value, "scan"); if (res) out.innerHTML = `<p>✅ Logged from scan. ${fmt(res.impact.co2e_avoided_kg, 2)} kg CO2e avoided (est.)</p>`; };
  $("#cNo").onclick = () => out.innerHTML = "";
}

/* ---------- profile ---------- */
let profile;
async function loadProfile() {
  profile = await api(`/api/users/${state.me}`);
  const zs = state.zones || await api("/api/zones"); state.zones = zs;
  $("#pZone").innerHTML = zs.features.map(f => `<option value="${f.properties.id}">Zone ${f.properties.id} · ${esc(f.properties.name)}</option>`).join("");
  $("#pName").value = profile.name; $("#pStatus").value = profile.status; $("#pEmail").value = profile.email; $("#pPhone").value = profile.phone;
  $("#pSchool").value = profile.school; $("#pBio").value = profile.bio; $("#pZone").value = profile.zone_id;
  $("#pZoneLine").textContent = `Zone ${profile.zone_id} · ${profile.zone_name}${profile.is_sample ? " · sample user" : ""}`;
  paintAvatar($("#pAvatar"), profile); $("#saveMsg").textContent = "";
  const st = state.stats; if (st) $("#pStats").innerHTML = `<span>🌿 <b>${fmt(st.total_kg, 1)}</b> kg saved</span><span>🔥 <b>${st.streak}</b>-day streak</span><span>⭐ Level <b>${st.level}</b></span><span>🏅 <b>${st.badges.filter(b => b.unlocked).length}</b>/5 badges</span><span>👥 <b>${profile.friends.length}</b> friends</span>`;
  $("#friends").innerHTML = profile.friends.length ? profile.friends.map(f => `<li>${avatarHTML(f)}<div class="grow"><b>${esc(f.name)}</b><div class="status">${f.status ? "“" + esc(f.status) + "”" : ""}</div><div class="fs">Zone ${f.zone_id} · 🔥 ${f.streak}-day streak · ${fmt(f.week_kg, 1)} kg this week · Lv ${f.level} · ${f.badges} badges</div></div><button class="x" data-id="${f.id}" title="Remove friend">✕</button></li>`).join("") : `<li class="muted">No friends yet.</li>`;
  $$("#friends .x").forEach(b => b.onclick = async () => { await api(`/api/users/${state.me}/friends/${b.dataset.id}`, {method: "DELETE"}); loadProfile(); });
  const ids = new Set(profile.friends.map(f => f.id));
  const options = state.users.filter(u => u.id !== state.me && !ids.has(u.id));
  $("#addFriendSel").innerHTML = options.length ? options.map(u => `<option value="${u.id}">${esc(u.name)}</option>`).join("") : `<option value="">Everyone is already a friend</option>`;
  $("#addFriendBtn").disabled = !options.length;
}
$("#addFriendBtn").onclick = async () => { const id = $("#addFriendSel").value; if (!id) return; await api(`/api/users/${state.me}/friends`, {method: "POST", json: {friend_id: Number(id)}}); toast("Friend added"); loadProfile(); };
$("#profileForm").onsubmit = async e => {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(e.target)); body.zone_id = Number(body.zone_id);
  try { await api(`/api/users/${state.me}`, {method: "PUT", json: body}); await loadUsers(); await loadProfile(); $("#saveMsg").textContent = "Saved ✓"; refreshSide(); }
  catch (err) { $("#saveMsg").innerHTML = `<span class="err">${esc(err.message)}</span>`; }
};
$("#avatarInput").onchange = async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  const img = await createImageBitmap(f).catch(() => null); if (!img) return toast("That file is not an image");
  const s = 256, c = document.createElement("canvas"); c.width = c.height = s;
  const k = Math.max(s / img.width, s / img.height), w = img.width * k, h = img.height * k;
  c.getContext("2d").drawImage(img, (s - w) / 2, (s - h) / 2, w, h);
  try { await api(`/api/users/${state.me}`, {method: "PUT", json: {avatar: c.toDataURL("image/jpeg", 0.85)}}); await loadUsers(); loadProfile(); toast("Picture updated"); }
  catch (err) { toast(err.message); }
};
$("#removeAvatar").onclick = async () => { await api(`/api/users/${state.me}`, {method: "PUT", json: {avatar: ""}}); await loadUsers(); loadProfile(); };
$("#newUserBtn").onclick = async () => {
  const name = prompt("Name for the new user?"); if (!name) return;
  try { const u = await api("/api/users", {method: "POST", json: {name, zone_id: profile?.zone_id || 1}}); await switchUser(u.id); showTab("profile"); toast("User created. Fill in the details."); }
  catch (err) { toast(err.message); }
};

/* ---------- sources ---------- */
async function showSources() {
  const f = await api("/api/factors");
  $("#sourcesBody").innerHTML = `<p class="tiny">Car baseline = ${fmt(f.car_kg_per_km, 4)} kg CO2e per km (litres per 100 km × kg CO2 per litre). Every number below lives in <code>data/factors.csv</code>.</p>
  <table class="src"><tr><th>Factor</th><th>Value</th><th>Unit</th><th>Label</th><th>Source</th></tr>${f.factors.map(r => `<tr><td><code>${esc(r.key)}</code></td><td>${esc(r.value)}</td><td>${esc(r.unit)}</td><td><span class="tag ${/estimate/.test(r.label) ? "est" : ""}">${esc(r.label)}</span></td><td>${esc(r.source)}${r.url ? ` <a href="${esc(r.url)}" target="_blank" rel="noopener">link</a>` : ""}</td></tr>`).join("")}</table>`;
  $("#sourcesModal").hidden = false;
}
$("#sourcesBtn").onclick = showSources; $("#sourcesBtn2").onclick = showSources;
$("#srcClose").onclick = () => $("#sourcesModal").hidden = true;
$$(".modal").forEach(m => m.onclick = e => { if (e.target === m) m.hidden = true; });
document.addEventListener("keydown", e => { if (e.key === "Escape") $$(".modal").forEach(m => m.hidden = true); });

/* ---------- boot ---------- */
async function refreshHood() { if (map) refreshMap(); refreshWhat(); }
async function refreshAll() { renderStats(await api(`/api/stats/${state.me}`)); await refreshSide(); refreshWhat(); }
(async () => {
  await loadUsers(); await refreshAll();
  const h = location.hash.slice(1); if (["home", "hood", "profile"].includes(h)) showTab(h);
})();
