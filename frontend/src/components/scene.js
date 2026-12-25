/* What the 3D scene shows on each page. stage.js draws it. */
/* ---------- What the 3D scene shows ---------- */
let stage = null, stageJob = null, sceneNow = '', TWIN = {};
const phone = () => innerWidth < 900;
const SCENES = {
  hero: () => H.organ ? { organ: H.organ, far: phone() ? (H.organ === 'joints' ? 1.75 : 2.1) : 1.12, shift: phone() ? 0 : -.17, rise: phone() ? .27 : 0, bpm: H.bpm, yaw: H.organ === 'kidneys' ? .5 : 0 } : phone() ? { y: 1.02, z: 4.1, rise: -.11, bpm: H.bpm } : { y: 1.02, z: 3, shift: .06, bpm: H.bpm },
  pulse: () => ({ organ: 'heart', far: phone() ? 2.1 : 1.15, shift: phone() ? 0 : .2, rise: phone() ? .2 : 0, bpm: H.bpm }),
  soon: () => ({ y: 1.0, z: 3.1, shift: phone() ? 0 : .25, yaw: 2.7, organs: .5, bones: 5, dim: phone() ? .25 : .9 }),
  /* Shown only while a patient pays */
  pay: () => { const i = Object.keys(PAYS).indexOf(CO.method) - 1; return { shape: 'wave', y: .8, x: i * (phone() ? .9 : .25), z: phone() ? 4.3 : 4.1, lift: .16, rise: phone() ? .06 : .02, step: i * .9, spin: 0 }; },
  places: () => { const l = clinicPlace()?.[1], i = l ? locations().indexOf(l) % 3 : 1; return { shape: 'city', site: l ? i : -9, floor: l ? l.floor - 1 : -1, x: (i - 1) * (phone() ? .95 : .3), y: .5, z: l ? (phone() ? 4.6 : 4.6) : phone() ? 5.8 : 6, lift: .2, shift: phone() ? 0 : .27, rise: phone() ? .27 : 0, yaw: .35 - i * .3, spin: .4 }; },
  end: () => ({ y: 1.1, z: 3.4, dim: .16 }),
  auth: () => ({ y: 1.0, z: 3.3, shift: phone() ? 0 : -.31, dim: phone() ? .2 : 1, bones: 3 }),
  twin: () => ({ ...(phone() ? { y: 1.24, z: 2.7, rise: .23 } : { y: .98, z: 3.15, shift: .31 }), bpm: TWIN.bpm || 68, light: TWIN.organ })
};
async function openStage() {
  try { stage = await (await import('./stage.js')).createStage($('#stage')); } catch (e) { document.documentElement.classList.add('no3d'); return; }
  stage.onFrame = drawLeads; if (sceneNow) scene(sceneNow);
}
function scene(name) {
  sceneNow = name; stageJob ||= name === 'off' ? null : openStage(); if (!stage) return;
  if (name === 'off') return stage.run(false);
  stage.hover(null); stage.show(SCENES[name]()); stage.hover(SCENES[name]().light || null); stage.run(true);
}
/* The section in the middle of the screen decides the scene. */
function onScroll() {
  $('.top')?.classList.toggle('scrolled', scrollY > 40); if (lastRoute !== 'home') return;
  const mid = innerHeight * .55, s = $$('[data-scene]').findLast(x => x.getBoundingClientRect().top < mid); if (!s) return;
  if (s.dataset.scene !== sceneNow) scene(s.dataset.scene);
  s.classList.add('in');
}
/* Thin lines from each label to its organ, like an anatomy plate */
function drawLeads() {
  const svg = $('.leads'); if (!svg || sceneNow !== 'hero' || H.organ || phone()) return;
  const o = svg.getBoundingClientRect();
  for (const b of $$('.labels button')) {
    const k = b.dataset.v, r = b.getBoundingClientRect(), [x, y] = stage.where(k), bx = r.left - 12, by = r.top + r.height / 2, path = $(`path[data-o=${k}]`, svg), dot = $(`circle[data-o=${k}]`, svg);
    path.setAttribute('d', `M${bx - o.left} ${by - o.top}H${bx - o.left - Math.max(8, Math.min(60, (bx - x) * .25))}L${x - o.left} ${y - o.top}`); dot.setAttribute('cx', x - o.left); dot.setAttribute('cy', y - o.top);
  }
}
function light(o) { stage?.hover(o); $$('.labels button, .leads [data-o]').forEach(x => x.classList.toggle('on', !!o && (x.dataset.v || x.dataset.o) === o)); }
{ // Turn the body by dragging, choose an organ by touching it
  let down = null;
  const free = e => e.target.closest('.hero, .twin-hit') && !e.target.closest('button, a, .card, input, select');
  addEventListener('pointerdown', e => { if (stage && free(e) && e.button === 0) { down = { x: e.clientX, y: e.clientY, far: 0, t: e.timeStamp, v: 0 }; stage.drag(true); } });
  addEventListener('pointermove', e => {
    if (!stage) return; if (e.pointerType === 'mouse') stage.point(e.clientX, e.clientY);
    if (down) { const dx = e.clientX - down.x; down.far += Math.abs(dx) + Math.abs(e.clientY - down.y); const rad = dx / innerWidth * 5; down.v = rad / Math.max(.008, (e.timeStamp - down.t) / 1000); stage.turn(rad, 0); down.x = e.clientX; down.y = e.clientY; down.t = e.timeStamp; return; }
    if (e.pointerType !== 'mouse' || sceneNow !== 'hero') return;
    const label = e.target.closest?.('.labels button'), o = H.organ ? null : label ? label.dataset.v : free(e) ? stage.pick(e.clientX, e.clientY) : null; light(o); document.body.style.cursor = o && !label ? 'pointer' : '';
  });
  const up = e => {
    if (!down) return; const d = down; down = null; stage.drag(false); if (e.type === 'pointercancel') return;
    if (d.far > 8) return stage.turn(0, e.timeStamp - d.t < 60 ? Math.max(-6, Math.min(6, d.v)) : 0);
    if (sceneNow === 'hero') { const o = stage.pick(e.clientX, e.clientY); if (o && o !== H.organ && ORGANS[o] && organDocs(o).length) attempt(() => A.organ({ v: o })); else if (!o && H.organ) attempt(() => A.organ({ v: '' })); }
  };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  document.addEventListener('focusin', e => { const b = e.target.closest?.('.labels button'); if (b && stage && !H.organ) light(b.dataset.v); });
  document.addEventListener('pointerleave', () => stage?.point(null)); addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', () => { if (stage && sceneNow && sceneNow !== 'off') scene(sceneNow); });
}
