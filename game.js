/* 시계태엽 성소 — 순수 게임 로직 (DOM/Three.js 없음, Node에서도 동작)
 * 격자 기호: # 벽 · . 바닥 · P 플레이어 · G 가고일 · X 출구 · / \ 거울 · > < ^ v 햇빛 창(빛 방향) */
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // 0 위(북) 1 오른(동) 2 아래(남) 3 왼(서)
const SUN = { "^": 0, ">": 1, v: 2, "<": 3 };

export function parseLevel(def) {
  const rows = def.grid.map((r) => r.replace(/K/g, "\\"));
  const H = rows.length, W = Math.max(...rows.map((r) => r.length));
  const tiles = [], mirrors = [], suns = [], gargoyles = [];
  let player = null, exit = null;
  for (let y = 0; y < H; y++) {
    const line = [];
    for (let x = 0; x < W; x++) {
      const c = rows[y][x] ?? "#";
      let tile = ".";
      if (c === "#" || c === " ") tile = "#";
      else if (c in SUN) { tile = "S"; suns.push({ x, y, d: SUN[c] }); }
      else if (c === "/" || c === "\\") { tile = "M"; mirrors.push({ x, y, o: c === "/" ? 0 : 1 }); }
      else if (c === "P") player = [x, y];
      else if (c === "G") gargoyles.push([x, y]);
      else if (c === "X") { tile = "X"; exit = [x, y]; }
      line.push(tile);
    }
    tiles.push(line);
  }
  const mirrorAt = new Map(mirrors.map((m, i) => [m.y * W + m.x, i]));
  return { ...def, W, H, tiles, mirrors, suns, mirrorAt, start: { p: player, m: mirrors.map((m) => m.o), g: gargoyles, t: 0 }, exit, tick: def.tick || 2 };
}

export function validate(L) {
  const errs = [];
  if (L.W < 5 || L.H < 5 || L.W > 13 || L.H > 13) errs.push("size 5..13");
  if (!L.start.p) errs.push("no P");
  if (!L.exit) errs.push("no X");
  if (!L.suns.length) errs.push("no sun");
  if (!L.start.g.length || L.start.g.length > 4) errs.push("1..4 G");
  if (L.mirrors.length > 6) errs.push("<=6 mirrors");
  return errs;
}

const tileAt = (L, x, y) => (x < 0 || y < 0 || x >= L.W || y >= L.H ? "#" : L.tiles[y][x]);
const gIndex = (g, x, y) => g.findIndex((q) => q[0] === x && q[1] === y);

/** 빛 경로 계산: segs = [[x1,y1,x2,y2], ...] (칸 중심 좌표), cells = 빛이 지나는 칸, hits = 맞은 가고일 index */
export function beam(L, s) {
  const segs = [], cells = new Set(), hits = [];
  for (const sun of L.suns) {
    let x = sun.x, y = sun.y, d = sun.d, sx = x, sy = y;
    const seen = new Set();
    for (let n = 0; n < 400; n++) {
      const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
      const t = tileAt(L, nx, ny);
      if (t === "#" || t === "S") { segs.push([sx, sy, x + DIRS[d][0] * 0.5, y + DIRS[d][1] * 0.5]); break; }
      x = nx; y = ny;
      const key = (y * L.W + x) * 4 + d;
      if (seen.has(key)) { segs.push([sx, sy, x, y]); break; }
      seen.add(key);
      cells.add(y * L.W + x);
      if (s.p[0] === x && s.p[1] === y) { segs.push([sx, sy, x, y]); break; }
      const gi = gIndex(s.g, x, y);
      if (gi >= 0) { hits.push(gi); segs.push([sx, sy, x, y]); break; }
      if (t === "M") {
        segs.push([sx, sy, x, y]); sx = x; sy = y;
        const o = s.m[L.mirrorAt.get(y * L.W + x)];
        const [dx, dy] = DIRS[d];
        const nd = o === 0 ? [-dy, -dx] : [dy, dx];
        d = DIRS.findIndex((q) => q[0] === nd[0] && q[1] === nd[1]);
      }
    }
  }
  return { segs, cells, hits };
}

function shatter(L, s, events) {
  for (;;) {
    const { hits } = beam(L, s);
    if (!hits.length) return;
    const dead = new Set(hits);
    for (const i of [...dead].sort((a, b) => b - a)) events.push({ type: "shatter", at: s.g[i], i });
    s.g = s.g.filter((_, i) => !dead.has(i));
  }
}

const passable = (t) => t === "." || t === "X";

/** 플레이어까지의 BFS 거리장 */
function distField(L, s) {
  const D = new Int16Array(L.W * L.H).fill(-1);
  const q = [s.p[1] * L.W + s.p[0]];
  D[q[0]] = 0;
  for (let h = 0; h < q.length; h++) {
    const c = q[h], x = c % L.W, y = (c / L.W) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (!passable(tileAt(L, nx, ny))) continue;
      const n = ny * L.W + nx;
      if (D[n] < 0) { D[n] = D[c] + 1; q.push(n); }
    }
  }
  return D;
}

