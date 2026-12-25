/* The 3D body. Real anatomy (BodyParts3D) drawn with three.js. home.js and app.js tell it what to show. */
import { WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, Points, BufferGeometry, BufferAttribute, ShaderMaterial, Vector2, Vector3, Raycaster, Color, AdditiveBlending, NormalBlending, FrontSide } from '../../public/vendor/three.min.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const tint = c => new Color(c).convertLinearToSRGB(); // the shaders work with the colors exactly as written
const HOT = tint('#ff6f52'), RIM = tint('#c9ecff');
/* part: [organ it belongs to, resting colour, how solid it is at rest] */
const PARTS = {
  heart: ['heart', '#ff5b43', 1], aorta: ['heart', '#e8604c', .8], lungs: ['lungs', '#7cc4ea', .16], airway: ['lungs', '#b9e4fa', .3],
  kidneys: ['kidneys', '#5fa8cc', .8], liver: ['stomach', '#3f86a8', .5], stomach: ['stomach', '#8ccbe8', .6], bowel: ['stomach', '#4987a4', .34],
  pancreas: ['pancreas', '#d3ebf9', .9], brain: ['brain', '#86b9d6', .3], bones: ['joints', '#b8d0de', .1]
};
/* Where the camera looks for each organ, and from how far */
const LOOK = { heart: [.02, 1.235, .72], lungs: [0, 1.24, 1.05], kidneys: [0, 1.06, .8], stomach: [0, 1.08, 1.15], pancreas: [0, 1.06, .7], joints: [0, .84, 3.7], brain: [0, 1.56, .8] };
const JOINTS = [[.163, 1.327], [.215, 1.067], [.265, .808], [.11, .798], [.083, .413], [.083, .062]].flatMap(([x, y]) => [new Vector3(x, y, 0), new Vector3(-x, y, 0)]);

const ORGAN_VERT = `
uniform vec3 uCenter; uniform float uSwell; varying vec3 vN, vV, vP;
void main(){ vec3 p = uCenter + (position - uCenter) * (1. + uSwell); vP = p; vec4 m = modelViewMatrix * vec4(p, 1.); vN = normalMatrix * normal; vV = -m.xyz; gl_Position = projectionMatrix * m; }`;
const ORGAN_FRAG = `
uniform vec3 uColor, uHot, uRim; uniform float uSolid, uAlpha, uOn, uReveal, uBones; uniform vec3 uJoints[12]; varying vec3 vN, vV, vP;
void main(){
  if (vP.y > uReveal) discard;
  vec3 n = normalize(vN), v = normalize(vV); if (dot(n, v) < 0.) n = -n;
  float rim = pow(1. - dot(n, v), 2.2), key = max(dot(n, normalize(vec3(-.5, .75, .55))), 0.), fill = .5 + .5 * n.y;
  float shine = pow(max(dot(reflect(-v, n), normalize(vec3(-.5, .75, .55))), 0.), 28.);
  vec3 base = mix(uColor, uHot, uOn * (1. - uBones) * .82);
  vec3 lit = base * (.1 + .16 * fill + .85 * key) + shine * .22 + uRim * rim * .5;
  float joint = 0.;
  if (uBones > .5) { for (int i = 0; i < 12; i++) joint = max(joint, exp(-dot(vP.xy - uJoints[i].xy, vP.xy - uJoints[i].xy) * 420.)); lit = mix(lit, uHot * (.45 + key) + uRim * rim * .3, joint * uOn); }
  vec3 ghost = mix(base, uRim, .35);
  float edge = smoothstep(0., .03, uReveal - vP.y);
  gl_FragColor = vec4(mix(ghost, lit, uSolid) + (1. - edge) * uRim, uAlpha * mix(.05 + rim * .75, 1., uSolid));
}`;
const SKIN_FRAG = `
uniform vec3 uRim; uniform float uAlpha, uReveal; varying vec3 vN, vV, vP;
void main(){ if (vP.y > uReveal) discard; float r = 1. - max(dot(normalize(vN), normalize(vV)), 0.); float foot = smoothstep(-.02, .5, vP.y);
  gl_FragColor = vec4(uRim * vec3(.3, .66, 1.), (pow(r, 3.) * .5 + pow(r, 1.2) * .035) * uAlpha * (.35 + .65 * foot)); }`;
