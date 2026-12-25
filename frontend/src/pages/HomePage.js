/* The public home page. */
let DATA = null; // doctors, buildings and insurance companies from the server
const doctors = () => DATA.doctors, locations = () => DATA.locations;
const H = { spec: '', text: '', organ: null, clinic: null, taps: [], bpm: 68 };
/* Each specialty is a place in the body */
const ORGANS = {
  lungs: ['Lungs', 'Pulmonology', 'Cough, asthma, short breath'], heart: ['Heart', 'Cardiology', 'Blood pressure, chest pain, rhythm'], stomach: ['Stomach and liver', 'Gastroenterology', 'Stomach pain, reflux, liver'],
  joints: ['Joints', 'Rheumatology', 'Joint pain, arthritis, lupus'], pancreas: ['Pancreas', 'Endocrinology', 'Diabetes, thyroid, hormones'], kidneys: ['Kidneys', 'Nephrology', 'Kidney disease, salts, swelling']
};
const organDocs = o => doctors().filter(d => d.specialty === ORGANS[o][1]);
const organOf = spec => Object.keys(ORGANS).find(o => ORGANS[o][1] === spec);
async function loadHome() { DATA = await api('/home'); if (H.organ && !organDocs(H.organ).length) H.organ = null; if (H.organ && P.doc) await loadSlots(); }

const topbar = () => `
<header class="top"><a class="brand" href="#">${SITE}</a>
  <button class="icon-btn menu-btn" data-act="toggleMenu" aria-expanded="false" aria-controls="topnav" aria-label="Menu">${icon('menu')}</button>
  <nav id="topnav" aria-label="Main"><button data-act="allDoctors">Doctors</button><a href="#/find-us">Where to find us</a><a href="#pulse">Your pulse</a><a href="#contact">Contact</a>${me() ? '<a class="pill" href="#/app">My account</a>' : '<a class="pill" href="#/signin">Sign in</a>'}</nav></header>`;
const soonest = () => doctors().filter(d => d.next_free).sort((a, b) => a.next_free < b.next_free ? -1 : 1).slice(0, 5);
function homePage() {
  return `${topbar()}
<main id="main" tabindex="-1">
<section class="hero ${H.organ ? 'open' : ''}" data-scene="hero" aria-label="Find a doctor by body part">
  <div class="hero-copy"><h1>Where does<br>it hurt?</h1><p class="has3d">Touch the body to see the doctors for that part.</p><p class="no3d-only">Choose a part to see its doctors.</p></div>
  <svg class="leads" aria-hidden="true">${Object.keys(ORGANS).map(o => `<path data-o="${o}"/><circle data-o="${o}" r="3.500"/>`).join('')}</svg>
  <ul class="labels" aria-label="Parts of the body">${Object.entries(ORGANS).filter(([o]) => organDocs(o).length).map(([o, [n, sp]]) => `<li><button data-act="organ" data-v="${o}"><b>${n}</b><span>${sp}</span></button></li>`).join('')}</ul>
  <div id="organ" aria-live="polite">${organPanel()}</div>
</section>

<section class="act" id="soon" data-scene="soon"><div class="act-in"><h2>Need someone soon?</h2><p>These doctors have the earliest free times. You can book up to ten days ahead.</p>
  <ul class="who-list soon">${soonest().map(d => `<li><button data-act="book" data-doc="${d.id}"><b>${fmtWhen(d.next_free)}</b><span>Dr ${esc(d.name)}, ${esc(d.specialty)}</span></button></li>`).join('')}</ul></div></section>

<section class="act pulse" id="pulse" data-scene="pulse"><div class="act-in"><h2>Give it your pulse</h2><p>Put two fingers on your wrist. Tap the button each time you feel a beat, and the heart will copy you.</p>
  <div class="tapper"><button class="tap" data-act="tap">Tap</button><p class="bpm" role="status"><b id="bpm">${H.bpm}</b><span id="bpm-say">beats a minute, until you tap</span></p></div><small>For fun, not a medical test.</small></div></section>

<section class="end" id="contact" data-scene="end"><div class="end-in"><div><h2>Ask the front desk</h2><p>You do not need an account. We read every message.</p>
  <details><summary>How do I become a patient?</summary><p>Choose a doctor and a time, sign in, fill in your details and choose how to pay. You then have a patient number and your own health record.</p></details>
  <details><summary>What if I cannot come?</summary><p>Cancel at least 2 hours before the visit and you get your money back. After that, the payment is not returned.</p></details>
  <details><summary>How can I pay?</summary><p>By card, in cash at the front desk, or through your insurance company. A visit costs ${money(DATA.fee)}.</p></details>
  <details><summary>When do doctors see patients?</summary><p>Each doctor has their own days and hours. The calendar shows only the times that are really free.</p></details>
  <details><summary>Who can read my health record?</summary><p>You, your doctors and the nurses. The front desk sees only your name, email and phone number.</p></details></div>
  <form class="glass" id="contact-form" novalidate>${field('visitor_name', 'Your name', { attrs: 'autocomplete="name"' })}${field('email', 'Email', { type: 'email', attrs: 'autocomplete="email"' })}${field('phone', 'Phone', { required: false, type: 'tel' })}${field('subject', 'Subject')}${field('message', 'Message', { type: 'textarea', wide: true })}<p class="err" role="alert"></p>${cta('Send message', 'type="submit"')}</form></div>
<footer class="foot"><p>${SITE}, 12 Nabda Street, Cairo. <a href="#/find-us">Where to find us</a><br><small>A university database project. Please use made-up details, not your real ID or card.</small></p><p>Body model made from <a href="https://lifesciencedb.jp/bp3d/" rel="noopener" target="_blank">BodyParts3D</a>, © 2008 Life Science Integrated Database Center, licensed under <a href="https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en" rel="noopener" target="_blank">CC BY-SA 2.1 Japan</a>. Simplified for this site.</p></footer></section>
</main>`;
}
