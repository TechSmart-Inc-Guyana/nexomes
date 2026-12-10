import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

// The model is a separate, compressed file next to this script (or window.NEXIE.model)
const MODEL_URL = (window.NEXIE && window.NEXIE.model) || new URL('nexie-rig.glb', (document.currentScript && document.currentScript.src) || location.href).href;

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const c01 = (v) => clamp(v, 0, 1);
const lerp = (a, b, t) => a + (b - a) * t;
const sm = (t) => { t = c01(t); return t * t * (3 - 2 * t); };
const seg = (t, a, b) => c01((t - a) / (b - a));
const key = (n) => n.replace(/[^a-z0-9]/gi, '').toLowerCase();
const UPP = 0.01; // world units per screen pixel at the character plane

class Nexie {
  constructor(el) {
    this.el = el; this.phase = 'boot'; this.t = 0; this.clock = 0; this.cur = null;
    this.mouse = { x: 0, y: 0, on: false }; this.travel = 1; this.perch = null;
    this.reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.initGL(); this.measure();
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(MODEL_URL, (g) => { this.build(g.scene); this.start(); }, undefined, (e) => console.error('[Nexie] model failed', e));
  }

  initGL() {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.el.gl, alpha: true, antialias: true });
    const small = Math.min(window.innerWidth, window.innerHeight) < 600;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.75 : 2));
    this.el.gl.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(this.raf); this.dead = true; document.body.removeAttribute('data-live'); });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NeutralToneMapping || THREE.NoToneMapping; r.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    this.scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.85;
    const keyL = new THREE.DirectionalLight(0xfff4e2, 1.9); keyL.position.set(-4, 7, 8); this.scene.add(keyL);
    const rim = new THREE.DirectionalLight(0xdfe6ff, 0.7); rim.position.set(5, 4, -6); this.scene.add(rim);
    this.camera = new THREE.PerspectiveCamera(20, 1, 0.5, 600);
    this.rig = new THREE.Group(); this.scene.add(this.rig);
  }

  measure() {
    this.w = Math.max(1, window.innerWidth); this.h = Math.max(1, window.innerHeight);
    this.renderer.setSize(this.w, this.h, false);
    const cam = this.camera, tilt = 0.14, fov = cam.fov * Math.PI / 180, D = (this.h * UPP / 2) / Math.tan(fov / 2);
    cam.aspect = this.w / this.h; cam.position.set(0, D * Math.sin(tilt), D * Math.cos(tilt)); cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  }
  toWorld(px, py, z) {
    const p = V(px / this.w * 2 - 1, -(py / this.h * 2 - 1), 0.5).unproject(this.camera), o = this.camera.position, d = p.sub(o).normalize(), k = (z - o.z) / d.z;
    return V(o.x + d.x * k, o.y + d.y * k, z);
  }
  toPx(v) { const p = v.clone().project(this.camera); return { x: (p.x + 1) / 2 * this.w, y: (1 - p.y) / 2 * this.h }; }
  toLocal(px, py, zl) { return this.rig.worldToLocal(this.toWorld(px, py, zl * this.rig.scale.x)); }
  localPx(v) { return this.toPx(this.rig.localToWorld(v.clone())); }

  anchor(el) { // where she stands on a perch, in screen px, plus her height there
    const r = el.getBoundingClientRect();
    const H = clamp(Math.min(r.height * 0.9, r.width * 0.7), 96, 600);
    return { x: r.left + r.width / 2, y: r.bottom - r.height * 0.06, H, vis: r.bottom > 0 && r.top < this.h && r.width > 0, cy: r.top + r.height / 2 };
  }

  build(model) {
    this.model = model; this.rig.add(model); document.body.setAttribute('data-live', '1');
    const N = {}; model.traverse((o) => { N[key(o.name)] = o; if (o.isSkinnedMesh) o.frustumCulled = false; });
    model.updateMatrixWorld(true);
    const mq = (o) => { const q = new THREE.Quaternion(); o.getWorldQuaternion(q); return q; };
    const ctl = (name) => { const b = N[key(name)]; return { b, pos: b.position.clone(), quat: b.quaternion.clone(), scl: b.scale.clone(), pInv: mq(b.parent).invert(), wq: mq(b), wInv: mq(b).invert() }; };
    this.C = { body: ctl('CTRL-Body'), roof: ctl('CTRL-Roof'), face: ctl('CTRL-Face'), footL: ctl('CTRL-Foot.L'), footR: ctl('CTRL-Foot.R') };
    const body = this.C.body.b; this.arms = {};
    for (const side of ['L', 'R']) {
      const up = N[key('DEF-UpperArm.' + side)], fo = N[key('DEF-Forearm.' + side)], hand = N[key('CTRL-Hand.' + side)];
      body.attach(fo); body.updateMatrixWorld(true);
      const S = up.position.clone(), E = fo.position.clone(), H = hand.position.clone();
      this.arms[side] = { up, fo, hand, S, H0: H, qU: up.quaternion.clone(), qF: fo.quaternion.clone(), dU: E.clone().sub(S).normalize(), dF: H.clone().sub(E).normalize(), lU: E.distanceTo(S), lF: H.distanceTo(E) };
    }
    this.face = []; model.traverse((o) => { if (o.isMesh && o.morphTargetDictionary) this.face.push(o); });
    const sq = this.sq = new THREE.Group(), mat = (c, r) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
    const add = (geo, m, y) => { const me = new THREE.Mesh(geo, m); me.position.y = y; sq.add(me); };
    add(new THREE.CylinderGeometry(0.075, 0.075, 1.15, 20), mat(0xf3efe6, 0.5), 0.6);
    add(new THREE.CylinderGeometry(0.11, 0.11, 0.42, 20), mat(0x8b7355, 0.7), 0.12);
    add(new THREE.CylinderGeometry(0.13, 0.09, 0.16, 20), mat(0x8b7355, 0.7), 1.2);
    add(new THREE.BoxGeometry(1.7, 0.2, 0.22), mat(0xa8956e, 0.55), 1.36);
    add(new THREE.BoxGeometry(1.78, 0.12, 0.1), mat(0x1a1a2e, 0.6), 1.5);
    this.rig.add(sq); this.SQL = 1.5; this.SQW = 1.78;
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
    const g = x.createRadialGradient(64, 64, 4, 64, 64, 62); g.addColorStop(0, 'rgba(26,26,46,0.42)'); g.addColorStop(1, 'rgba(26,26,46,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3.2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2; this.rig.add(this.shadow);
  }

  rot(c, ex, ey, ez) { c.b.quaternion.copy(c.pInv).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(ex, ey, ez, 'YXZ'))).multiply(c.wq); }
  off(c, v) { c.b.position.copy(c.pos).add(v.clone().applyQuaternion(c.pInv)); }

  drawFog() {
    const g = this.el.glass; if (!g || !this.el.stage) return;
    const s = this.el.stage.getBoundingClientRect(), cr = this.el.card.getBoundingClientRect(), w = s.width, h = s.height, ratio = Math.min(window.devicePixelRatio || 1, 2);
    g.width = Math.round(w * ratio); g.height = Math.round(h * ratio);
    const c = this.fog = g.getContext('2d'); c.setTransform(ratio, 0, 0, ratio, 0, 0); c.clearRect(0, 0, w, h);
    c.fillStyle = 'rgba(205,198,185,0.96)'; c.fillRect(0, 0, w, h);
    const rnd = (n) => { const v = Math.sin(n * 79.113) * 64341.849; return v - Math.floor(v); };
    for (let i = 1; i <= 7; i++) {
      const x = rnd(i) * w, y = rnd(i + 20) * h, rad = (0.14 + rnd(i + 40) * 0.2) * w, gr = c.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, i % 2 ? 'rgba(236,231,221,0.75)' : 'rgba(176,167,150,0.5)'); gr.addColorStop(1, 'rgba(205,198,185,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h);
    }
    c.lineCap = 'round';
    for (let i = 1; i <= 14; i++) {
      const x = rnd(i + 60) * w * 0.85, y = rnd(i + 80) * h;
      c.strokeStyle = i % 3 ? 'rgba(248,247,244,0.4)' : 'rgba(125,102,74,0.2)'; c.lineWidth = 4 + (i % 3) * 5;
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + w * 0.06, y + 12, x + w * 0.15, y + 4); c.stroke();
    }
    for (let i = 1; i <= 90; i++) { c.fillStyle = i % 3 ? 'rgba(248,247,244,0.55)' : 'rgba(125,102,74,0.25)'; c.beginPath(); c.arc(rnd(i + 100) * w, rnd(i + 200) * h, 1 + rnd(i + 300) * 4.5, 0, 6.2832); c.fill(); }
    c.fillStyle = '#5E4C37'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = 'italic 500 ' + clamp(w * 0.032, 20, 40) + 'px "Cormorant Garamond", Georgia, serif';
    c.fillText('A little dusty in here…', cr.left - s.left + cr.width / 2, cr.top - s.top + cr.height / 2);
    this.lastBlade = null;
  }
  erase(a, b, width) {
    const c = this.fog; if (!c) return;
    c.save(); c.globalCompositeOperation = 'destination-out'; c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = 'rgba(0,0,0,0.95)'; c.lineWidth = width;
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x + 0.01, b.y + 0.01); c.stroke(); c.restore();
  }
  setPhase(p, label) { if (this.el.stage) this.el.stage.setAttribute('data-phase', p); if (this.el.status && label) this.el.status.textContent = label; }

  perches() { return Array.prototype.slice.call(document.querySelectorAll('[data-nx-perch]')); }
  pickPerch() {
    let best = null, bd = 1e9; const target = this.h * 0.55;
    for (const el of this.perches()) { const a = this.anchor(el); if (!a.vis) continue; const d = Math.abs(a.cy - target); if (d < bd) { bd = d; best = el; } }
    if (!best || best === this.perch) return;
    if (this.perch && this.perch.isConnected) { const a = this.anchor(this.perch); if (a.vis && Math.abs(a.cy - target) < bd + 90) return; }
    this.goTo(best);
  }
  goTo(el) {
    if (this.perch && this.model && !this.reduced) {
      const a = this.anchor(el), nw = this.toWorld(a.x, a.y, 0);
      this.fromOff = this.rig.position.clone().sub(nw); this.fromS = this.rig.scale.x; this.travel = 0;
      this.travelDur = clamp(this.fromOff.length() * 0.09 + 0.45, 0.5, 0.95);
    } else { this.travel = 1; }
    this.perch = el;
  }

  start() {
    window.addEventListener('pointermove', (e) => { this.mouse = { x: e.clientX, y: e.clientY, on: true }; });
    window.addEventListener('pointerdown', (e) => {
      if (this.phase !== 'idle' || !this.cur) return;
      const c = this.localPx(V(this.cur.x, this.cur.y + 1.9, 0));
      if (Math.hypot(e.clientX - c.x, e.clientY - c.y) < 2.2 * this.rig.scale.x / UPP) this.boing = this.clock;
    });
    window.addEventListener('nexie-cheer', () => { if (this.phase === 'idle') this.boing = this.clock; });
    window.addEventListener('resize', () => this.measure());
    if (this.el.play) this.el.play.addEventListener('click', () => { if (this.el.stage) this.el.stage.scrollIntoView({ block: 'center', behavior: this.reduced ? 'auto' : 'smooth' }); this.play(); });
    this.prev = performance.now();
    const loop = (now) => { this.raf = requestAnimationFrame(loop); const dt = Math.min(0.05, (now - this.prev) / 1000); this.prev = now; this.tick(dt); };
    this.raf = requestAnimationFrame(loop);
    const hero = this.el.home;
    if (this.reduced || !hero || !this.el.stage) { this.phase = 'idle'; this.setPhase('clean', 'Glass cleared.'); this.pickPerch(); }
    else { this.perch = hero; this.drawFog(); this.phase = 'wait'; this.setPhase('wiping', 'Scroll down to watch Nexie clean'); }
  }
  play() {
    if (!this.model || !this.el.stage || !this.el.home) return;
    this.perch = this.el.home; this.travel = 1; this.drawFog();
    this.phase = 'show'; this.t = 0; this.cur = null; this.cleanSent = false;
    this.setPhase('wiping', 'Nexie is on her way…');
  }

  pose(t, A0) {
    const P = { x: 0, y: 0, yaw: 0, pitch: 0.1, lean: 0, bob: 0, squash: 1, fL: 0, fR: 0, happy: 0.25, sad: 0, sur: 0, bl: 0, br: 0, blade: null, hL: V(0.1, 1.15, 0.1), hR: V(0, 0, 0), sqA: -0.12, fast: 10 };
    const idle = (tt) => {
      const kind = (this.perch && this.perch.getAttribute('data-nx-perch')) || 'hero', side = this.perch && this.perch.getAttribute('data-nx-side') === 'left' ? -1 : 1;
      if (this.reduced) { P.hL = V(0.35, 0.5, 0.15); P.sqA = 0.02; P.happy = 0.4; return; }
      P.bob = Math.sin(tt * 2.1) * 0.035; P.squash = 1 + Math.sin(tt * 2.1 + 1) * 0.012; P.lean = Math.sin(tt * 0.9) * 0.025;
      P.hR = V(-0.05, Math.sin(tt * 2.1 + 0.6) * 0.06, 0); P.hL = V(0.35, 0.5 + Math.sin(tt * 2.1) * 0.05, 0.15); P.sqA = 0.02 + Math.sin(tt * 0.9) * 0.04;
      if (tt % 3.4 < 0.14) P.bl = P.br = 1;
      P.happy = 0.35;
      let baseYaw = 0;
      const wave = (period, at) => { const wv = tt % period; if (wv > at && wv < at + 1.7) { const u = (wv - at) / 1.7, e = Math.sin(u * Math.PI); P.hR = V(-0.35 * e + Math.sin(u * 22) * 0.22 * e, 2.0 * e, 0.2 * e); P.happy = 0.35 + 0.65 * e; P.lean += 0.05 * e; } };
      if (kind === 'wave') wave(4.2, 0.8);
      else if (kind === 'point') {
        baseYaw = 0.3 * side; P.lean += 0.05 * side; P.happy = 0.7; const nod = Math.sin(tt * 3.2) * 0.08;
        if (side > 0) { P.hL = V(0.55 + nod, 0.9, 0.25); P.sqA = -0.38 + nod; } else { P.hR = V(-1.0 - nod, 1.15, 0.25); }
      } else if (kind === 'present') {
        const e = 0.5 + 0.5 * Math.sin(tt * 1.6); P.hR = V(-0.55, 0.9 + e * 0.25, 0.2); P.hL = V(0.6, 0.95 + e * 0.25, 0.2); P.sqA = -0.3; P.happy = 0.8; P.lean = Math.sin(tt * 1.6) * 0.05;
      } else if (kind === 'cheer') {
        const j = Math.max(0, Math.sin(tt * 3.0)); P.y = j * 0.35; P.squash = 1 + (j - 0.4) * 0.08; P.hR = V(-0.35, 2.0 + j * 0.2, 0.15); P.hL = V(0.3, 1.6 + j * 0.2, 0.15); P.sqA = -0.3; P.happy = 1; P.fL = P.fR = j * 0.15; P.br = (tt % 4.4) > 3.6 ? 1 : P.br;
      } else if (kind === 'think') {
        const e = 0.5 + 0.5 * Math.sin(tt * 1.1); baseYaw = 0.12 * side; P.lean = 0.09 * side + Math.sin(tt * 0.8) * 0.025; P.pitch = 0.04; P.hR = V(-0.25, 0.35 + e * 0.12, 0.2); P.hL = V(0.3, 0.75 + e * 0.1, 0.15); P.sqA = -0.1 + 0.06 * Math.sin(tt * 1.1); P.happy = 0.45; P.sur = (tt % 5.2) > 4.5 ? 0.6 : 0;
      } else wave(7.5, 5.2);
      P.yaw = baseYaw;
      if (this.mouse.on) { const c = this.localPx(V(0, 2, 0)); P.yaw = clamp(baseYaw * 0.5 + (this.mouse.x - c.x) / this.w * 0.9, -0.36, 0.36); P.pitch += clamp((this.mouse.y - c.y) / this.h * 0.5, -0.16, 0.22); }
    };
    if (this.phase === 'idle') {
      idle(this.clock);
      if (this.travel < 1) { const e = Math.sin(this.travel * Math.PI), dir = this.fromOff && this.fromOff.x > 0 ? -1 : 1; P.fL = P.fR = e * 0.3; P.squash = 1 + e * 0.1; P.yaw = dir * 0.55 * e; P.happy = 0.9; P.hR = V(-0.3, 1.3 * e, 0.1); P.hL = V(0.3, 0.6 + 0.8 * e, 0.1); P.lean = -dir * 0.12 * e; P.fast = 24; }
      if (this.boing != null) {
        const u = (this.clock - this.boing) / 0.9;
        if (u >= 1) this.boing = null; else { const e = Math.sin(u * Math.PI); P.y += e * 0.9; P.squash = 1 + Math.sin(u * Math.PI * 2) * 0.12; P.happy = 1; P.br = u > 0.25 && u < 0.8 ? 1 : 0; P.hR = V(-0.3, 1.9 * e, 0.1); P.hL = V(0.2, 1.3, 0.1); P.fL = P.fR = e * 0.25; P.fast = 22; }
      }
      return P;
    }
    const cr = this.el.card.getBoundingClientRect(), cp = { x: cr.left, y: cr.top, w: cr.width, h: cr.height }, sc = this.rig.scale.x;
    const T1 = 1.5, T2 = 2.4, T3 = 6.0, T4 = 6.9, T5 = 8.6;
    if (t < T1) {
      const u = t / T1, startX = this.toLocal(Math.min(-A0.H * 0.6, A0.x - A0.H * 1.6), A0.y, 0).x, hop = Math.abs(Math.sin(u * Math.PI * 3));
      P.x = lerp(startX, 0, sm(u)); P.y = hop * 0.6; P.squash = 1 + (hop - 0.5) * 0.14; P.yaw = 0.55 * (1 - sm(seg(u, 0.8, 1))); P.lean = -0.1 * Math.cos(u * Math.PI * 3);
      P.fL = Math.max(0, Math.sin(u * Math.PI * 6)) * 0.3; P.fR = Math.max(0, -Math.sin(u * Math.PI * 6)) * 0.3;
      P.hR = V(0.1, 0.5 * hop, 0); P.hL = V(-0.1, 1.0 + 0.3 * hop, 0.1); P.happy = 0.7; P.fast = 30;
    } else if (t < T2) {
      const u = (t - T1) / (T2 - T1), jolt = Math.sin(seg(u, 0, 0.35) * Math.PI);
      P.yaw = 0.5 * sm(seg(u, 0, 0.25)); P.y = jolt * 0.35; P.lean = -0.09 * sm(seg(u, 0, 0.3)) + 0.16 * sm(seg(u, 0.6, 1));
      P.sur = 1 - sm(seg(u, 0.6, 0.9)); P.happy = sm(seg(u, 0.65, 1)) * 0.8;
      P.hR = V(-0.2, 0.9 * (1 - sm(seg(u, 0.6, 1))), 0.2); P.hL = V(0, 1.2 + 0.9 * sm(seg(u, 0.55, 1)), 0.1); P.sqA = -0.12 - 0.25 * sm(seg(u, 0.55, 1)); P.squash = 1 + jolt * 0.08; P.fast = 16;
    } else if (t < T3) {
      const u = (t - T2) / (T3 - T2), bw = this.SQW * sc / UPP, n = Math.max(3, Math.ceil(cp.w / (bw * 0.8)));
      const f = u * n, i = Math.min(n - 1, Math.floor(f)), v = f - i, colX = (k) => cp.x + cp.w * (k + 0.5) / n;
      let bx, by;
      if (v < 0.72) { bx = colX(i); by = cp.y - 14 + (cp.h + 34) * sm(v / 0.72); }
      else { const r = sm((v - 0.72) / 0.28); bx = lerp(colX(i), colX(Math.min(n - 1, i + 1)), r); by = i === n - 1 ? cp.y + cp.h + 20 : lerp(cp.y + cp.h + 20, cp.y - 14, r); }
      P.blade = { x: bx, y: by }; P.wiping = v < 0.72;
      P.yaw = 0.42; P.pitch = 0.06; P.happy = 0.75; P.bob = Math.sin(t * 9) * 0.05; P.squash = 1 + Math.sin(t * 9 + 1) * 0.03;
      P.hR = V(-0.15 + Math.sin(t * 9) * 0.1, 0.55 + Math.cos(t * 9) * 0.12, 0.1); P.fL = Math.max(0, Math.sin(t * 4.5)) * 0.12; P.fR = Math.max(0, -Math.sin(t * 4.5)) * 0.12;
      if (t % 1.9 < 0.12) P.bl = P.br = 1; P.fast = 9;
    } else if (t < T4) {
      const u = (t - T3) / (T4 - T3), e = Math.sin(u * Math.PI);
      P.y = e * 1.0; P.yaw = 0.42 * (1 - sm(u)); P.squash = 1 + e * 0.1; P.fL = P.fR = e * 0.3; P.happy = 0.9; P.hR = V(-0.2, 0.8 * e, 0); P.hL = V(-0.1, 1.2, 0.1); P.fast = 7;
    } else if (t < T5) {
      const u = (t - T4) / (T5 - T4), j = Math.abs(Math.sin(u * Math.PI * 2));
      P.y = j * 0.5; P.squash = 1 + (j - 0.45) * 0.16; P.happy = 1; P.fL = P.fR = j * 0.28; P.lean = Math.sin(u * Math.PI * 4) * 0.07;
      P.hR = V(-0.35, 2.15 + j * 0.2, 0.15); P.hL = V(0.3, 1.75 + j * 0.2, 0.15); P.sqA = -0.35; P.br = u > 0.62 && u < 0.9 ? 1 : 0; P.fast = 20;
    } else { this.phase = 'idle'; this.setPhase('clean', 'Glass cleared.'); idle(this.clock); }
    if (t >= T4 && !this.cleanSent) { this.cleanSent = true; this.setPhase('clean', 'Glass cleared.'); }
    else if (t >= T2 && t < T3 && !this.wipeSaid) { this.wipeSaid = true; this.setPhase('wiping', 'Nexie is wiping the glass…'); }
    if (t < T2) this.wipeSaid = false;
    return P;
  }

  tick(dt) {
    if (!this.model) return;
    this.clock += dt; if (this.phase === 'show') this.t += dt;
    if (this.phase === 'wait') { const r = this.el.home.getBoundingClientRect(); if (r.height > 0 && r.top > -r.height * 0.15 && r.bottom < this.h + r.height * 0.08) this.play(); else { this.renderer.clear(); return; } }
    if (this.phase === 'idle') this.pickPerch();
    if (!this.perch || !this.perch.isConnected) { this.perch = null; this.renderer.clear(); return; }
    // place the rig on its perch (it rides the page as you scroll)
    const A0 = this.anchor(this.perch), aw = this.toWorld(A0.x, A0.y, 0), sT = A0.H * UPP / 3.9, rig = this.rig;
    if (this.travel < 1) {
      this.travel = Math.min(1, this.travel + dt / this.travelDur); const u = sm(this.travel), s = lerp(this.fromS, sT, u);
      rig.position.copy(aw).addScaledVector(this.fromOff, 1 - u); rig.position.y += Math.sin(this.travel * Math.PI) * 1.3 * s; rig.scale.setScalar(s);
    } else { rig.position.copy(aw); rig.scale.setScalar(sT); }
    rig.updateMatrixWorld(true);
    const sc = rig.scale.x, P = this.pose(this.t, A0), A = this.arms, body = this.C.body.b;
    if (P.blade) {
      const bladeL = this.toLocal(P.blade.x, P.blade.y, 0.75);
      const handT = bladeL.clone().sub(V(Math.sin(-P.sqA), Math.cos(P.sqA), 0).multiplyScalar(this.SQL));
      let rx = (handT.x - 2.3) * 0.9, ry = Math.max(-0.35, (handT.y - 1.3) * 0.3);
      const dx = handT.x - (rx + 1.1), dy = handT.y - (ry + 1.15), d = Math.hypot(dx, dy), max = 2.5;
      if (d > max) { rx += dx * (1 - max / d); ry += dy * (1 - max / d); }
      P.x = rx; P.y = ry; P.handT = handT; P.lean = clamp((handT.x - (rx + 2.0)) * 0.1, -0.2, 0.2);
    }
    if (!this.cur) this.cur = Object.assign({}, P, { hL: P.hL.clone(), hR: P.hR.clone(), handT: null, roofLag: 0 });
    const c = this.cur, k = 1 - Math.exp(-dt * P.fast), kf = 1 - Math.exp(-dt * 22);
    for (const f of ['x', 'y', 'yaw', 'pitch', 'lean', 'bob', 'squash', 'fL', 'fR', 'sqA']) c[f] = lerp(c[f], P[f], k);
    for (const f of ['happy', 'sad', 'sur']) c[f] = lerp(c[f], P[f], kf);
    c.bl = lerp(c.bl, P.bl, 1 - Math.exp(-dt * 40)); c.br = lerp(c.br, P.br, 1 - Math.exp(-dt * 40));
    c.hL.lerp(P.hL, k); c.hR.lerp(P.hR, k); c.roofLag = lerp(c.roofLag, c.lean, 1 - Math.exp(-dt * 6));

    const m = this.model, C = this.C, sq = c.squash;
    m.position.set(c.x, c.y, 0); m.rotation.set(c.pitch, c.yaw, c.lean, 'YXZ');
    const upAxis = V(0, 1, 0).applyQuaternion(C.body.wInv), ax = ['x', 'y', 'z'].reduce((a, b) => Math.abs(upAxis[a]) > Math.abs(upAxis[b]) ? a : b);
    for (const a of ['x', 'y', 'z']) C.body.b.scale[a] = a === ax ? sq : 1 / Math.sqrt(sq);
    this.off(C.body, V(0, c.bob, 0));
    this.rot(C.roof, 0, 0, (c.roofLag - c.lean) * 1.6 + Math.sin(this.clock * 2.1) * 0.012);
    this.off(C.face, V(clamp(c.yaw * 0.1, -0.035, 0.035), 0, 0));
    this.off(C.footL, V(0, c.fL, c.fL * 0.3)); this.off(C.footR, V(0, c.fR, c.fR * 0.3));
    rig.updateMatrixWorld(true);
    const b2r = (v) => rig.worldToLocal(body.localToWorld(v.clone())), r2b = (v) => body.worldToLocal(rig.localToWorld(v.clone()));
    const tgt = {};
    for (const s of ['L', 'R']) tgt[s] = b2r(A[s].H0).add((s === 'L' ? c.hL : c.hR).clone().applyQuaternion(m.quaternion));
    if (P.handT) { c.handT = c.handT ? c.handT.lerp(P.handT, 1 - Math.exp(-dt * 26)) : P.handT.clone(); tgt.L = c.handT.clone(); c.grab = 1; }
    else if (c.handT) { c.grab = lerp(c.grab, 0, 1 - Math.exp(-dt * 8)); tgt.L.lerp(c.handT, c.grab); if (c.grab < 0.02) c.handT = null; }
    for (const s of ['L', 'R']) {
      const a = A[s], Sw = b2r(a.S), Hw = tgt[s], d = Hw.clone().sub(Sw), len = d.length(), L = (a.lU + a.lF) * 1.02;
      const dir = d.clone().normalize(), side = V(-dir.y, dir.x, 0); if (side.y > 0) side.multiplyScalar(-1);
      const bend = len < L ? Math.sqrt(L * L - len * len) * 0.5 : 0;
      const Ew = Sw.clone().add(d.multiplyScalar(0.5)).add(side.multiplyScalar(bend * 0.8 + 0.06)).add(V(0, 0, 0.12 * (bend + 0.1)));
      const Hl = r2b(Hw), El = r2b(Ew); a.hand.position.copy(Hl);
      const set = (bone, from, to, rq, rd, rl) => { const v = to.clone().sub(from), l = v.length(); bone.position.copy(from); bone.quaternion.setFromUnitVectors(rd, v.normalize()).multiply(rq); bone.scale.set(1, l / rl, 1); };
      set(a.up, a.S, El, a.qU, a.dU, a.lU); set(a.fo, El, Hl, a.qF, a.dF, a.lF);
    }
    rig.updateMatrixWorld(true);
    const hw = new THREE.Vector3(); A.L.hand.getWorldPosition(hw); rig.worldToLocal(hw);
    this.sq.position.copy(hw); this.sq.rotation.set(0.05, c.yaw * 0.5, c.sqA + c.lean); this.sq.updateMatrixWorld(true);
    if (P.blade && this.fog && this.el.stage) {
      const tp = this.toPx(V(0, this.SQL, 0).applyMatrix4(this.sq.matrixWorld)), s = this.el.stage.getBoundingClientRect(), tip = { x: tp.x - s.left, y: tp.y - s.top };
      if (P.wiping && this.lastBlade) this.erase(this.lastBlade, tip, this.SQW * sc / UPP * 0.92);
      this.lastBlade = tip;
    } else this.lastBlade = null;
    for (const f of this.face) {
      const d = f.morphTargetDictionary, inf = f.morphTargetInfluences, left = /left/i.test(f.name);
      if (d.Happy != null) inf[d.Happy] = c.happy * (1 - c.sur);
      if (d.Sad != null) inf[d.Sad] = c.sad;
      if (d.Surprised != null) inf[d.Surprised] = c.sur;
      if (d.Closed != null) inf[d.Closed] = left ? c.bl : c.br;
    }
    const air = (this.travel < 1 ? Math.sin(this.travel * Math.PI) * 1.3 : 0) + Math.abs(c.y);
    this.shadow.position.set(c.x, Math.min(c.y, 0) - 0.02 - (this.travel < 1 ? Math.sin(this.travel * Math.PI) * 1.3 : 0), 0.1);
    const ss = clamp(1 - air * 0.22, 0.4, 1); this.shadow.scale.set(ss, ss, 1); this.shadow.material.opacity = this.travel < 1 ? ss * 0.5 : ss;
    this.renderer.render(this.scene, this.camera);
  }
}

function boot() {
  const g = (id) => document.getElementById(id);
  let live = null;
  const scan = () => {
    if (live) return;
    const el = { gl: g('nx-gl'), stage: g('nx-stage'), glass: g('nx-glass'), home: g('nx-home'), card: g('nx-card'), status: g('nx-status'), play: g('nx-play') };
    if (!el.gl) return;
    try { live = new Nexie(el); window.__nexie = live; } catch (e) { console.error('[Nexie] could not start', e); live = {}; }
  };
  scan(); if (!live) { const iv = setInterval(() => { scan(); if (live) clearInterval(iv); }, 400); }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