const DOT_VERT = `
attribute vec3 aCity, aWave; attribute vec4 aRnd; attribute float aTag;
uniform vec3 uW, uMouse; uniform float uTime, uYaw, uIntro, uSize, uSel, uFloor, uStep, uScan, uPush, uDim, uClear; uniform vec3 uFocus;
varying float vA, vHot;
vec3 turn(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
float ecg(float x){ return .05 * exp(-pow((x + .22) / .04, 2.)) - .07 * exp(-pow((x + .055) / .016, 2.)) + .62 * exp(-pow(x / .022, 2.)) - .15 * exp(-pow((x - .055) / .02, 2.)) + .1 * exp(-pow((x - .24) / .06, 2.)); }
void main(){
  vec3 body = turn(position, uYaw), city = turn(aCity, uYaw), wave = aWave;
  float near = exp(-pow((wave.x - uStep) / .42, 2.)), k = fract(wave.x / .9 + .5) * .9 - .45, front = exp(-aWave.z * aWave.z * 1.7);
  wave.y += ecg(k) * front * (.55 + .75 * near) + .035 * sin(wave.x * 3. + uTime * .7 + wave.z * 4.);
  vec3 p = body * uW.x + city * uW.y + wave * uW.z;
  float loose = 1. - max(uW.x, max(uW.y, uW.z));
  p += loose * .9 * vec3(sin(p.y * 5. + aRnd.x * 6.3 + uTime), cos(p.x * 4. + aRnd.y * 6.3 - uTime * .8), sin(p.x * 5. + aRnd.z * 6.3));
  float inn = smoothstep(0., 1., clamp(uIntro * 1.7 - aRnd.w * .7, 0., 1.));
  p = mix((aRnd.xyz - .5) * vec3(7., 4., 5.) + vec3(0., 1., 0.), p, inn);
  vec3 away = p - uMouse; away.z *= .35; float d = length(away); p += normalize(away + 1e-4) * uPush * .085 * exp(-d * d * 70.);
  vec4 m = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * m;
  float scan = exp(-pow((position.y - uScan) * 26., 2.)) * uW.x;
  float sel = aTag == uSel ? 1. : 0., lvl = sel * step(uFloor * .125 - .004, aCity.y) * step(aCity.y, uFloor * .125 + .129) * step(0., uFloor);
  vHot = clamp(near * front * uW.z * .95 * smoothstep(.06, .3, wave.y) + uW.y * max(lvl, sel * step(uFloor < 0. ? .82 : .97, aRnd.x)), 0., 1.);
  vA = (.2 + .34 * aRnd.y) * uW.x + uW.y * (aTag < 0. ? .3 : mix(.42, 1., sel)) + uW.z * (.3 + .6 * front + .6 * near * front) + scan * .7 + loose * .4 + (1. - inn) * .4;
  vA *= uDim * mix(1., .12 + .88 * smoothstep(.05, .05 + .19 * uClear, distance(position.xy, uFocus.xy)), uClear); gl_PointSize = min(uSize * (.6 + aRnd.z * .9 + scan * .6 + uW.y * (.05 + sel * .25) + uW.z * .7) / -m.z, 14.);
}`;
const DOT_FRAG = `
uniform vec3 uRim, uHot; varying float vA, vHot;
void main(){ float r = length(gl_PointCoord - .5); gl_FragColor = vec4(mix(uRim * vec3(.36, .72, 1.), uHot, vHot), vA * smoothstep(.5, .12, r)); }`;

