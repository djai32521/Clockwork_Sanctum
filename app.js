/* 시계태엽 성소 — Google AI Studio(Gemini API) + Three.js 3D 빛 반사 퍼즐
 * 서버 없이 브라우저에서 Gemini REST API를 직접 호출합니다. */
import { I18N } from "./i18n.js";
import { LEVELS, DEMO_AI_LEVEL, parseLevel, validate, step, solve, beam, DIRS } from "./game.js";

const $ = (s) => document.querySelector(s);
const API = "https://generativelanguage.googleapis.com/v1beta/models/";
const qs = new URLSearchParams(location.search);
const DEMO = qs.has("demo");
if (qs.get("lang")) localStorage.setItem("cws.lang", qs.get("lang") === "en" ? "en" : "ko");

const st = {
  lang: localStorage.getItem("cws.lang") || "ko",
  key: localStorage.getItem("cws.key") || "",
  model: localStorage.getItem("cws.model") || "gemini-2.5-flash",
  progress: JSON.parse(localStorage.getItem("cws.progress") || "{}"),
  ai: JSON.parse(localStorage.getItem("cws.ai") || "[]"),
  def: null, L: null, s: null, hist: [], moves: 0, status: "play",
};
if (DEMO && !st.ai.some((l) => l.id === DEMO_AI_LEVEL.id)) st.ai.unshift(DEMO_AI_LEVEL);
const t = (k) => I18N[st.lang][k] ?? k;
const esc = (s = "") => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const loc = (v) => (v && typeof v === "object" ? v[st.lang] || v.ko || v.en : v || "");
const nameOf = (d) => loc(d.name) || I18N[st.lang].levelNames[d.id] || d.id;
const loreOf = (d) => loc(d.lore) || I18N[st.lang].lore[d.id] || "";
const saveAi = () => localStorage.setItem("cws.ai", JSON.stringify(st.ai.filter((l) => l.id !== DEMO_AI_LEVEL.id)));
function toast(msg) { const el = $("#toast"); el.textContent = msg; el.classList.add("on"); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove("on"), 2600); }

/* ---------- Gemini 호출 ---------- */
async function gemini(prompt, schema, temperature = 0.9) {
  if (!st.key) throw new Error(t("needKey"));
  const body = { contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature } };
  if (schema) Object.assign(body.generationConfig, { responseMimeType: "application/json", responseSchema: schema });
  const r = await fetch(API + encodeURIComponent(st.model) + ":generateContent", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": st.key },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || r.statusText);
  const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  return schema ? JSON.parse(text) : text;
}

const LEVEL_SCHEMA = {
  type: "OBJECT",
  properties: {
    name: { type: "STRING", description: "성소(레벨) 이름, 12자 내외" },
    lore: { type: "STRING", description: "분위기 있는 한두 문장 설명 + 공략의 실마리" },
    tick: { type: "INTEGER", description: "가고일이 몇 턴마다 움직이는지: 1 또는 2" },
    grid: { type: "ARRAY", items: { type: "STRING" }, description: "모든 행의 길이가 같은 격자" },
  },
  required: ["name", "lore", "tick", "grid"],
};

const DIFF = {
  easy: "7~9칸 크기, 가고일 1개, 거울 0~1개, tick 2",
  normal: "9~10칸 크기, 가고일 2개, 거울 1~2개, 태양 1~2개, tick 2",
  hard: "10~12칸 크기, 가고일 3개, 거울 2~4개, 태양 2개, tick 1 또는 2",
};

function levelPrompt(theme, diff, feedback) {
  return `당신은 턴제 퍼즐 게임 "시계태엽 성소"의 레벨 디자이너입니다. 새 레벨을 JSON으로 설계하세요.
규칙:
- 격자 기호: # 벽, . 바닥, P 플레이어(정확히 1개), G 가고일, X 출구(정확히 1개), / 와 K 거울(K는 역슬래시 방향 거울), > < ^ v 햇빛 창(벽에 박힌 태양, 기호 방향으로 빛을 쏨).
- 빛은 직진하다가 거울에서 90° 꺾이고(/ : 오른쪽→위, K : 오른쪽→아래), 벽·플레이어·가고일에서 멈춥니다. 빛에 닿은 가고일은 부서집니다.
- 플레이어는 상하좌우 한 칸씩 이동하고, 거울 칸으로 걸어가면 거울이 / ↔ K 로 회전합니다(한 턴 소모).
- 가고일은 tick 턴마다 플레이어를 향해 최단 경로로 한 칸 다가오며, 플레이어 칸에 들어오면 플레이어가 집니다.
- 모든 가고일을 부순 뒤 출구에 도착하면 승리. 가장자리는 벽(#) 또는 햇빛 창으로 둘러싸세요.
- 시작 시점에 가고일이 이미 빛 위에 있으면 안 됩니다. 가고일을 빛으로 유인하거나 거울을 돌려야 풀리도록 만드세요.
난이도: ${DIFF[diff]}
테마: ${theme || "자유"}
name과 lore는 ${st.lang === "ko" ? "한국어" : "English"}로 작성하세요.
예시(형식 참고용, 그대로 쓰지 말 것):
${JSON.stringify(["##########", "#>....K..#", "#.###....#", "#...G..#.#", "#.#....#.#", "#.#.G....#", "#P.....#X#", "##########"])}
${feedback ? "\n이전 설계가 검증에 실패했습니다: " + feedback + "\n문제를 고쳐서 다시 설계하세요." : ""}`;
}

