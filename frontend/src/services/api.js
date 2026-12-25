/* One place that talks to the Java backend, and the signed-in user. */
/* Every request to the Java backend goes through here. With a body it is a POST, without one a GET. */
async function api(path, body) {
  let r, data = null; const form = body instanceof FormData;
  try {
    r = await fetch('/api' + path, body === undefined ? { credentials: 'same-origin' } : { method: 'POST', credentials: 'same-origin', headers: { 'X-Clinic': '1', ...(form ? {} : { 'Content-Type': 'application/json' }) }, body: form ? body : JSON.stringify(body) });
  } catch { throw Error('The hospital server cannot be reached. Check your connection and try again.'); }
  const text = await r.text();
  try { data = text ? JSON.parse(text) : null; } catch { }
  if (r.ok) return data;
  if (r.status === 401 && ME) { ME = null; location.hash = location.hash.startsWith('#/checkout') ? '#/signin/visit' : '#/signin'; }
  throw Error((r.status < 500 || r.status === 502) && data && data.message === undefined && data.error && !data.path ? data.error : 'The server had a problem. Try again in a moment.');
}
/* ---------- Signed-in user, as the server reports it ---------- */
let ME = null;
const me = () => ME;
const ROLE_NAME = { user: 'User', patient: 'Patient', doctor: 'Doctor', nurse: 'Nurse', receptionist: 'Receptionist', officer: 'Insurance officer', admin: 'Administrator' };
