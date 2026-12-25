/* Pages for nurses. */
Object.assign(HOMES, {
  nurse(d, u) {
    const w = d.ward, late = [...w].sort((a, b) => (a.recorded_at || '') < (b.recorded_at || '') ? -1 : 1)[0], due = w.filter(r => (r.recorded_at || '') < today()).length; TWIN = { bpm: late?.heart_rate };
    return head(`${hello()}, ${u.first_name}`, `${cap(d.shift)} shift, ${d.place || 'no ward yet'}`) +
      (late ? nextCard(due ? 'Measure first' : 'Measured longest ago', esc(late.patient), `Room ${esc(late.room_no || 'not set')}, ${esc(late.reason)}<br>${late.recorded_at ? `Last measured ${fmtWhen(late.recorded_at)}` : 'Never measured'}`, btn('Record vitals', 'vitals', { no: late.patient_no, name: late.patient }, 'light') + `<a class="btn line" href="#/app/chart/${esc(late.patient_no)}">Open record</a>`) : nextCard('Your ward', 'Nobody is admitted', 'Patients appear here when a doctor admits them.')) +
      facts([['Not measured today', due, 'ward'], [`Patients staying, ${d.beds} beds`, w.length, 'ward'], ['Visits today', d.visits, 'allpatients']]) + wardPanel(w);
  },
});

Object.assign(PAGES, {
  /* ----- nurse ----- */
  async ward() {
    const p = await api('/ward');
    return head('Admitted patients', plural(p.length, 'patient') + ' staying now') + wardPanel(p);
  },
  async allpatients() {
    const p = await api('/nurse/patients');
    return head('All patients', 'You can open every patient’s record. People staying or visiting today come first.') + panel(plural(p.length, 'patient'), findPeople + '<div id="people">' + table('Patients', [['Number', r => esc(r.patient_no)], ['Patient', chartLink], ['Today', r => r.visit ? `Visit at ${fmtTime(r.visit)}` : r.staying ? 'Staying' : '–'], ['Age', r => age(r.dob), 'num'], ['Last measured', r => fmtWhen(r.last)], ['', r => btn('Record vitals', 'vitals', { no: r.patient_no, name: r.patient })]], p) + '</div>');
  },
});