async function generateLevel() {
  const box = $("#genStatus"), btn = $("#genBtn");
  if (DEMO || !st.key) {
    if (!DEMO) { toast(t("needKey")); openKey(); return; }
    btn.disabled = true; box.textContent = t("generating");
    await new Promise((r) => setTimeout(r, 900));
    box.textContent = t("demoGen"); btn.disabled = false;
    loadLevel(DEMO_AI_LEVEL); return;
  }
  btn.disabled = true;
  let feedback = "";
  try {
    for (let n = 1; n <= 3; n++) {
      box.textContent = t("generating");
      const r = await gemini(levelPrompt($("#themeIn").value.trim(), $("#diffSel").value, feedback), LEVEL_SCHEMA);
      const W = Math.max(...r.grid.map((x) => x.length));
      const def = { id: "ai-" + Date.now(), ai: true, name: r.name, lore: r.lore, tick: r.tick === 1 ? 1 : 2, grid: r.grid.map((x) => x.padEnd(W, "#")) };
      box.textContent = t("verifying");
      await new Promise((ok) => setTimeout(ok, 30));
      let err = "";
      try {
        const L = parseLevel(def);
        const v = validate(L);
        if (v.length) err = v.join(", ");
        else if (beam(L, L.start).hits.length) err = "gargoyle already in light at start";
        else {
          const sol = solve(L, L.start, 200000);
          if (sol === null) err = "unsolvable (no path to win)";
          else if (sol === undefined) err = "too complex for solver";
          else if (sol.length < 6) err = "too easy (solved in " + sol.length + " moves)";
          else def.par = sol.length;
        }
      } catch (e) { err = "parse error " + e.message; }
      if (!err) {
        st.ai.unshift(def); saveAi(); renderLists(); loadLevel(def);
        box.textContent = t("genOk")(def.name, def.par); return;
      }
      feedback = err; box.textContent = t("retry")(n, err);
    }
    box.textContent = t("genFail");
  } catch (e) { box.textContent = e.message; }
  finally { btn.disabled = false; }
}

async function oracleHint() {
  const box = $("#oracleTxt");
  if (st.status !== "play" || !st.s) return;
  box.classList.add("on"); box.textContent = t("thinking");
  await new Promise((r) => setTimeout(r, 30));
  const sol = solve(st.L, st.s, 200000);
  if (!sol) { box.textContent = t("trapped"); return; }
  const next = sol.slice(0, 3).map((a) => t("dirs")[a]);
  if (DEMO || !st.key) { box.textContent = t("hintTpl")(next[0], sol.length); return; }
  try {
    const txt = await gemini(`당신은 퍼즐 게임 "시계태엽 성소"의 신비로운 오라클입니다. 플레이어가 막혔습니다.
현재 맵(# 벽, P 플레이어, G 가고일, X 출구, / \\ 거울, > < ^ v 태양):
${currentAscii()}
솔버가 계산한 최단 해법은 앞으로 ${sol.length}수이고, 다음 세 수는: ${next.join(" → ")} 입니다.
이 정보를 바탕으로 ${st.lang === "ko" ? "한국어" : "English"}로 2문장 이내의 운치 있는 힌트를 주세요. 첫 수의 방향 기호(${next[0]})는 반드시 포함하고, 왜 그 수가 좋은지(빛, 거울, 가고일 유인)를 은유적으로 암시하세요.`, null, 0.8);
    box.textContent = txt.trim();
  } catch (e) { box.textContent = t("hintTpl")(next[0], sol.length) + " · " + e.message; }
}