async function unpack(url) {
  const r = await fetch(url); if (!r.ok) throw Error('The 3D body could not load.');
  let buf = await r.arrayBuffer(); const b = new Uint8Array(buf);
  if (b[0] === 31 && b[1] === 139) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), out = {};
  let o = 4 + n; const { lo, hi } = h;
  for (const [name, nv, nf] of h.g) {
    const q = new Uint16Array(buf.slice(o, o += nv * 6)), idx = new Uint16Array(buf.slice(o, o += nf * 6)), p = new Float32Array(nv * 3), at = (i, k) => lo[k] + q[i * 3 + k] / 65535 * (hi[k] - lo[k]);
    for (let i = 0; i < nv; i++) { p[i * 3] = at(i, 0) / 1000; p[i * 3 + 1] = at(i, 2) / 1000; p[i * 3 + 2] = -(at(i, 1) + 95) / 1000; }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(p, 3)); g.setIndex(new BufferAttribute(idx, 1)); g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere(); out[name] = g;
  }
  return out;
}
/* Random points on the skin, more where the surface is larger */
function scatter(geo, n) {
  const p = geo.attributes.position.array, ix = geo.index.array, a = new Vector3(), b = new Vector3(), c = new Vector3(), sum = new Float32Array(ix.length / 3); let t = 0;
  for (let f = 0; f < sum.length; f++) { a.fromArray(p, ix[f * 3] * 3); b.fromArray(p, ix[f * 3 + 1] * 3).sub(a); c.fromArray(p, ix[f * 3 + 2] * 3).sub(a); sum[f] = t += b.cross(c).length(); }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = Math.random() * t; let l = 0, h = sum.length - 1; while (l < h) { const m = (l + h) >> 1; sum[m] < r ? l = m + 1 : h = m; }
    let u = Math.random(), v = Math.random(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    for (let k = 0; k < 3; k++) { const A = p[ix[l * 3] * 3 + k]; out[i * 3 + k] = A + u * (p[ix[l * 3 + 1] * 3 + k] - A) + v * (p[ix[l * 3 + 2] * 3 + k] - A); }
  }
  return out;
}
/* Three buildings made of points: outlines, floors and windows. aTag remembers the building. */
function city(n) {
  const B = [[-.98, .74, .5, 7], [0, .62, .56, 10], [.95, .8, .5, 5]], fh = .125, pos = new Float32Array(n * 3), tag = new Float32Array(n), R = Math.random;
  for (let i = 0; i < n; i++) {
    let x, y, z; const roll = R();
    if (roll < .16) { x = (R() - .5) * 5; z = (R() - .5) * 3; if (R() < .5) x = Math.round(x * 6) / 6; else z = Math.round(z * 6) / 6; y = 0; tag[i] = -1; }
    else {
      const id = Math.floor(R() * 3), [cx, w, d, fl] = B[id], h = fl * fh, side = R() * (w + d) * 2, sx = side < w * 2, s = side < w || (side >= w * 2 && side < w * 2 + d) ? 1 : -1; let u = R();
      const cols = Math.round((sx ? w : d) / .11), kind = R(); y = R() * h;
      if (kind < .3) y = Math.round(y / fh) * fh; else if (kind < .42) u = Math.round(u); else { const f = Math.floor(y / fh), c = Math.floor(u * cols); y = (f + .3 + R() * .42) * fh; u = (c + .24 + R() * .52) / cols; }
      x = cx + (sx ? (u - .5) * w : s * w / 2); z = sx ? s * d / 2 : (u - .5) * d; tag[i] = id;
      if (kind > .95) { y = h; x = cx + (R() - .5) * w; z = (R() - .5) * d; }
    }
    pos.set([x, y, z], i * 3);
  }
  return [pos, tag];
}
function field(n) {
  const pos = new Float32Array(n * 3), rows = 30;
  for (let i = 0; i < n; i++) { const r = i % 4 ? Math.floor(Math.random() * rows) : Math.floor(rows * .5); pos.set([(Math.random() - .5) * 5.2, .62, (r / rows - .5) * 3.2 + (Math.random() - .5) * .006], i * 3); }
  return pos;
}

