/* 시계태엽 성소 — Three.js 아이소메트릭 렌더러 */
import * as THREE from "three";

const C = {
  bg: 0x140e0a, floorA: 0x6a5a4b, floorB: 0x5d4e41, wall: 0x41352d, wallTop: 0x5a5049, brass: 0xc9952f, brassDark: 0x8a6420,
  stone: 0xa39e95, eye: 0xff3b2f, sun: 0xffd36b, cloak: 0x2f6f8f, skin: 0xf0c9a0, portal: 0x6fe3ff,
};

function gearGeometry(r = 0.5, teeth = 12, depth = 0.08, hole = 0.15) {
  const s = new THREE.Shape();
  const ri = r * 0.82;
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2, a1 = ((i + 0.25) / teeth) * Math.PI * 2, a2 = ((i + 0.5) / teeth) * Math.PI * 2, a3 = ((i + 0.75) / teeth) * Math.PI * 2;
    const p = (rr, a) => [Math.cos(a) * rr, Math.sin(a) * rr];
    if (i === 0) s.moveTo(...p(ri, a0));
    s.lineTo(...p(r, a1)); s.lineTo(...p(r, a2)); s.lineTo(...p(ri, a3)); s.lineTo(...p(ri, ((i + 1) / teeth) * Math.PI * 2));
  }
  const h = new THREE.Path(); h.absarc(0, 0, hole, 0, Math.PI * 2, true); s.holes.push(h);
  for (let k = 0; k < 4; k++) { // 바퀴살 구멍
    const a = (k / 4) * Math.PI * 2 + 0.4, hh = new THREE.Path();
    hh.absarc(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, r * 0.15, 0, Math.PI * 2, true); s.holes.push(hh);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 6 });
  g.translate(0, 0, -depth / 2);
  return g;
}

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, flatShading: true, ...o });

