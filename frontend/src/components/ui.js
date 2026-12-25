/* Shared parts: icons, buttons, tables, panels, fields and windows. */
const ICONS = {
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>', pill: '<rect x="2.5" y="8" width="19" height="8" rx="4" transform="rotate(-45 12 12)"/><path d="m9.2 9.2 5.6 5.6"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 14l2 2 4-4"/>', heart: '<path d="M12 20s-8-4.8-8-10.6A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.4C20 15.200 12 20 12 20z"/><path d="M4.500 12H9l1.500-3 2.500 5 1.500-2h5"/>',
  users: '<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20a6.500 6.500 0 0 1 13 0M16 4.800a3.500 3.500 0 0 1 0 6.400M18 14.500a6.500 6.500 0 0 1 3.500 5.500"/>', bed: '<path d="M3 19V6M3 16h18v3M21 16v-3a3 3 0 0 0-3-3h-7v6"/><circle cx="7" cy="11.500" r="1.800"/>',
  shield: '<path d="M12 3 5 6v5.500c0 4.500 3 7.800 7 9.500 4-1.700 7-5 7-9.500V6z"/><path d="m9 12 2 2 4-4"/>', chart: '<path d="M4 20V4M4 20h16M8.500 16v-4M13 16V8M17.500 16v-6"/>',
  table: '<ellipse cx="12" cy="5.500" rx="7.500" ry="2.800"/><path d="M4.500 5.500v13c0 1.500 3.400 2.800 7.500 2.800s7.500-1.300 7.500-2.800v-13M4.500 12c0 1.500 3.400 2.800 7.500 2.800s7.500-1.300 7.500-2.800"/>', map: '<rect x="3" y="3.500" width="7" height="5" rx="1.500"/><rect x="14" y="9.500" width="7" height="5" rx="1.500"/><rect x="3" y="15.500" width="7" height="5" rx="1.500"/><path d="M10 6h2v12h-2M12 12h2"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12.500 2.700 2.700L16 9.500"/>', mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7.500 8 6 8-6"/>', card: '<rect x="2.500" y="5" width="19" height="14" rx="3"/><path d="M2.500 10h19M6.500 15h4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.500 20.500a7.500 7.500 0 0 1 15 0"/>', out: '<path d="M14 4H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7M10 12h11M17.500 8.500 21 12l-3.500 3.500"/>', menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="3"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', unlock: '<rect x="5" y="11" width="14" height="10" rx="3"/><path d="M8 11V8a4 4 0 0 1 7.700-1.500M12 15v2"/>', eye: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.500 2"/>',
  arrow: '<path d="M7 17 17 7M8.500 7H17v8.500"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>', door: '<path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16M3 21h18M15 12v.500"/>'
};
const icon = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;

const btn = (label, act, data = {}, cls = '') => `<button type="button" class="btn ${cls}" data-act="${act}" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>${esc(label)}</button>`;
const TONE = { booked: 'info', reserved: 'info', new: 'info', completed: 'ok', approved: 'ok', paid: 'ok', answered: 'ok', active: 'ok', admitted: 'info', pending: 'wait', requested: 'wait', rejected: 'bad', cancelled: 'off', refunded: 'off', discharged: 'off', inactive: 'off', 'not needed': 'off', unpaid: 'wait' };
const tag = s => `<span class="tag ${TONE[s] || 'off'}">${esc(cap(s))}</span>`;

