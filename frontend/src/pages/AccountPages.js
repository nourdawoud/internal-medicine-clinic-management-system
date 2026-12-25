/* Sign in and create an account. */
const authShell = (title, body, side) => `<main id="main" class="auth" tabindex="-1"><a class="brand" href="#">${SITE}</a><div class="auth-in"><section><h1>${title}</h1>${body}</section>${side}</div></main>`;
const bookingNote = () => { const v = pending() && visitNow(); return v ? `<p class="note wide">You picked Dr ${esc(v.doctor)}, ${fmtWhen(v.start)}. Sign in or create an account to confirm it. <a href="#/signin">Sign in without booking</a></p>` : ''; };
const signinPage = () => authShell('Sign in', `<form id="signin" novalidate>${bookingNote()}${field('username', 'Email or username', { attrs: 'autocomplete="username" autocapitalize="none"' })}${field('password', 'Password', { type: 'password', attrs: 'autocomplete="current-password"' })}<p class="err" role="alert"></p>${cta('Sign in', 'type="submit"')}</form><p>New here? <a href="#/register${pending() ? '/visit' : ''}">Create an account</a></p>`,
  '');
const registerPage = () => authShell('Create your account', `<form id="register" novalidate class="grid">${bookingNote() || '<p class="note wide">You become a patient when you book your first visit.</p>'}
  ${personFields('Password')}<p class="err wide" role="alert"></p>${cta('Create account', 'type="submit"')}</form><p>Already have an account? <a href="#/signin${pending() ? '/visit' : ''}">Sign in</a></p>`, '');

/* Opens the account, then returns to the visit that was chosen before signing in. */
function startSession(user) {
  ME = user; CO.info = CO.visit = CO.insurer = null; let to = '#/app';
  if (pending()) { if (['user', 'patient'].includes(user.role)) to = '#/checkout'; else { pending(null); toast('Employees book through the front desk.'); } }
  if (location.hash === to) return render(); location.hash = to;
}