export function createScene(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(C.bg);
  scene.fog = new THREE.Fog(C.bg, 30, 60);
  const camera = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 200);

  scene.add(new THREE.HemisphereLight(0xffe6c0, 0x2a1c12, 0.9));
  const key = new THREE.DirectionalLight(0xffd9a0, 2.2);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.02;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0x7fb7ff, 0.5); scene.add(rim);

  const M = {
    floorA: mat(C.floorA), floorB: mat(C.floorB), wall: mat(C.wall), wallTop: mat(C.wallTop),
    brass: mat(C.brass, { metalness: 0.85, roughness: 0.35 }), brassDark: mat(C.brassDark, { metalness: 0.8, roughness: 0.45 }),
    stone: mat(C.stone, { roughness: 0.95 }), eye: new THREE.MeshBasicMaterial({ color: C.eye }),
    mirror: new THREE.MeshStandardMaterial({ color: 0xb8d8f0, metalness: 0.25, roughness: 0.08, emissive: 0x5d93c4, emissiveIntensity: 0.75 }),
    mirrorLine: new THREE.MeshBasicMaterial({ color: 0x9fe0ff }),
    gearBg: mat(0x3a2916, { metalness: 0.6, roughness: 0.65 }),
    cloak: mat(C.cloak), skin: mat(C.skin), sun: new THREE.MeshBasicMaterial({ color: C.sun }),
    lantern: new THREE.MeshBasicMaterial({ color: 0xffe08a }),
    beamCore: new THREE.MeshBasicMaterial({ color: 0xfff6d0 }),
    beamGlow: new THREE.MeshBasicMaterial({ color: 0xffc64a, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }),
    lit: new THREE.MeshBasicMaterial({ color: 0xffb93a, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }),
    portal: new THREE.MeshBasicMaterial({ color: C.portal, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
    portalOff: new THREE.MeshStandardMaterial({ color: 0x241b15, roughness: 1 }),
    shard: mat(C.stone),
  };

  const level = new THREE.Group(); scene.add(level);
  const dyn = new THREE.Group(); scene.add(dyn);
  const beamGroup = new THREE.Group(); scene.add(beamGroup);
  const fx = new THREE.Group(); scene.add(fx);
  let L = null, player = null, gargs = [], mirrors = [], exitObj = null, spinners = [], shards = [], dust = null;
  const clock = new THREE.Clock();

  function disposeGroup(g) { g.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); g.clear(); }

  function makeWall(x, y) {
    const g = new THREE.Group();
    const h = 0.9 + ((x * 7 + y * 13) % 3) * 0.12;
    const b = new THREE.Mesh(new THREE.BoxGeometry(1, h, 1), M.wall); b.position.y = h / 2 - 0.25; b.castShadow = b.receiveShadow = true;
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.08, 1.02), M.wallTop); top.position.y = h - 0.25; top.castShadow = true;
    g.add(b, top); g.position.set(x, 0, y);
    if ((x * 31 + y * 17) % 5 === 0) {
      const gear = new THREE.Mesh(gearGeometry(0.34, 10, 0.07, 0.08), M.brass);
      gear.rotation.x = -Math.PI / 2; gear.position.y = h - 0.17; gear.castShadow = true;
      gear.userData.spin = ((x + y) % 2 ? 1 : -1) * 0.6; spinners.push(gear); g.add(gear);
    }
    return g;
  }

  function makeSun(s) {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1.3, 1), M.wall); b.position.y = 0.4; b.castShadow = true;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.06, 8, 24), M.brass);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.3, 24), M.sun);
    const face = new THREE.Group(); face.add(ring, disc);
    for (let i = 0; i < 8; i++) {
      const r = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 4), M.sun);
      const a = (i / 8) * Math.PI * 2; r.position.set(Math.cos(a) * 0.47, Math.sin(a) * 0.47, 0); r.rotation.z = a - Math.PI / 2; face.add(r);
    }
    const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][s.d];
    face.position.set(dx * 0.51, 0.6, dy * 0.51);
    face.lookAt(new THREE.Vector3(dx * 5, 0.6, dy * 5));
    face.userData.spin = 0.4; spinners.push(face.children[0]);
    const light = new THREE.PointLight(0xffc35a, 3, 4.5, 1.6); light.position.set(dx * 0.9, 0.7, dy * 0.9);
    g.add(b, face, light); g.position.set(s.x, 0, s.y);
    return g;
  }

  function makeMirror() {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.36, 0.16, 12), M.brassDark); base.position.y = 0.08; base.castShadow = true;
    const plate = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.8, 0.16), M.brass); frame.castShadow = true;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.68, 0.18), M.mirror);
    const line = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.03, 0.07), M.mirrorLine); line.position.y = -0.55;
    plate.add(frame, glass, line); plate.position.y = 0.58;
    const gear = new THREE.Mesh(gearGeometry(0.22, 9, 0.06, 0.05), M.brass); gear.rotation.x = -Math.PI / 2; gear.position.y = 0.19;
    g.add(base, plate, gear); g.userData.gear = gear;
    return g;
  }

  function makeGargoyle() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3, 0), M.stone); body.scale.set(1, 1.15, 0.9); body.position.y = 0.42; body.castShadow = true;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.3), M.stone); head.position.set(0, 0.82, 0.08); head.castShadow = true;
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.14), M.stone); snout.position.set(0, 0.77, 0.27);
    const hornG = new THREE.ConeGeometry(0.05, 0.22, 5);
    const h1 = new THREE.Mesh(hornG, M.stone); h1.position.set(-0.11, 1.0, 0.02); h1.rotation.z = 0.35;
    const h2 = h1.clone(); h2.position.x = 0.11; h2.rotation.z = -0.35;
    const eyeG = new THREE.SphereGeometry(0.035, 8, 6);
    const e1 = new THREE.Mesh(eyeG, M.eye); e1.position.set(-0.08, 0.86, 0.235); const e2 = e1.clone(); e2.position.x = 0.08;
    const wingG = new THREE.BufferGeometry();
    wingG.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0.55, 0.35, -0.1, 0.45, -0.05, -0.12, 0, 0, 0, 0.45, -0.05, -0.12, 0.25, -0.25, -0.05], 3));
    wingG.computeVertexNormals();
    const wm = new THREE.MeshStandardMaterial({ color: 0x77736c, roughness: 0.95, side: THREE.DoubleSide, flatShading: true });
    const w1 = new THREE.Mesh(wingG, wm); w1.position.set(0.15, 0.55, -0.12); w1.castShadow = true;
    const w2 = w1.clone(); w2.scale.x = -1; w2.position.x = -0.15;
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.33, 0.12, 8), M.stone); plinth.position.y = 0.06; plinth.castShadow = true;
    g.add(plinth, body, head, snout, h1, h2, e1, e2, w1, w2);
    g.userData.wings = [w1, w2];
    g.scale.setScalar(1.2);
    return g;
  }

  function makePlayer() {
    const g = new THREE.Group();
    const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.62, 10), M.cloak); cloak.position.y = 0.31; cloak.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), M.skin); head.position.y = 0.72; head.castShadow = true;
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.24, 10), M.cloak); hood.position.set(0, 0.86, -0.03);
    const goggles = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.018, 6, 12), M.brass); goggles.position.set(0.055, 0.74, 0.13);
    const g2 = goggles.clone(); g2.position.x = -0.055;
    const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.075), M.lantern); lantern.position.set(0.26, 0.38, 0.1);
    const ll = new THREE.PointLight(0xffd27a, 1.4, 2.6, 2); ll.position.copy(lantern.position);
    g.add(cloak, head, hood, goggles, g2, lantern, ll);
    return g;
  }

  function makeExit() {
    const g = new THREE.Group();
    const pL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.2, 0.3), M.brassDark); pL.position.set(-0.4, 0.6, 0); pL.castShadow = true;
    const pR = pL.clone(); pR.position.x = 0.4;
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.16, 0.32), M.brassDark); top.position.y = 1.2;
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 1.04), M.portalOff); door.position.y = 0.6;
    const gear = new THREE.Mesh(gearGeometry(0.3, 12, 0.06, 0.07), M.brass); gear.position.set(0, 0.62, 0.06);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 20), M.brass); pad.position.y = 0.02;
    g.add(pL, pR, top, door, gear, pad);
    g.userData = { door, gear };
    return g;
  }

  function fitCamera() {
    if (!L) return;
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h, false);
    const cx = (L.W - 1) / 2, cz = (L.H - 1) / 2;
    const dir = new THREE.Vector3(1, 1.3, 0.72).normalize();
    camera.position.set(cx + dir.x * 40, dir.y * 40, cz + dir.z * 40);
    camera.lookAt(cx, 0, cz);
    camera.updateMatrixWorld();
    const inv = camera.matrixWorldInverse;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const [x, y, z] of [[-0.5, -0.3, -0.5], [L.W - 0.5, -0.3, -0.5], [-0.5, -0.3, L.H - 0.5], [L.W - 0.5, -0.3, L.H - 0.5], [-0.5, 1.3, -0.5], [L.W - 0.5, 1.3, -0.5], [-0.5, 1.3, L.H - 0.5], [L.W - 0.5, 1.3, L.H - 0.5]]) {
      const v = new THREE.Vector3(x, y, z).applyMatrix4(inv);
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
    }
    const pad = 1.08, bw = (x1 - x0) * pad, bh = (y1 - y0) * pad, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    const aspect = w / h;
    let hw = bw / 2, hh = bh / 2;
    if (hw / hh > aspect) hh = hw / aspect; else hw = hh * aspect;
    Object.assign(camera, { left: mx - hw, right: mx + hw, top: my + hh, bottom: my - hh });
    camera.updateProjectionMatrix();
    key.position.set(cx - 6, 14, cz - 3); key.target.position.set(cx, 0, cz);
    const sc = key.shadow.camera, r = Math.max(L.W, L.H) * 0.9;
    Object.assign(sc, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 40 }); sc.updateProjectionMatrix();
    rim.position.set(cx + 8, 6, cz + 10);
  }

  function load(lv, state) {
    L = lv;
    disposeGroup(level); disposeGroup(dyn); disposeGroup(beamGroup); disposeGroup(fx);
    spinners = []; shards = []; gargs = []; mirrors = [];
    // 바닥 아래 받침
    const base = new THREE.Mesh(new THREE.BoxGeometry(L.W + 0.6, 0.5, L.H + 0.6), M.brassDark);
    base.position.set((L.W - 1) / 2, -0.52, (L.H - 1) / 2); base.receiveShadow = true; level.add(base);
    for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) {
      const t = L.tiles[y][x];
      if (t === "#") { level.add(makeWall(x, y)); continue; }
      if (t === "S") continue;
      const tile = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.3, 0.96), (x + y) % 2 ? M.floorA : M.floorB);
      tile.position.set(x, -0.15 - ((x * 13 + y * 7) % 4) * 0.008, y); tile.receiveShadow = true; level.add(tile);
      if ((x * 7 + y * 11) % 9 === 0) {
        const inlay = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.025, 4, 20), M.brassDark);
        inlay.rotation.x = -Math.PI / 2; inlay.position.set(x, 0.005, y); level.add(inlay);
      }
    }
    for (const s of L.suns) level.add(makeSun(s));
    // 배경의 거대한 톱니바퀴
    const big = [[-2.2, (L.H - 1) * 0.25, 2.6, 16], [L.W * 0.35, -2.4, 3.2, 20], [L.W + 0.8, -1.2, 1.7, 12]];
    for (const [x, z, r, n] of big) {
      const gm = new THREE.Mesh(gearGeometry(r, n, 0.25, r * 0.2), M.gearBg);
      gm.rotation.x = -Math.PI / 2; gm.position.set(x, -1.3, z); gm.userData.spin = (n % 3 ? 0.08 : -0.1); spinners.push(gm); level.add(gm);
    }
    L.mirrors.forEach((m, i) => { const o = makeMirror(); o.position.set(m.x, 0, m.y); mirrors.push(o); dyn.add(o); });
    if (L.exit) { exitObj = makeExit(); exitObj.position.set(L.exit[0], 0, L.exit[1]); exitObj.rotation.y = Math.PI / 4; dyn.add(exitObj); spinners.push(exitObj.userData.gear); }
    player = makePlayer(); dyn.add(player);
    // 먼지 입자
    const N = 260, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { pos[i * 3] = Math.random() * L.W - 0.5; pos[i * 3 + 1] = Math.random() * 2.2; pos[i * 3 + 2] = Math.random() * L.H - 0.5; }
    const dg = new THREE.BufferGeometry(); dg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xffe0a0, size: 0.04, transparent: true, opacity: 0.7, depthWrite: false }));
    fx.add(dust);
    fitCamera();
    sync(state, [], true);
  }

  const place = (o, x, y, snap) => { o.userData.to = new THREE.Vector3(x, 0, y); if (snap || !o.userData.from) { o.position.copy(o.userData.to); } o.userData.from = o.position.clone(); o.userData.t0 = clock.elapsedTime; };
  const face = (o, d) => { o.userData.yaw = [Math.PI, Math.PI / 2, 0, -Math.PI / 2][d]; };

  function shatterAt(x, y) {
    for (let i = 0; i < 26; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.08 + Math.random() * 0.1, 0.08 + Math.random() * 0.1, 0.08 + Math.random() * 0.1), M.shard);
      s.position.set(x + (Math.random() - 0.5) * 0.4, 0.3 + Math.random() * 0.7, y + (Math.random() - 0.5) * 0.4);
      s.userData.v = new THREE.Vector3((Math.random() - 0.5) * 3, 2 + Math.random() * 3, (Math.random() - 0.5) * 3);
      s.userData.w = new THREE.Vector3(Math.random() * 8, Math.random() * 8, 0);
      s.userData.life = 1.6 + Math.random() * 0.6; s.castShadow = true;
      fx.add(s); shards.push(s);
    }
    const flash = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    flash.position.set(x, 0.55, y); flash.userData.flash = 0.45; fx.add(flash); shards.push(flash);
  }

  function setBeam(b) {
    disposeGroup(beamGroup);
    const up = new THREE.Vector3(0, 1, 0);
    for (const [x1, y1, x2, y2] of b.segs) {
      const a = new THREE.Vector3(x1, 0.58, y1), c = new THREE.Vector3(x2, 0.58, y2);
      const len = a.distanceTo(c); if (len < 0.01) continue;
      const mid = a.clone().add(c).multiplyScalar(0.5), q = new THREE.Quaternion().setFromUnitVectors(up, c.clone().sub(a).normalize());
      for (const [r, m] of [[0.045, M.beamCore], [0.13, M.beamGlow], [0.24, M.beamGlow]]) {
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10, 1, true), m);
        cyl.position.copy(mid); cyl.quaternion.copy(q); beamGroup.add(cyl);
      }
    }
    for (const c of b.cells) {
      const x = c % L.W, y = (c / L.W) | 0;
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), M.lit); p.rotation.x = -Math.PI / 2; p.position.set(x, 0.012, y); beamGroup.add(p);
    }
  }

  let alertOn = false;
  function sync(state, events = [], snap = false) {
    if (snap) { while (gargs.length) dyn.remove(gargs.pop()); }
    for (const e of events) {
      if (e.type === "shatter") { shatterAt(e.at[0], e.at[1]); const [g] = gargs.splice(e.i, 1); if (g) dyn.remove(g); }
      if (e.type === "gmove" && gargs[e.i]) { place(gargs[e.i], e.to[0], e.to[1]); gargs[e.i].userData.yaw = Math.atan2(e.to[0] - e.from[0], e.to[1] - e.from[1]); }
    }
    while (gargs.length < state.g.length) { const g = makeGargoyle(); gargs.push(g); dyn.add(g); }
    while (gargs.length > state.g.length) dyn.remove(gargs.pop());
    state.g.forEach((q, i) => { const g = gargs[i], to = g.userData.to; if (snap || !to || to.x !== q[0] || to.z !== q[1]) { place(g, q[0], q[1], true); g.userData.yaw = Math.atan2(state.p[0] - q[0], state.p[1] - q[1]); } });
    const mv = events.find((e) => e.type === "move");
    if (mv) face(player, mv.dir);
    place(player, state.p[0], state.p[1], snap);
    if (snap) player.userData.yaw = Math.PI / 4;
    state.m.forEach((o, i) => { mirrors[i].userData.yaw = o === 0 ? Math.PI / 4 : -Math.PI / 4; if (snap) mirrors[i].children[1].rotation.y = mirrors[i].userData.yaw; });
    if (exitObj) exitObj.userData.door.material = state.g.length ? M.portalOff : M.portal;
    setBeam(beamCalc(state));
  }

  let beamCalc = () => ({ segs: [], cells: new Set() });
  const setBeamCalc = (f) => { beamCalc = f; };
  const setAlert = (on) => { alertOn = on; };

  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  function pick(clientX, clientY) {
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera);
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    const x = Math.round(hit.x), y = Math.round(hit.z);
    return L && x >= 0 && y >= 0 && x < L.W && y < L.H ? [x, y] : null;
  }

  const ease = (t) => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));
  function frame() {
    const dt = Math.min(clock.getDelta(), 0.05), T = clock.elapsedTime;
    for (const s of spinners) s.rotation.z += (s.userData.spin || 0.5) * dt;
    const animate = (o, hop) => {
      if (!o?.userData.to) return;
      const k = ease((T - o.userData.t0) / 0.22);
      o.position.lerpVectors(o.userData.from, o.userData.to, k);
      if (hop) o.position.y = Math.sin(k * Math.PI) * hop;
      if (o.userData.yaw !== undefined) { let d = o.userData.yaw - o.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); o.rotation.y += d * Math.min(1, dt * 14); }
    };
    animate(player, 0.22);
    if (player) player.children[0].scale.y = 1 + Math.sin(T * 3) * 0.02;
    for (const g of gargs) {
      animate(g, 0.12);
      g.userData.wings.forEach((w, i) => { w.rotation.y = (i ? -1 : 1) * (alertOn ? 0.25 + Math.sin(T * 14) * 0.35 : 0.1); });
    }
    M.eye.color.setHex(alertOn ? (Math.sin(T * 10) > 0 ? 0xff2a1a : 0xff9a3a) : 0xb8321f);
    for (const m of mirrors) { const p = m.children[1]; let d = m.userData.yaw - p.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); p.rotation.y += d * Math.min(1, dt * 10); m.userData.gear.rotation.z = p.rotation.y * 3; }
    M.beamGlow.opacity = 0.26 + Math.sin(T * 6) * 0.06;
    M.portal.opacity = 0.65 + Math.sin(T * 3) * 0.2;
    for (let i = shards.length - 1; i >= 0; i--) {
      const s = shards[i];
      if (s.userData.flash !== undefined) { s.userData.flash -= dt; s.scale.setScalar(1 + (0.45 - s.userData.flash) * 4); s.material.opacity = Math.max(0, s.userData.flash * 2); if (s.userData.flash <= 0) { fx.remove(s); s.geometry.dispose(); shards.splice(i, 1); } continue; }
      s.userData.v.y -= 9.8 * dt; s.position.addScaledVector(s.userData.v, dt);
      if (s.position.y < 0.05) { s.position.y = 0.05; s.userData.v.multiplyScalar(0.5); s.userData.v.y *= -0.4; }
      s.rotation.x += s.userData.w.x * dt; s.rotation.y += s.userData.w.y * dt;
      s.userData.life -= dt; if (s.userData.life < 0.4) s.scale.setScalar(Math.max(0.01, s.userData.life / 0.4));
      if (s.userData.life <= 0) { fx.remove(s); s.geometry.dispose(); shards.splice(i, 1); }
    }
    if (dust) { const p = dust.geometry.attributes.position; for (let i = 0; i < p.count; i++) { let y = p.getY(i) + dt * 0.08; if (y > 2.2) y = 0; p.setY(i, y); } p.needsUpdate = true; }
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  new ResizeObserver(fitCamera).observe(container);

  return { load, sync, pick, setBeamCalc, setAlert, renderer };
}