/* cols: [label, row => html, 'num'?]. Rows become stacked cards on phones. */
const table = (caption, cols, rows, empty = 'Nothing here yet.') => rows.length
  ? `<div class="tbl"><table><caption class="sr">${esc(caption)}</caption><thead><tr>${cols.map(c => `<th scope="col" class="${c[2] || ''}">${esc(c[0]) || '<span class="sr">Actions</span>'}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${cols.map(c => `<td class="${c[2] || ''}" data-l="${esc(c[0])}">${c[1](r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
  : `<p class="empty">${esc(empty)}</p>`;
const panel = (title, body, extra = '') => `<section class="panel"><header><h2>${esc(title)}</h2>${extra}</header>${body}</section>`;
const head = (title, sub = '', extra = '') => `<div class="page-head"><div><h1>${esc(title)}</h1>${sub ? `<p>${esc(sub)}</p>` : ''}</div><div class="acts">${extra}</div></div>`;

const field = (name, label, o = {}) => {
  const id = `f-${name}-${field.n = (field.n || 0) + 1}`, at = `id="${id}" name="${name}" ${o.required === false ? '' : 'required'} ${o.attrs || ''}`;
  const v = o.value ?? '';
  const input = o.options ? `<select ${at}>${o.blank !== undefined ? `<option value="">${esc(o.blank)}</option>` : ''}${o.options.map(x => { const [val, txt] = Array.isArray(x) ? x : [x, cap(x)]; return `<option value="${esc(val)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(txt)}</option>`; }).join('')}</select>`
    : o.type === 'textarea' ? `<textarea ${at} rows="3">${esc(v)}</textarea>`
      : `<input type="${o.type || 'text'}" value="${esc(v)}" ${at}>`;
  return `<div class="field ${o.wide ? 'wide' : ''}"><label for="${id}">${esc(label)}${o.required === false && !/data-input|search/.test((o.attrs || '') + o.type) ? ' <small>(optional)</small>' : ''}</label>${input}${o.hint ? `<small>${esc(o.hint)}</small>` : ''}</div>`;
};
/* Signing up: at home or at the front desk */
const personFields = pass => `${field('first_name', 'First name')}${field('last_name', 'Last name')}${field('ssn', 'SSN', { hint: '14 digits. This is a university project, so make one up.', attrs: 'inputmode="numeric" maxlength="14"' })}${field('dob', 'Birth date', { type: 'date', attrs: `max="${today()}"` })}${field('sex', 'Sex', { options: [['F', 'Female'], ['M', 'Male']], blank: 'Choose' })}${field('phone', 'Phone', { type: 'tel' })}${field('email', 'Email', { type: 'email', required: false, wide: true })}${field('username', 'Username', { attrs: 'autocomplete="username" minlength="3" autocapitalize="none"' })}${field('password', pass, { type: 'password', attrs: 'autocomplete="new-password" minlength="8"', hint: 'At least 8 characters' })}`;
const formData = f => Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 4200);
}
/* When onSubmit fails, the reason is shown inside the dialog and nothing is saved. */
function openDialog(title, body, submit, onSubmit, after) {
  const d = $('#dlg');
  d.innerHTML = `<form novalidate><header><h2 id="dlg-title">${esc(title)}</h2><button type="button" class="icon-btn" data-act="closeDialog" aria-label="Close">${icon('close')}</button></header><div class="dlg-body">${body}</div><p class="err" role="alert"></p><footer><button type="button" class="btn ghost" data-act="closeDialog">${submit ? 'Go back' : 'Close'}</button>${submit ? `<button class="btn primary">${esc(submit)}</button>` : ''}</footer></form>`;
  $('form', d).onsubmit = e => { e.preventDefault(); if (submit) submitForm(e.target, onSubmit, () => { d.close(); render(); }); };
  if (!d.open) d.showModal();
  if (after) after(d);
}
async function submitForm(form, fn, done) {
  if (form.dataset.busy) return;
  const err = $('.err', form); err.textContent = '';
  $$('[aria-invalid]', form).forEach(x => x.removeAttribute('aria-invalid'));
  const bad = $$('input,select,textarea', form).find(x => !x.checkValidity());
  if (bad) {
    bad.setAttribute('aria-invalid', 'true'); bad.focus();
    const l = form.querySelector(`label[for="${bad.id}"]`);
    err.textContent = `${l ? l.firstChild.textContent.trim() : 'This field'}: ${bad.validity.valueMissing ? 'please fill this in.' : bad.validationMessage}`;
    return;
  }
  form.dataset.busy = '1'; form.setAttribute('aria-busy', 'true');
  try { const msg = await fn(formData(form), form); await done(); if (msg) toast(msg); }
  catch (e) { err.textContent = e.message; }
  finally { delete form.dataset.busy; form.removeAttribute('aria-busy'); }
}
const confirmDialog = (title, text, yes, fn) => openDialog(title, `<p>${esc(text)}</p>`, yes, fn);