export async function createStage(canvas) {
  const small = innerWidth < 760, gl = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  gl.setClearColor(0, 0);
  const geo = await unpack('public/body.dat'), scene = new Scene(), cam = new PerspectiveCamera(28, 1, .05, 30), body = new Group(); scene.add(body);
  let dpr = Math.min(devicePixelRatio || 1, small ? 1.5 : 1.75); const full = dpr;
  const parts = {}, hot = { value: HOT }, rim = { value: RIM }, reveal = { value: calm ? 9 : -1 }, joints = { value: JOINTS };
  for (const [name, [organ, color, rest]] of Object.entries(PARTS)) {
    const box = geo[name].boundingBox, center = box.getCenter(new Vector3());
    const m = new Mesh(geo[name], new ShaderMaterial({ vertexShader: ORGAN_VERT, fragmentShader: ORGAN_FRAG, transparent: true, side: FrontSide, blending: NormalBlending, uniforms: { uCenter: { value: center }, uSwell: { value: 0 }, uColor: { value: tint(color) }, uHot: hot, uRim: rim, uSolid: { value: rest }, uAlpha: { value: 1 }, uOn: { value: 0 }, uReveal: reveal, uBones: { value: name === 'bones' ? 1 : 0 }, uJoints: joints } }));
    m.userData = { organ, rest, center }; body.add(m); parts[name] = m;
  }
  const skin = new Mesh(geo.skin, new ShaderMaterial({ vertexShader: ORGAN_VERT, fragmentShader: SKIN_FRAG, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uCenter: { value: new Vector3() }, uSwell: { value: 0 }, uRim: rim, uAlpha: { value: 1 }, uReveal: reveal } }));
  skin.renderOrder = 8; body.add(skin);

  const N = small ? 26000 : 62000, [cp, ct] = city(N), dots = new BufferGeometry(), rnd = new Float32Array(N * 4).map(Math.random);
  dots.setAttribute('position', new BufferAttribute(scatter(geo.skin, N), 3)); dots.setAttribute('aCity', new BufferAttribute(cp, 3)); dots.setAttribute('aTag', new BufferAttribute(ct, 1));
  dots.setAttribute('aWave', new BufferAttribute(field(N), 3)); dots.setAttribute('aRnd', new BufferAttribute(rnd, 4));
  const U = { uW: { value: new Vector3(1, 0, 0) }, uMouse: { value: new Vector3(9, 9, 9) }, uTime: { value: 0 }, uYaw: { value: 0 }, uIntro: { value: calm ? 1 : 0 }, uSize: { value: 8 }, uSel: { value: 0 }, uFloor: { value: -1 }, uStep: { value: 0 }, uScan: { value: -1 }, uPush: { value: 0 }, uDim: { value: 1 }, uClear: { value: 0 }, uFocus: { value: new Vector3() }, uRim: rim, uHot: hot };
  const cloud = new Points(dots, new ShaderMaterial({ vertexShader: DOT_VERT, fragmentShader: DOT_FRAG, uniforms: U, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending })); cloud.frustumCulled = false; cloud.renderOrder = 9; scene.add(cloud);

  /* want = what the page asked for, is = what is on screen now. Every frame moves one toward the other. */
  const want = { shape: 'body', organ: null, x: 0, y: 1.05, z: 2.95, lift: 0, shift: 0, rise: 0, yaw: 0, dim: 1, organs: 1, bones: 1, step: 0, site: 0, bpm: 68, spin: 1 };
  const is = { x: 0, y: 1.05, z: 4.2, lift: 0, shift: 0, rise: 0, yaw: calm ? 0 : -1.2, dim: 1, organs: 1, bones: 1, step: 0 };
  let W = 1, Hh = 1, on = false, raf = 0, last = 0, beat = 0, drag = 0, dragV = 0, hover = null, born = 0, slow = 0, seen = 0, before = 0, fixed = false, onFrame = null, idle = 0;
  const mouse = new Vector2(9, 9), ray = new Raycaster(), tmp = new Vector3();
  const size = () => { W = innerWidth; Hh = innerHeight; gl.setPixelRatio(dpr); gl.setSize(W, Hh, false); cam.aspect = W / Hh; U.uSize.value = (small ? 6.2 : 6.6) * dpr * Hh / 900; };
  addEventListener('resize', size); size();
  const visible = m => m.material.uniforms.uAlpha.value > .2;
  function pick(px, py) {
    if (want.shape !== 'body') return null;
    ray.setFromCamera(new Vector2(px / W * 2 - 1, 1 - py / Hh * 2), cam);
    const soft = Object.entries(parts).filter(([n, m]) => !['bones', 'brain'].includes(n) && visible(m)).map(([, m]) => m), hits = ray.intersectObjects(soft, false);
    /* The heart and pancreas sit behind larger organs, so they win when both are under the pointer. */
    const names = hits.map(h => h.object.userData.organ), first = ['heart', 'pancreas', 'kidneys'].find(o => names.includes(o)) || names[0]; if (first) return first;
    const s = ray.intersectObject(skin, false)[0]; if (!s) return null;
    const p = body.worldToLocal(s.point); return Math.abs(p.x) > .15 || p.y < .84 ? 'joints' : null;
  }
  function frame(t) {
    raf = requestAnimationFrame(frame);
    const raw = (t - last) / 1000 || .016, dt = Math.min(.05, raw); last = t; born ||= t; const age = (t - born) / 1000, k = calm ? 1 : 1 - Math.exp(-dt * 3.4);
    /* Slow computers get fewer pixels. If that does not help, the screen itself is the limit, so sharpness comes back. */
    if (age > 3 && raw < .5) { slow = slow * .95 + raw * .05; if (!fixed && slow > .026 && ++seen > 60) { if (before && slow > before * .9) { dpr = full; fixed = true; } else if (dpr > .9) { before = slow; dpr = Math.max(.8, dpr * .75); } else fixed = true; seen = 0; size(); } }
    idle += dt; for (const n of ['x', 'y', 'z', 'lift', 'shift', 'rise', 'dim', 'organs', 'bones', 'step']) is[n] += (want[n] - is[n]) * k;
    if (!drag) { dragV *= Math.exp(-dt * 2.6); want.turn = (want.turn || 0) + dragV * dt; if (idle > 5 || want.organ) want.turn *= Math.exp(-dt * .9); }
    const sway = calm ? 0 : want.spin * (Math.sin(t / 3800) * .42 + (mouse.x < 5 ? mouse.x * .16 : 0));
    is.yaw += (want.yaw + (want.turn || 0) + sway * (want.organ ? .55 : 1) - is.yaw) * (calm ? 1 : 1 - Math.exp(-dt * 4)); body.rotation.y = is.yaw;
    const w = U.uW.value, kw = calm ? 1 : 1 - Math.exp(-dt * 2.3); w.x += ((want.shape === 'body') - w.x) * kw; w.y += ((want.shape === 'city') - w.y) * kw; w.z += ((want.shape === 'wave') - w.z) * kw;
    beat += dt * want.bpm / 60; const ph = beat % 1, thump = calm ? 0 : Math.exp(-(((ph - .08) / .05) ** 2)) + .55 * Math.exp(-(((ph - .28) / .06) ** 2)), breath = calm ? 0 : Math.sin(t / 1000 * 1.45);
    reveal.value = calm ? 9 : age < 1 ? -1 : Math.min(9, (age - 1) * 1.25);
    U.uIntro.value = calm ? 1 : Math.min(1, age / 2.6); U.uTime.value = t / 1000; U.uYaw.value = is.yaw; U.uStep.value = is.step; U.uSel.value = want.site; U.uFloor.value = want.floor ?? -1; U.uDim.value = is.dim * (want.organ && want.organ !== 'joints' ? .55 : 1);
    const fo = want.organ && want.organ !== 'joints' && LOOK[want.organ]; const [fx, fy] = fo || LOOK.heart; U.uFocus.value.lerp(tmp.set(fx, fy, 0), k); U.uClear.value += ((fo ? 1 : .7) - U.uClear.value) * k;
    U.uScan.value = calm ? -1 : age < 3 ? (age - 1) * 1.25 : ((t / 1000) % 9) * .9 - .3;
    for (const [n, m] of Object.entries(parts)) {
      const u = m.material.uniforms, o = m.userData, me = want.organ === o.organ, other = want.organ && !me, hov = hover === o.organ && !want.organ, base = n === 'bones' ? is.bones : is.organs;
      const solid = me ? (['aorta', 'airway', 'bowel'].includes(n) ? .45 : n === 'lungs' ? .5 : 1) : other ? Math.min(o.rest, .12) : hov ? Math.max(o.rest, .75) : o.rest, alpha = base * w.x ** 3 * is.dim * (other ? (n === 'bones' ? .35 : .3) : 1);
      const ke = calm ? 1 : 1 - Math.exp(-dt * 6); u.uSolid.value += (solid - u.uSolid.value) * ke; u.uAlpha.value += (alpha - u.uAlpha.value) * ke; u.uOn.value += ((me || hov ? (n === 'heart' ? .25 : 1) : 0) - u.uOn.value) * ke;
      u.uSwell.value = o.organ === 'heart' && n === 'heart' ? thump * .075 - .02 : n === 'lungs' ? breath * .018 : 0;
      m.visible = u.uAlpha.value > .01; m.material.depthWrite = u.uSolid.value > .7; m.renderOrder = u.uSolid.value > .7 ? 1 : n === 'bones' ? 3 : 4;
    }
    skin.material.uniforms.uAlpha.value = w.x ** 2 * is.dim * (want.organ && want.organ !== 'joints' ? .45 : 1); skin.visible = w.x > .02;
    tmp.set(is.x, 0, 0).applyAxisAngle(new Vector3(0, 1, 0), is.yaw);
    cam.position.set(tmp.x, is.y + Math.sin(is.lift) * is.z, tmp.z + Math.cos(is.lift) * is.z); cam.lookAt(tmp.x, is.y, tmp.z); cam.setViewOffset(W, Hh, -is.shift * W, is.rise * Hh, W, Hh); cam.updateMatrixWorld();
    if (mouse.x < 5) { ray.setFromCamera(mouse, cam); const s = -(ray.ray.origin.z - .1) / ray.ray.direction.z; U.uMouse.value.lerp(ray.ray.at(s, tmp), .25); U.uPush.value += (1 - U.uPush.value) * .1; } else U.uPush.value *= .94;
    gl.render(scene, cam); onFrame?.(age);
  }
  const api = {
    /* Change what is shown. Anything left out goes back to its usual value. */
    show(s) { Object.assign(want, { shape: 'body', organ: null, x: 0, y: 1.05, z: 2.95, lift: 0, shift: 0, rise: 0, yaw: 0, dim: 1, organs: 1, bones: 1, spin: 1 }, s); if (s.organ && LOOK[s.organ]) { const [x, y, z] = LOOK[s.organ]; Object.assign(want, { x, y, z: z * (s.far || 1) }); } },
    set(s) { Object.assign(want, s); }, pick,
    run(v) { if (v === on) return; on = v; canvas.classList.toggle('on', v); if (v) { last = performance.now(); raf = requestAnimationFrame(frame); } else cancelAnimationFrame(raf); },
    point(px, py) { if (px === null) mouse.set(9, 9); else mouse.set(px / W * 2 - 1, 1 - py / Hh * 2); },
    hover(o) { hover = o; }, drag(v) { drag = v ? 1 : 0; idle = 0; }, turn(rad, v) { want.turn = (want.turn || 0) + rad; dragV = v; idle = 0; },
    /* Screen position of an organ, for the label lines */
    where(o) { const v = o === 'joints' ? new Vector3(.215, 1.067, 0) : o === 'kidneys' ? new Vector3(.055, 1.055, -.02) : o === 'lungs' ? new Vector3(.085, 1.27, .02) : o === 'stomach' ? new Vector3(.075, 1.13, .04) : parts[o].userData.center.clone(); v.applyAxisAngle(new Vector3(0, 1, 0), is.yaw).project(cam); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * Hh]; },
    set onFrame(f) { onFrame = f; }, get beats() { return Math.floor(beat); }, info: () => ({ dpr, slow, calls: gl.info.render.calls, tris: gl.info.render.triangles })
  };
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); api.run(false); });
  return api;
}