function currentAscii() {
  const { L, s } = st;
  const rows = L.tiles.map((r) => r.map((c) => (c === "M" || c === "S" ? "?" : c)));
  L.suns.forEach((q) => (rows[q.y][q.x] = "^>v<"[q.d]));
  L.mirrors.forEach((m, i) => (rows[m.y][m.x] = s.m[i] ? "\\" : "/"));
  s.g.forEach(([x, y]) => (rows[y][x] = "G"));
  rows[s.p[1]][s.p[0]] = "P";
  return rows.map((r) => r.join("")).join("\n");
}

/* ---------- 게임 진행 ---------- */
let scene = null;
function loadLevel(def) {
  st.def = def; st.L = parseLevel(def); st.s = st.L.start; st.hist = []; st.moves = 0; st.status = "play";
  if (def.par == null) { const sol = solve(st.L); def.par = sol ? sol.length : null; }
  $("#overlay").hidden = true;
  $("#oracleTxt").classList.remove("on"); $("#oracleTxt").innerHTML = t("oracleEmpty");
  scene?.load(st.L, st.s);
  localStorage.setItem("cws.last", def.id);
  renderLists(); hud();
}

function act(a) {
  if (st.status !== "play" || !st.s) return;
  const r = step(st.L, st.s, a);
  if (r.invalid) { if (r.reason === "locked") toast(t("locked")); return; }
  st.hist.push(st.s); st.s = r.state; st.moves++; st.status = r.status;
  scene?.sync(st.s, r.events);
  hud();
  if (st.status === "won") {
    const best = st.progress[st.def.id];
    if (!best || st.moves < best) { st.progress[st.def.id] = st.moves; localStorage.setItem("cws.progress", JSON.stringify(st.progress)); }
    renderLists();
    setTimeout(() => overlay(t("winTitle"), t("winBody")(st.moves, st.def.par ?? "–"), [[t("next"), nextLevel, true], [t("again"), () => loadLevel(st.def)]]), 500);
  } else if (st.status === "caught") {
    setTimeout(() => overlay(t("loseTitle"), t("loseBody"), [[t("undo"), undo, true], [t("restart"), () => loadLevel(st.def)]]), 350);
  }
}
function undo() {
  if (!st.hist.length) return;
  st.s = st.hist.pop(); st.moves = Math.max(0, st.moves - 1); st.status = "play"; $("#overlay").hidden = true;
  scene?.sync(st.s, [], true); hud();
}
function nextLevel() {
  const all = [...LEVELS, ...st.ai];
  const i = all.findIndex((l) => l.id === st.def.id);
  loadLevel(all[(i + 1) % all.length]);
}
function overlay(title, body, btns) {
  $("#ovTitle").textContent = title; $("#ovBody").textContent = body;
  const box = $("#ovBtns"); box.innerHTML = "";
  for (const [label, fn, primary] of btns) { const b = document.createElement("button"); b.textContent = label; b.className = primary ? "primary" : "ghost"; b.onclick = fn; box.append(b); }
  $("#overlay").hidden = false;
}

function hud() {
  const { L, s } = st;
  $("#lvName").textContent = nameOf(st.def);
  $("#lore").textContent = loreOf(st.def);
  $("#sMoves").textContent = st.moves;
  $("#sPar").textContent = st.def.par ?? "–";
  $("#sGargs").textContent = s.g.length;
  const left = L.tick - (s.t % L.tick);
  const alert = s.g.length > 0 && left === 1;
  $("#tick").classList.toggle("alert", alert);
  $("#tick").style.visibility = s.g.length ? "visible" : "hidden";
  $("#tickArc").style.strokeDashoffset = String(100.5 * (left - 1) / L.tick);
  $("#tickTxt").textContent = alert ? `${t("nextTick")} ${t("now")}` : `${t("nextTick")} ${left} ${t("turns")}`;
  scene?.setAlert(alert);
  $("#undoBtn").disabled = !st.hist.length;
}

function renderLists() {
  const item = (d) => {
    const b = document.createElement("button");
    b.className = "lv ghost" + (st.def?.id === d.id ? " cur" : "");
    const best = st.progress[d.id];
    b.innerHTML = `<span>${d.ai ? "✦ " : ""}${esc(nameOf(d))}</span><small>${best ? `<span class="ok">✓</span> ${t("best")} ${best}` : ""}</small>`;
    b.onclick = () => loadLevel(d);
    return b;
  };
  const a = $("#levelList"); a.innerHTML = ""; LEVELS.forEach((d, i) => { const b = item(d); b.firstChild.textContent = `${i + 1}. ${nameOf(d)}`; a.append(b); });
  const c = $("#aiList"); c.innerHTML = "";
  if (!st.ai.length) c.innerHTML = `<span class="muted small">${t("none")}</span>`;
  st.ai.forEach((d) => c.append(item(d)));
}

