// Ember Canyon Rescue — a sunset rescue flight through a neon canyon.
// Chase view behind a gold-winged rescue plane: swoop low over glowing pads
// to pick up stranded survivors, thread teal rescue gates for time and
// score, and dodge the storm drones patrolling the gorge. Five rescues
// before the light fails wins the shift. Pure canvas, no libraries, every
// sound synthesized with WebAudio, nothing loaded over the network.
//
// Controls: WASD / arrow keys or mouse aim to steer, Shift or mouse-hold
// to boost, P pause, M mute, Enter start / restart.
// Screenshots stage scenes with ?shot=title|play|victory|defeat&seed=N.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

let W = 1280, H = 800, DPR = 1;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
}
window.addEventListener('resize', resize); resize();

// Seeded random so staged screenshots and runs are reproducible.
let seed = (parseInt(params.get('seed') || '7', 10) >>> 0) || 7;
function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function rr(a, b) { return a + rnd() * (b - a); }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- audio (all synthesized, starts on first input) ----------
let AC = null, muted = false, engineOsc = null, engineGain = null;
function audio() {
  if (AC || muted) return;
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = AC.createOscillator(); engineGain = AC.createGain();
    engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 62;
    const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 320;
    engineGain.gain.value = 0.0;
    engineOsc.connect(f).connect(engineGain).connect(AC.destination);
    engineOsc.start();
  } catch (e) { AC = null; }
}
function tone(freq, dur, type = 'sine', vol = 0.16, slide = 0) {
  if (!AC || muted) return;
  const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur + 0.02);
}
const sfx = {
  gate() { tone(880, 0.18, 'sine', 0.18); setTimeout(() => tone(1318, 0.24, 'sine', 0.16), 70); },
  rescue() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.26, 'triangle', 0.2), i * 85)); },
  hit() { tone(160, 0.35, 'square', 0.2, -110); },
  miss() { tone(330, 0.3, 'sine', 0.14, -140); },
  win() { [392, 523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.4, 'triangle', 0.2), i * 130)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.42, 'triangle', 0.18), i * 160)); },
};

// ---------- world ----------
const NEED = 5;               // survivors to rescue
const G = {
  screen: 'title',            // title | play | pause | victory | defeat
  t: 0, dist: 0, score: 0, rescued: 0, hull: 3, time: 75,
  px: 0, py: 0.45, vx: 0, vy: 0, bank: 0, boost: 0, shake: 0, flash: 0,
  objective: null, gates: [], drones: [], rocks: [], birds: [], popups: [],
  msg: '', msgT: 0, wind: 0, windT: 0, leg: 0,
};
function say(text) { G.msg = text; G.msgT = 2.6; if (statusEl) statusEl.textContent = text; }
function popup(text, color) { G.popups.push({ text, color, life: 1.4 }); }

function spawnObjective(first) {
  const kind = first ? 'pad' : (G.rescued >= NEED ? 'pad' : (rnd() < 0.55 ? 'pad' : 'gate'));
  G.objective = {
    kind,
    x: rr(-0.62, 0.62),
    y: kind === 'pad' ? 0.06 : rr(0.25, 0.75),
    z: rr(1500, 2100),
  };
}
function spawnDrone(z) {
  G.drones.push({ x: rr(-0.8, 0.8), y: rr(0.2, 0.85), z: z ?? rr(900, 2600),
    phase: rr(0, 6.28), amp: rr(0.15, 0.4), speed: rr(0.7, 1.3) });
}
function reset() {
  G.t = 0; G.dist = 0; G.score = 0; G.rescued = 0; G.hull = 3; G.time = 75;
  G.px = 0; G.py = 0.45; G.vx = 0; G.vy = 0; G.boost = 0; G.shake = 0; G.flash = 0;
  G.gates = []; G.drones = []; G.popups = []; G.leg = 0; G.wind = 0; G.windT = 6;
  G.rocks = Array.from({ length: 26 }, () => ({ side: rnd() < 0.5 ? -1 : 1, z: rr(0, 2800), s: rr(0.6, 1.6), hue: rnd() }));
  G.birds = Array.from({ length: 9 }, () => ({ x: rr(-1, 1), y: rr(0.65, 1), z: rr(300, 2600), f: rr(0, 6.28) }));
  for (let i = 0; i < 5; i++) spawnDrone(700 + i * 480);
  spawnObjective(true);
  say('RESCUE THE SURVIVOR — SWOOP LOW OVER THE GOLD PAD');
}
reset();