/** 한 턴 진행. action: 0~3 이동(거울에 부딪히면 거울 회전), 4 대기. 불가능하면 {invalid, reason} */
export function step(L, s0, action) {
  const s = { p: [...s0.p], m: [...s0.m], g: s0.g.map((q) => [...q]), t: s0.t };
  const events = [];
  if (action < 4) {
    const [dx, dy] = DIRS[action];
    const nx = s.p[0] + dx, ny = s.p[1] + dy, t = tileAt(L, nx, ny);
    if (t === "#" || t === "S") return { invalid: true, reason: "wall" };
    if (gIndex(s.g, nx, ny) >= 0) return { invalid: true, reason: "gargoyle" };
    if (t === "M") { const i = L.mirrorAt.get(ny * L.W + nx); s.m[i] ^= 1; events.push({ type: "rotate", i }); }
    else if (t === "X" && s.g.length) return { invalid: true, reason: "locked" };
    else { s.p = [nx, ny]; events.push({ type: "move", dir: action }); }
  } else events.push({ type: "wait" });
  s.t++;
  shatter(L, s, events);
  let status = "play";
  if (s.t % L.tick === 0 && s.g.length) {
    const D = distField(L, s);
    for (const [gi, q] of s.g.entries()) {
      const cur = D[q[1] * L.W + q[0]];
      let best = null, bd = cur < 0 ? 1e9 : cur;
      for (const [dx, dy] of DIRS) {
        const nx = q[0] + dx, ny = q[1] + dy;
        const dd = passable(tileAt(L, nx, ny)) ? D[ny * L.W + nx] : -1;
        if (dd < 0 || dd >= bd) continue;
        if (gIndex(s.g, nx, ny) >= 0) continue;
        best = [nx, ny]; bd = dd;
      }
      if (best) {
        events.push({ type: "gmove", i: gi, from: [...q], to: best });
        q[0] = best[0]; q[1] = best[1];
        if (q[0] === s.p[0] && q[1] === s.p[1]) status = "caught";
      }
    }
    if (status !== "caught") shatter(L, s, events);
  }
  if (status === "play" && L.exit && s.p[0] === L.exit[0] && s.p[1] === L.exit[1] && !s.g.length) status = "won";
  return { state: s, events, status };
}

const keyOf = (L, s) => s.p[1] * L.W + s.p[0] + "|" + s.m.join("") + "|" + s.g.map((q) => q[1] * L.W + q[0]).sort((a, b) => a - b).join(",") + "|" + (s.t % L.tick);

/** BFS 최단 해법. 반환: 행동 배열 또는 null(해 없음) / undefined(탐색 한도 초과) */
export function solve(L, s0 = L.start, limit = 250000) {
  const seen = new Map([[keyOf(L, s0), null]]);
  const q = [[s0, null, -1]];
  for (let h = 0; h < q.length; h++) {
    const [s] = q[h];
    for (let a = 0; a < 5; a++) {
      const r = step(L, s, a);
      if (r.invalid || r.status === "caught") continue;
      if (r.status === "won") {
        const path = [a];
        for (let k = h; q[k][1] !== null; k = q[k][1]) path.unshift(q[k][2]);
        return path;
      }
      const k = keyOf(L, r.state);
      if (seen.has(k)) continue;
      seen.set(k, h);
      q.push([r.state, h, a]);
      if (q.length > limit) return undefined;
    }
  }
  return null;
}

/* ---------- 기본 레벨 (모두 solve()로 풀이 가능 여부 검증됨) ---------- */
export const LEVELS = [
  { id: "dawn", tick: 2, grid: [
    "#########",
    "#>......#",
    "#.......#",
    "#.......#",
    "#P..G..X#",
    "#########"] },
  { id: "mirror", tick: 2, grid: [
    "#########",
    "#v#####X#",
    "#.#...G.#",
    "#.#.###.#",
    "#/..#...#",
    "#P..#...#",
    "#########"] },
  { id: "gallery", tick: 2, grid: [
    "##########",
    "#>....\\..#",
    "#.###....#",
    "#...G..#.#",
    "#.#....#.#",
    "#.#.G....#",
    "#P.....#X#",
    "##########"] },
  { id: "bell", tick: 1, grid: [
    "###########",
    "#P..#.....#",
    "#.#.#.###.#",
    "#.#.......<",
    "#.###/#.#.#",
    "#...G.#G#.#",
    "###.#.....#",
    "#X..\\..#..#",
    "###########"] },
  { id: "crown", tick: 2, grid: [
    "###########",
    "#>........#",
    "#.#\\##.##.#",
    "#.#G.....G#",
    "#...#.#...#",
    "#P..#X#...#",
    "#...#.#...#",
    "#/.G....\\.#",
    "#####^#####"] },
];

/* 데모용: 'Gemini가 생성한' 예시 레벨 (사전 생성) */
export const DEMO_AI_LEVEL = {
  id: "ai-demo", tick: 2, ai: true,
  name: { ko: "녹슨 해시계의 회랑", en: "Corridor of the Rusted Sundial" },
  lore: { ko: "해시계 바늘이 멈춘 회랑. 두 석상이 그림자 속에서 눈을 뜬다. 거울 하나를 비틀어 정오의 빛을 회랑 끝까지 보내라.", en: "A corridor where the sundial's hand stopped. Two statues open their eyes in the shade. Twist a single mirror to send noon light down the hall." },
  grid: [
    "##########",
    "#P.....#.#",
    "#.####.#.#",
    "#....G...#",
    "##.##.##.#",
    "#..G.....#",
    "#.##.#.#X#",
    "#...\\....#",
    "####^#####"],
};