/* ---------- 입력 ---------- */
const KEYS = { ArrowUp: 0, w: 0, W: 0, ArrowRight: 1, d: 1, D: 1, ArrowDown: 2, s: 2, S: 2, ArrowLeft: 3, a: 3, A: 3, " ": 4 };
addEventListener("keydown", (e) => {
  if (e.target.closest("input,select,textarea,dialog")) return;
  if (e.key in KEYS) { e.preventDefault(); act(KEYS[e.key]); }
  else if (e.key === "z" || e.key === "Z") undo();
  else if (e.key === "r" || e.key === "R") loadLevel(st.def);
});
document.querySelectorAll(".pad button").forEach((b) => (b.onclick = () => act(+b.dataset.a)));
$("#undoBtn").onclick = undo;
$("#restartBtn").onclick = () => loadLevel(st.def);
$("#waitBtn").onclick = () => act(4);
$("#hintBtn").onclick = oracleHint;
$("#genBtn").onclick = generateLevel;

function stepToward(tx, ty) {
  const { L, s } = st;
  const d = Math.abs(tx - s.p[0]) + Math.abs(ty - s.p[1]);
  if (d === 0) return act(4);
  if (d === 1) return act(DIRS.findIndex(([dx, dy]) => s.p[0] + dx === tx && s.p[1] + dy === ty));
  // BFS로 클릭한 칸까지의 첫 걸음
  const ok = (x, y) => x >= 0 && y >= 0 && x < L.W && y < L.H && (L.tiles[y][x] === "." || (L.tiles[y][x] === "X" && !s.g.length)) && !s.g.some((q) => q[0] === x && q[1] === y);
  const prev = new Map([[s.p[1] * L.W + s.p[0], -1]]), q = [s.p];
  for (let h = 0; h < q.length; h++) {
    const [x, y] = q[h];
    for (let a = 0; a < 4; a++) {
      const nx = x + DIRS[a][0], ny = y + DIRS[a][1], k = ny * L.W + nx;
      const target = nx === tx && ny === ty;
      if (prev.has(k) || (!ok(nx, ny) && !target)) continue;
      prev.set(k, [y * L.W + x, a]);
      if (target || Math.abs(nx - tx) + Math.abs(ny - ty) === 0) {
        let c = k, first = a;
        while (prev.get(c) !== -1) { const [p, aa] = prev.get(c); first = aa; c = p; }
        return act(first);
      }
      if (ok(nx, ny)) q.push([nx, ny]);
    }
  }
}

/* ---------- 언어 / 키 ---------- */
function applyLang() {
  document.documentElement.lang = st.lang;
  document.querySelectorAll("[data-i18n]").forEach((el) => (el.innerHTML = t(el.dataset.i18n)));
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => (el.placeholder = t(el.dataset.i18nPh)));
  $("#langBtn").textContent = st.lang === "ko" ? "EN" : "한국어";
  if (st.def) { renderLists(); hud(); }
}
$("#langBtn").onclick = () => { st.lang = st.lang === "ko" ? "en" : "ko"; localStorage.setItem("cws.lang", st.lang); applyLang(); };
function openKey() { $("#keyIn").value = st.key; $("#modelIn").value = st.model; $("#keyDlg").showModal(); }
$("#keyBtn").onclick = openKey;
$("#keySave").onclick = () => {
  st.key = $("#keyIn").value.trim(); st.model = $("#modelIn").value.trim() || "gemini-2.5-flash";
  localStorage.setItem("cws.key", st.key); localStorage.setItem("cws.model", st.model); toast(t("saved"));
};

/* ---------- 시작 ---------- */
applyLang();
const all = [...LEVELS, ...st.ai];
const startId = qs.get("level") || localStorage.getItem("cws.last");
const first = all.find((l) => l.id === startId) || LEVELS[0];
try {
  const { createScene } = await import("./scene.js");
  const probe = document.createElement("canvas");
  if (!(probe.getContext("webgl2") || probe.getContext("webgl"))) throw new Error("no webgl");
  scene = createScene($("#view"));
  scene.setBeamCalc((s) => beam(st.L, s));
  const cv = scene.renderer.domElement;
  let down = null;
  cv.addEventListener("pointerdown", (e) => (down = [e.clientX, e.clientY]));
  cv.addEventListener("pointerup", (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8) return;
    const c = scene.pick(e.clientX, e.clientY);
    if (c) stepToward(c[0], c[1]);
  });
} catch (e) {
  $("#view").innerHTML = `<div class="nogl">${t("webgl")}</div>`;
}
loadLevel(first);
window.cws = { act, undo, loadLevel, levels: () => [...LEVELS, ...st.ai], solve: () => solve(st.L, st.s), state: () => st };