// ---------- input ----------
const keys = new Set(); let mouseX = null, mouseY = null, mouseDown = false;
window.addEventListener('keydown', (e) => {
  audio();
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  keys.add(k);
  if (k === 'enter' || k === ' ') {
    if (G.screen === 'title' || G.screen === 'victory' || G.screen === 'defeat') start();
  }
  if (k === 'p' && (G.screen === 'play' || G.screen === 'pause'))
    G.screen = G.screen === 'play' ? 'pause' : 'play';
  if (k === 'm') { muted = !muted; if (engineGain) engineGain.gain.value = 0; }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointermove', (e) => { mouseX = e.clientX / W; mouseY = e.clientY / H; });
canvas.addEventListener('pointerdown', (e) => {
  audio(); mouseDown = true; mouseX = e.clientX / W; mouseY = e.clientY / H;
  if (G.screen !== 'play' && G.screen !== 'pause') start();
});
window.addEventListener('pointerup', () => { mouseDown = false; });
function start() { reset(); G.screen = 'play'; }

// ---------- update ----------
function update(dt) {
  G.t += dt;
  if (G.msgT > 0) G.msgT -= dt;
  for (const p of G.popups) p.life -= dt;
  G.popups = G.popups.filter((p) => p.life > 0);
  if (G.screen !== 'play') return;

  const boostKey = keys.has('shift') || mouseDown;
  G.boost = clamp(G.boost + (boostKey ? dt * 2.2 : -dt * 2.6), 0, 1);
  const speed = 330 + G.boost * 260 + G.leg * 14;      // metres per second down the gorge
  G.dist += speed * dt;
  G.time -= dt;
  if (G.time <= 0) { G.time = 0; return end(false, 'THE LIGHT FAILED'); }

  // steering: keys push, mouse aim pulls toward the cursor
  let ax = 0, ay = 0;
  if (keys.has('a') || keys.has('arrowleft')) ax -= 1;
  if (keys.has('d') || keys.has('arrowright')) ax += 1;
  if (keys.has('w') || keys.has('arrowup')) ay += 1;
  if (keys.has('s') || keys.has('arrowdown')) ay -= 1;
  if (mouseX !== null && !ax && !ay) {
    ax = clamp((mouseX * 2 - 1 - G.px) * 2.4, -1, 1);
    ay = clamp(((1 - mouseY) * 1.15 - G.py) * 2.4, -1, 1);
  }
  // crosswind gusts from the second rescue on
  G.windT -= dt;
  if (G.windT <= 0) { G.wind = G.rescued >= 1 ? rr(-0.55, 0.55) : 0; G.windT = rr(4, 8);
    if (Math.abs(G.wind) > 0.3) say(G.wind > 0 ? 'CROSSWIND → PUSHING RIGHT' : '← CROSSWIND PUSHING LEFT'); }
  G.vx = lerp(G.vx, ax * 1.5 + G.wind * 0.35, dt * 4);
  G.vy = lerp(G.vy, ay * 1.15, dt * 4);
  G.px = clamp(G.px + G.vx * dt, -0.92, 0.92);
  G.py = clamp(G.py + G.vy * dt, 0.04, 0.96);
  G.bank = lerp(G.bank, clamp(-G.vx * 0.55, -0.8, 0.8), dt * 6);
  if (Math.abs(G.px) > 0.9 && G.shake <= 0) { G.shake = 0.25; }
  G.shake = Math.max(0, G.shake - dt); G.flash = Math.max(0, G.flash - dt * 2);

  const dz = speed * dt;
  for (const r of G.rocks) { r.z -= dz; if (r.z < -80) { r.z += 2800; r.side = rnd() < 0.5 ? -1 : 1; r.s = rr(0.6, 1.6); } }
  for (const b of G.birds) { b.z -= dz * 0.92; b.f += dt * 9; if (b.z < -60) { b.z += 2600; b.x = rr(-1, 1); } }

  // objective: pad pickup or rescue gate
  const o = G.objective;
  if (o) {
    o.z -= dz;
    if (o.z <= 0) {
      const dx = Math.abs(G.px - o.x), dy = Math.abs(G.py - o.y);
      if (o.kind === 'pad' && dx < 0.34 && G.py < 0.3) {
        G.rescued++; G.leg++; G.score += 500; G.time += 9; sfx.rescue();
        popup('SURVIVOR ABOARD  +500', '#ffd166');
        if (G.rescued >= NEED) return end(true);
        say(`RESCUED ${G.rescued} OF ${NEED} — NEXT MARKER AHEAD`);
        spawnObjective(false);
      } else if (o.kind === 'gate' && dx < 0.36 && dy < 0.34) {
        G.score += 300; G.time += 6; sfx.gate();
        popup('GATE THREADED  +300  ·  +6s', '#2ee6c8');
        spawnObjective(false);
      } else {
        G.time = Math.max(0, G.time - 5); sfx.miss();
        popup(o.kind === 'pad' ? 'MISSED THE PAD  −5s' : 'GATE MISSED  −5s', '#ff8fa3');
        say(o.kind === 'pad' ? 'TOO HIGH OR OFF LINE — MARKER RE-ROUTED AHEAD' : 'GATE MISSED — NEW MARKER AHEAD');
        spawnObjective(false);
      }
    }
  }

  // storm drones
  for (const d of G.drones) {
    d.z -= dz; d.phase += dt * d.speed * (1 + G.leg * 0.12);
    if (d.z < -60) { Object.assign(d, { x: rr(-0.8, 0.8), y: rr(0.2, 0.85), z: rr(2200, 3000) }); continue; }
    if (d.z < 26) {
      const dx = G.px - (d.x + Math.sin(d.phase) * d.amp), dy = G.py - d.y;
      if (dx * dx + dy * dy < 0.045) {
        G.hull--; G.shake = 0.6; G.flash = 1; sfx.hit();
        popup('DRONE STRIKE — HULL HIT', '#ff5d73');
        d.z = rr(2200, 3000);
        if (G.hull <= 0) return end(false, 'HULL BREACHED');
        say(`HULL ${G.hull} — KEEP HER FLYING`);
      }
    }
  }
  G.score += Math.round(dt * 12 * (1 + G.boost));
  if (engineGain && !muted) {
    engineGain.gain.value = 0.035 + G.boost * 0.03;
    engineOsc.frequency.value = 58 + G.boost * 34;
  }
}
function end(won, why) {
  if (won) { G.score += Math.round(G.time) * 20 + G.hull * 250; sfx.win(); }
  else sfx.lose();
  G.endWhy = why || '';
  G.screen = won ? 'victory' : 'defeat';
  if (engineGain) engineGain.gain.value = 0;
  say(won ? 'ALL SURVIVORS RESCUED' : 'RESCUE SHIFT OVER');
}

// ---------- render ----------
const NAVY = '#0b1026', TEAL = '#2ee6c8', GOLD = '#ffd166', EMBER = '#ff7a45';
function project(x, y, z) {
  const s = 620 / (620 + Math.max(0, z));
  const horizon = H * 0.52;
  return {
    x: W / 2 + (x - G.px * 0.55) * W * 0.62 * s,
    y: horizon + (0.52 - y - (G.py - 0.45) * 0.35) * H * 0.95 * s,
    s,
  };
}
function poly(pts, fill) {
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}
function text(str, x, y, size, color, align = 'center', weight = 800) {
  ctx.font = `${weight} ${size}px system-ui, 'Segoe UI', sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(5,8,24,0.55)'; ctx.fillText(str, x + 2, y + 2);
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}
function panel(x, y, w, h, r = 14) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = 'rgba(8,12,34,0.62)'; ctx.fill();
  ctx.strokeStyle = 'rgba(46,230,200,0.45)'; ctx.lineWidth = 1.5; ctx.stroke();
}

function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.62);
  g.addColorStop(0, '#131a4a'); g.addColorStop(0.45, '#4a2a6e');
  g.addColorStop(0.78, '#c94f4f'); g.addColorStop(1, '#ff9e57');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H * 0.62);
  // low sun with halo, slightly right of the gorge mouth
  const sx = W * 0.63, sy = H * 0.47;
  const halo = ctx.createRadialGradient(sx, sy, 10, sx, sy, H * 0.34);
  halo.addColorStop(0, 'rgba(255,209,102,0.85)'); halo.addColorStop(0.25, 'rgba(255,150,80,0.35)');
  halo.addColorStop(1, 'rgba(255,120,70,0)');
  ctx.fillStyle = halo; ctx.fillRect(0, 0, W, H * 0.66);
  ctx.beginPath(); ctx.arc(sx, sy, H * 0.055, 0, 6.29); ctx.fillStyle = '#ffe3a3'; ctx.fill();
  // stars up top
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  for (let i = 0; i < 70; i++) {
    const x = ((i * 173.3) % 1) * W, y = ((i * 97.7) % 1) * H * 0.3;
    ctx.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(G.t * 0.7 + i));
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.globalAlpha = 1;
}
function drawCanyon() {
  const horizon = H * 0.52;
  // distant mesa silhouettes
  ctx.fillStyle = '#3a2560';
  for (let i = 0; i < 6; i++) {
    const mx = W * (0.04 + i * 0.17) - (G.px * 30), mw = W * 0.15, mh = H * (0.1 + (i % 3) * 0.035);
    poly([[mx, horizon], [mx + mw * 0.18, horizon - mh], [mx + mw * 0.82, horizon - mh], [mx + mw, horizon]], '#3a2560');
  }
  // gorge floor + river ribbon
  const fg = ctx.createLinearGradient(0, horizon, 0, H);
  fg.addColorStop(0, '#7a3b4f'); fg.addColorStop(0.5, '#5c2a44'); fg.addColorStop(1, '#2c1836');
  ctx.fillStyle = fg; ctx.fillRect(0, horizon, W, H - horizon);
  ctx.beginPath();
  for (let i = 0; i <= 24; i++) {
    const z = i / 24 * 2800, p = project(Math.sin(z * 0.0016 + 2) * 0.16, 0, z);
    const wdt = W * 0.16 * p.s;
    if (i === 0) ctx.moveTo(p.x - wdt, p.y); else ctx.lineTo(p.x - wdt, p.y);
  }
  for (let i = 24; i >= 0; i--) {
    const z = i / 24 * 2800, p = project(Math.sin(z * 0.0016 + 2) * 0.16, 0, z);
    ctx.lineTo(p.x + W * 0.16 * p.s, p.y);
  }
  ctx.closePath();
  const rg = ctx.createLinearGradient(0, horizon, 0, H);
  rg.addColorStop(0, '#ffb37a'); rg.addColorStop(0.4, '#2a7f9e'); rg.addColorStop(1, '#123a5e');
  ctx.fillStyle = rg; ctx.fill();
  // canyon walls: layered strata slabs scrolling past
  const slabs = [...G.rocks].sort((a, b) => b.z - a.z);
  for (const r of slabs) {
    const base = project(r.side * 1.9, 0, r.z), top = project(r.side * 1.45, 0.8 * r.s, r.z);
    const inner = project(r.side * 1.02, 0, r.z);
    const shade = 0.35 + r.hue * 0.3;
    poly([[base.x, H], [top.x, top.y], [inner.x, inner.y + H * 0.1 * r.s], [inner.x, H]],
      `rgb(${Math.round(150 * shade + 55)},${Math.round(70 * shade + 26)},${Math.round(88 * shade + 34)})`);
    ctx.strokeStyle = 'rgba(255,170,110,0.35)'; ctx.lineWidth = Math.max(1, 3 * base.s);
    ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(inner.x, inner.y + H * 0.1 * r.s); ctx.stroke();
  }
  // speed streaks while boosting
  if (G.boost > 0.25 && G.screen === 'play') {
    ctx.strokeStyle = `rgba(255,255,255,${0.25 * G.boost})`; ctx.lineWidth = 2;
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * 6.28 + G.t * 0.4, r0 = H * (0.34 + ((i * 37) % 10) / 40);
      const cx = W / 2 + Math.cos(a) * r0 * 1.5, cy = H * 0.52 + Math.sin(a) * r0;
      ctx.beginPath(); ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * 46 * G.boost, cy + Math.sin(a) * 30 * G.boost); ctx.stroke();
    }
  }
}
function drawObjective() {
  const o = G.objective; if (!o) return;
  const p = project(o.x, o.y, o.z);
  const pulse = 1 + Math.sin(G.t * 5) * 0.08;
  if (o.kind === 'gate') {
    const r = Math.max(14, W * 0.16 * p.s) * pulse;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.29);
    ctx.strokeStyle = TEAL; ctx.lineWidth = Math.max(3, 13 * p.s);
    ctx.shadowColor = TEAL; ctx.shadowBlur = 26 * p.s; ctx.stroke(); ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.82, 0, 6.29);
    ctx.strokeStyle = 'rgba(255,209,102,0.9)'; ctx.lineWidth = Math.max(2, 5 * p.s); ctx.stroke();
    text('RESCUE GATE', p.x, p.y - r - 18 * p.s - 8, Math.max(13, 30 * p.s), TEAL);
  } else {
    // glowing landing pad on the gorge floor with a survivor beacon
    const gy = project(o.x, 0, o.z).y, wdt = Math.max(26, W * 0.3 * p.s) * pulse, hgt = wdt * 0.24;
    ctx.beginPath(); ctx.ellipse(p.x, gy, wdt, hgt, 0, 0, 6.29);
    ctx.fillStyle = 'rgba(255,209,102,0.28)'; ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = Math.max(3, 10 * p.s);
    ctx.shadowColor = GOLD; ctx.shadowBlur = 30 * p.s; ctx.stroke(); ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.ellipse(p.x, gy, wdt * 0.55, hgt * 0.55, 0, 0, 6.29);
    ctx.strokeStyle = TEAL; ctx.lineWidth = Math.max(2, 5 * p.s); ctx.stroke();
    // light pillar + survivor figure waving
    const beam = ctx.createLinearGradient(0, gy - H * 0.4 * p.s, 0, gy);
    beam.addColorStop(0, 'rgba(255,209,102,0)'); beam.addColorStop(1, 'rgba(255,209,102,0.4)');
    ctx.fillStyle = beam; ctx.fillRect(p.x - wdt * 0.1, gy - H * 0.4 * p.s, wdt * 0.2, H * 0.4 * p.s);
    const fs = Math.max(10, 54 * p.s);
    ctx.fillStyle = '#fff3d6';
    ctx.beginPath(); ctx.arc(p.x, gy - fs * 0.95, fs * 0.17, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#fff3d6'; ctx.lineWidth = Math.max(2, fs * 0.11); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(p.x, gy - fs * 0.78); ctx.lineTo(p.x, gy - fs * 0.3);
    ctx.moveTo(p.x, gy - fs * 0.68); ctx.lineTo(p.x + fs * 0.42, gy - fs * (1.05 + Math.sin(G.t * 7) * 0.12));
    ctx.moveTo(p.x, gy - fs * 0.68); ctx.lineTo(p.x - fs * 0.34, gy - fs * 0.42);
    ctx.moveTo(p.x, gy - fs * 0.3); ctx.lineTo(p.x - fs * 0.26, gy);
    ctx.moveTo(p.x, gy - fs * 0.3); ctx.lineTo(p.x + fs * 0.26, gy); ctx.stroke();
    text('SURVIVOR — SWOOP LOW', p.x, gy - H * 0.42 * p.s - 14, Math.max(13, 30 * p.s), GOLD);
  }
  // off-centre direction chevron
  const dx = o.x - G.px;
  if (Math.abs(dx) > 0.45 && o.z < 1600) {
    const cx = W / 2 + Math.sign(dx) * W * 0.3, cy = H * 0.4;
    text(dx > 0 ? '▶' : '◀', cx, cy, 44, GOLD);
  }
}
function drawDrones() {
  for (const d of [...G.drones].sort((a, b) => b.z - a.z)) {
    const x = d.x + Math.sin(d.phase) * d.amp, p = project(x, d.y, d.z);
    const s = Math.max(7, 120 * p.s);
    ctx.save(); ctx.translate(p.x, p.y);
    ctx.strokeStyle = 'rgba(255,93,115,0.75)'; ctx.lineWidth = Math.max(1.5, s * 0.05);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(sx * s * 0.62, sy * s * 0.34); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(sx * s * 0.66, sy * s * 0.36, s * 0.3, s * 0.07, G.t * 22 * sx, 0, 6.29);
      ctx.strokeStyle = 'rgba(220,230,255,0.8)'; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,93,115,0.75)';
    }
    ctx.beginPath(); ctx.arc(0, 0, s * 0.34, 0, 6.29);
    ctx.fillStyle = '#2a1430'; ctx.fill();
    ctx.strokeStyle = '#ff5d73'; ctx.lineWidth = Math.max(2, s * 0.07); ctx.stroke();
    const blink = Math.sin(G.t * 6 + d.phase) > 0;
    ctx.beginPath(); ctx.arc(0, 0, s * 0.14, 0, 6.29);
    ctx.fillStyle = blink ? '#ff2e4d' : '#7a1020';
    ctx.shadowColor = '#ff2e4d'; ctx.shadowBlur = blink ? 18 : 0; ctx.fill(); ctx.shadowBlur = 0;
    ctx.restore();
  }
}
function drawBirds() {
  ctx.strokeStyle = 'rgba(20,16,44,0.85)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  for (const b of G.birds) {
    const p = project(b.x, b.y, b.z), s = Math.max(4, 30 * p.s), flap = Math.sin(b.f) * s * 0.5;
    ctx.beginPath();
    ctx.moveTo(p.x - s, p.y - flap); ctx.quadraticCurveTo(p.x - s * 0.4, p.y + s * 0.2, p.x, p.y);
    ctx.quadraticCurveTo(p.x + s * 0.4, p.y + s * 0.2, p.x + s, p.y - flap); ctx.stroke();
  }
}
function drawPlane() {
  const bob = Math.sin(G.t * 2.2) * 5;
  const x = W / 2 + G.px * W * 0.3, y = H * 0.78 - G.py * H * 0.34 + bob;
  const s = Math.min(W, H) / 620;
  ctx.save(); ctx.translate(x, y); ctx.rotate(G.bank);
  // exhaust glow
  const eg = ctx.createRadialGradient(0, 66 * s, 2, 0, 66 * s, 90 * s * (1 + G.boost));
  eg.addColorStop(0, `rgba(255,170,80,${0.55 + G.boost * 0.4})`); eg.addColorStop(1, 'rgba(255,120,50,0)');
  ctx.fillStyle = eg; ctx.beginPath(); ctx.arc(0, 66 * s, 90 * s * (1 + G.boost), 0, 6.29); ctx.fill();
  // wings (gold, teal tips) — big and readable from behind
  poly([[-16 * s, 6 * s], [-196 * s, 52 * s], [-206 * s, 30 * s], [-150 * s, -2 * s], [-20 * s, -16 * s]], '#e8a33d');
  poly([[16 * s, 6 * s], [196 * s, 52 * s], [206 * s, 30 * s], [150 * s, -2 * s], [20 * s, -16 * s]], '#f4b84f');
  poly([[-196 * s, 52 * s], [-206 * s, 30 * s], [-168 * s, 12 * s], [-158 * s, 44 * s]], TEAL);
  poly([[196 * s, 52 * s], [206 * s, 30 * s], [168 * s, 12 * s], [158 * s, 44 * s]], TEAL);
  // tail fin with rescue cross
  poly([[-8 * s, 34 * s], [0, -64 * s], [10 * s, 34 * s]], '#c94f4f');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-3.4 * s, -46 * s, 6.8 * s, 24 * s); ctx.fillRect(-11 * s, -37.5 * s, 22 * s, 7 * s);
  poly([[-64 * s, 52 * s], [64 * s, 52 * s], [44 * s, 34 * s], [-44 * s, 34 * s]], '#b97a2e');
  // fuselage + lit canopy
  const fg = ctx.createLinearGradient(-30 * s, 0, 30 * s, 0);
  fg.addColorStop(0, '#8a5a24'); fg.addColorStop(0.5, '#ffd98a'); fg.addColorStop(1, '#8a5a24');
  ctx.beginPath(); ctx.ellipse(0, 8 * s, 30 * s, 62 * s, 0, 0, 6.29); ctx.fillStyle = fg; ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, -26 * s, 17 * s, 30 * s, 0, 0, 6.29);
  ctx.fillStyle = '#9ff5e4'; ctx.shadowColor = TEAL; ctx.shadowBlur = 16; ctx.fill(); ctx.shadowBlur = 0;
  ctx.beginPath(); ctx.ellipse(-5 * s, -38 * s, 6 * s, 13 * s, -0.4, 0, 6.29);
  ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill();
  // wingtip lights
  for (const [lx, c] of [[-202, '#ff5d73'], [202, '#3dff8e']]) {
    ctx.beginPath(); ctx.arc(lx * s, 38 * s, 6 * s, 0, 6.29);
    ctx.fillStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 16; ctx.fill(); ctx.shadowBlur = 0;
  }
  ctx.restore();
  if (G.flash > 0) { ctx.fillStyle = `rgba(255,60,80,${G.flash * 0.22})`; ctx.fillRect(0, 0, W, H); }
}

function drawHUD() {
  const u = Math.min(W, H) / 800;
  // top-left: score + rescued pips
  panel(18, 16, 300 * u + 60, 108 * u + 26);
  text('SCORE', 38, 44 * u + 14, 19 * u + 6, TEAL, 'left');
  text(String(G.score).padStart(6, '0'), 38, 84 * u + 16, 44 * u + 12, '#ffffff', 'left');
  text('RESCUED', 38, 122 * u + 18, 18 * u + 6, GOLD, 'left');
  for (let i = 0; i < NEED; i++) {
    const cx = 158 * u + 44 + i * (34 * u + 8), cy = 122 * u + 18;
    ctx.beginPath(); ctx.arc(cx, cy, 12 * u + 4, 0, 6.29);
    ctx.fillStyle = i < G.rescued ? GOLD : 'rgba(255,255,255,0.16)'; ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.stroke();
    if (i < G.rescued) text('✓', cx, cy + 1, 17 * u + 6, NAVY);
  }
  // top-right: hull hearts + timer
  panel(W - 318 * u - 78, 16, 300 * u + 60, 108 * u + 26);
  text('HULL', W - 38, 44 * u + 14, 19 * u + 6, TEAL, 'right');
  for (let i = 0; i < 3; i++)
    text(i < G.hull ? '♥' : '♡', W - 52 - i * (40 * u + 10), 84 * u + 16, 42 * u + 12,
      i < G.hull ? '#ff5d73' : 'rgba(255,255,255,0.3)', 'right');
  const low = G.time < 15;
  text('TIME', W - 150 * u - 40, 122 * u + 18, 18 * u + 6, low ? '#ff5d73' : GOLD, 'right');
  text(`${Math.ceil(G.time)}s`, W - 38, 122 * u + 18, 30 * u + 9, low ? '#ff5d73' : '#ffffff', 'right');
  // objective banner
  if (G.objective) {
    const o = G.objective, label = o.kind === 'pad' ? '▼ SURVIVOR PAD' : '◎ RESCUE GATE';
    const dist = Math.max(0, Math.round(o.z));
    panel(W / 2 - 215 * u - 40, 16, 430 * u + 80, 58 * u + 18);
    text(`${label}   ${dist} m`, W / 2, 45 * u + 22, 30 * u + 9, o.kind === 'pad' ? GOLD : TEAL);
  }
  if (G.msgT > 0) { panel(W/2-330*u-60, H*0.155, 660*u+120, 46*u+14); text(G.msg, W / 2, H * 0.155 + 23*u + 7, 24 * u + 8, '#ffffff'); }
  G.popups.forEach((p, i) => {
    ctx.globalAlpha = clamp(p.life, 0, 1);
    text(p.text, W / 2, H * 0.27 + i * 44, 36 * u + 11, p.color);
    ctx.globalAlpha = 1;
  });
  drawInstruments(u);
}
function drawInstruments(u) {
  // bottom instrument strip: altitude, airspeed, heading + compass, horizon, boost
  const alt = Math.round(420 + G.py * 2600), spd = Math.round(96 + G.boost * 88 + G.leg * 4);
  const hdg = Math.round(((G.px * 38 + 90) % 360 + 360) % 360);
  const bw = Math.min(W * 0.86, 980), bx = (W - bw) / 2, by = H - 104 * u - 34;
  panel(bx, by, bw, 88 * u + 22);
  const cells = [
    ['ALT', `${alt} ft`], ['SPD', `${spd} kt`], ['HDG', `${String(hdg).padStart(3, '0')}°`],
  ];
  cells.forEach(([label, val], i) => {
    const cx = bx + bw * (0.13 + i * 0.2);
    text(label, cx, by + 26 * u + 8, 17 * u + 6, TEAL);
    text(val, cx, by + 60 * u + 12, 33 * u + 10, '#ffffff');
  });
  // compass tape
  const tx = bx + bw * 0.66, tw = bw * 0.2, ty = by + 34 * u + 10;
  ctx.save(); ctx.beginPath(); ctx.rect(tx - tw / 2, ty - 20, tw, 40); ctx.clip();
  for (let d = -60; d <= 60; d += 15) {
    const deg = ((hdg + d) % 360 + 360) % 360, x = tx + d * tw / 90;
    const name = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[deg];
    text(name || '|', x, ty, name ? 20 * u + 7 : 16, name === 'E' ? GOLD : '#cfe8ff');
  }
  ctx.restore();
  text('▼', tx, ty - 30 * u - 8, 18 * u + 6, GOLD);
  // artificial horizon ball
  const hx = bx + bw * 0.83, hy = by + 46 * u + 12, hr = 34 * u + 10;
  ctx.save(); ctx.beginPath(); ctx.arc(hx, hy, hr, 0, 6.29); ctx.clip();
  ctx.translate(hx, hy); ctx.rotate(G.bank * 0.7); ctx.translate(0, (G.py - 0.45) * hr * 0.9);
  ctx.fillStyle = '#2a7f9e'; ctx.fillRect(-hr * 1.6, -hr * 1.6, hr * 3.2, hr * 1.6);
  ctx.fillStyle = '#8a4a2e'; ctx.fillRect(-hr * 1.6, 0, hr * 3.2, hr * 1.6);
  ctx.restore();
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, 6.29);
  ctx.strokeStyle = TEAL; ctx.lineWidth = 2; ctx.stroke();
  text('✈', hx, hy, 24 * u + 8, GOLD);
  // boost gauge
  const gx = bx + bw * 0.94, gy = by + 16, gh = 62 * u + 14;
  ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fillRect(gx - 7, gy, 14, gh);
  ctx.fillStyle = EMBER; ctx.fillRect(gx - 7, gy + gh * (1 - G.boost), 14, gh * G.boost);
  text('BOOST', gx, gy + gh + 14, 13 * u + 5, EMBER);
}
function bigTitle(lines, sub, foot) {
  ctx.fillStyle = 'rgba(6,8,28,0.42)'; ctx.fillRect(0, 0, W, H);
  const u = Math.min(W, H) / 800;
  lines.forEach(([str, color], i) =>
    text(str, W / 2, H * 0.2 + i * (92 * u + 26), 96 * u + 30, color, 'center', 900));
  sub.forEach((str, i) => text(str, W / 2, H * 0.52 + i * (40 * u + 12), 27 * u + 9, '#eaf6ff', 'center', 600));
  if (Math.sin(G.t * 3.4) > -0.35)
    text(foot, W / 2, H * 0.86, 32 * u + 10, GOLD, 'center', 900);
}
function draw() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (G.shake > 0) ctx.translate(rr(-7, 7) * G.shake * 2, rr(-5, 5) * G.shake * 2);
  drawSky(); drawCanyon(); drawObjective(); drawBirds(); drawDrones(); drawPlane();
  if (G.screen === 'play' || G.screen === 'pause') drawHUD();
  if (G.screen === 'title') {
    bigTitle([['EMBER CANYON', GOLD], ['RESCUE', TEAL]], [
      'Five survivors are stranded in the gorge and the light is failing.',
      'Swoop low over gold pads to pick them up · thread teal gates for time',
      'Dodge the red storm drones — three hits breach the hull.',
      'WASD / arrows or mouse to steer · Shift / hold mouse to boost · P pause · M mute',
    ], 'PRESS ENTER OR CLICK TO FLY');
  } else if (G.screen === 'pause') {
    bigTitle([['PAUSED', '#ffffff']], ['The gorge waits.'], 'PRESS P TO RESUME');
  } else if (G.screen === 'victory') {
    bigTitle([['ALL RESCUED!', GOLD]], [
      `Final score  ${G.score}      ·      Rescued  ${G.rescued} of ${NEED}`,
      `Hull ${G.hull} ♥   ·   Time to spare ${Math.ceil(G.time)}s`,
      'Every survivor made it home before dark.',
    ], 'PRESS ENTER TO FLY AGAIN');
  } else if (G.screen === 'defeat') {
    bigTitle([['SHIFT OVER', '#ff5d73']], [
      G.endWhy || 'THE GORGE WINS THIS TIME',
      `Final score  ${G.score}      ·      Rescued  ${G.rescued} of ${NEED}`,
    ], 'PRESS ENTER TO TRY AGAIN');
  }
}

// ---------- staged screenshots ----------
if (SHOT) {
  reset();
  if (SHOT === 'title') { G.screen = 'title'; G.objective.z = 950; }
  if (SHOT === 'play') {
    G.screen = 'play'; G.score = 1850; G.rescued = 2; G.hull = 3; G.time = 47;
    G.px = -0.18; G.py = 0.34; G.bank = 0.14; G.boost = 0.65; G.leg = 2;
    G.objective = { kind: 'pad', x: 0.3, y: 0.06, z: 920 };
    G.drones = [
      { x: -0.55, y: 0.62, z: 520, phase: 1.2, amp: 0.2, speed: 1 },
      { x: 0.66, y: 0.78, z: 980, phase: 3.4, amp: 0.25, speed: 1 },
      { x: 0.05, y: 0.88, z: 1500, phase: 5.1, amp: 0.3, speed: 1 },
    ];
    popup('GATE THREADED  +300  ·  +6s', TEAL);
    say('RESCUED 2 OF 5 — NEXT MARKER AHEAD');
  }
  if (SHOT === 'victory') {
    G.screen = 'victory'; G.score = 4920; G.rescued = 5; G.hull = 2; G.time = 23;
    G.objective = { kind: 'gate', x: 0.1, y: 0.5, z: 800 };
  }
  if (SHOT === 'defeat') {
    G.screen = 'defeat'; G.score = 2310; G.rescued = 3; G.hull = 0; G.time = 31;
    G.endWhy = 'HULL BREACHED'; G.flash = 0.5;
    G.objective = { kind: 'pad', x: -0.2, y: 0.06, z: 700 };
  }
  draw();
  window.__shotReady = true;
} else {
  let last = performance.now(), acc = 0;
  function frame(now) {
    acc += Math.min(0.1, (now - last) / 1000); last = now;
    while (acc >= 1 / 60) { update(1 / 60); acc -= 1 / 60; }
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
