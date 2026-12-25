/* Buttons on every page and on the home page. The server checks the role and every rule again; these functions only collect the input and show the answer. */
const rerun = (sel, html) => { const el = $(sel); if (el) el.innerHTML = html; };
const peopleOptions = async () => (await api('/people/options')).map(r => [r.ref, `${r.name}${r.phones ? `, ${r.phones.split(',')[0]}` : ''}`]);

Object.assign(A, {
  skip() { $('#main')?.focus(); $('#main')?.scrollIntoView(); }, retry() { return render(); },
  toggleMenu(d, el) { const n = document.getElementById(el.getAttribute('aria-controls')), on = n.classList.toggle('open'); el.setAttribute('aria-expanded', on); },
  closeDialog() { $('#dlg').close(); },
  async signOut() { await api('/auth/logout', {}); ME = null; for (const k in S) delete S[k]; pending(null); CO.info = CO.visit = CO.insurer = null; location.hash = ''; },
  /* home */
  async organ(d) {
    const o = d.v || null, from = H.organ; if (o === H.organ) return;
    Object.assign(P, { doc: null, day: null, slot: null, slots: null, patient: null }); H.organ = o;
    rerun('#organ', organPanel()); $('.hero')?.classList.toggle('open', !!o); light(null); document.body.style.cursor = ''; scene('hero');
    if (o) { if (scrollY > 10) scrollTo(0, 0); $('#organ h2')?.focus({ preventScroll: true }); } else $(`.labels [data-v="${from}"]`)?.focus({ preventScroll: true });
  },
  hop(d) { const k = Object.keys(ORGANS).filter(o => organDocs(o).length), i = k.indexOf(H.organ); return A.organ({ v: k[(i + +d.v + k.length) % k.length] }); },
  /* Tap along with a pulse: the average gap between taps sets the heart rate. */
  tap(d, el) {
    const t = performance.now(), last = H.taps.at(-1); if (last && t - last > 2500) H.taps = []; H.taps = [...H.taps, t].slice(-7); const n = H.taps.length;
    el.animate?.([{ transform: 'scale(.93)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
    if (n < 4) { $('#bpm-say').textContent = `${plural(4 - n, 'more tap')}`; return; }
    H.bpm = Math.max(35, Math.min(200, Math.round(60000 * (n - 1) / (H.taps[n - 1] - H.taps[0])))); $('#bpm').textContent = H.bpm; $('#bpm-say').textContent = 'beats a minute, and the heart is with you'; stage?.set({ bpm: H.bpm });
  },
  allDoctors() { $('#topnav')?.classList.remove('open'); return A.book({}); },
  clinicAt(d) { H.clinic = d.v || null; rerun('#find-us', findView()); scene('places'); scrollTo(0, 0); $('#main')?.focus({ preventScroll: true }); },
});
