/* Compares the three descriptions of the database: the ERD, the relational mapping and the SQL files the backend runs.
     node tests/design.mjs           lists every difference
     node tests/design.mjs --write   also writes docs/traceability-matrix.md */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = p => fileURLToPath(new URL(`../${p}`, import.meta.url));
const read = p => readFileSync(file(p), 'utf8');
const SQL_FILES = { base: 'backend/database/internal_medicine_schema_final.sql', website: 'backend/database/website_additions.sql', migration: 'backend/src/main/resources/db/procedure_migration.sql' };
export const MATRIX = 'docs/traceability-matrix.md';

/* ---------- SQL ---------- */
export function readSql() {
  const tables = {}, col = (t, c) => tables[t].columns.find(x => x.name === c);
  const fk = (t, m, line, from) => { m[2].split(',').map(x => x.trim()).forEach((c, i) => tables[t].fks.push({ name: m[1], column: c, table: m[3], ref: m[4].split(',')[i].trim(), composite: m[2].includes(','), onDelete: line.match(/ON DELETE (CASCADE|SET NULL)/)?.[1] ?? 'refuse', from })); };
  const FK = /CONSTRAINT (\w+) FOREIGN KEY \(([^)]+)\) REFERENCES (\w+) \(([^)]+)\)/;
  const column = (t, s, from) => { const m = s.match(/^(\w+) ([A-Z]+(?:\([\d,]+\))?)/); tables[t].columns.push({ name: m[1], type: m[2], required: /NOT NULL|PRIMARY KEY/.test(s), pk: /PRIMARY KEY/.test(s), unique: false, from }); };
  for (const [from, path] of Object.entries(SQL_FILES)) {
    const text = read(path).replace(/^--.*$/gm, '');
    for (const [, t, body] of text.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?(\w+) \(\n([\s\S]*?)\n\) ENGINE/g)) {
      tables[t] = { from, columns: [], fks: [], uniques: [] };
      for (const raw of body.split('\n')) {
        const s = raw.trim().replace(/,$/, ''); let m;
        if ((m = s.match(/^PRIMARY KEY \(([^)]+)\)/))) for (const c of m[1].split(',')) col(t, c.trim()).pk = true;
        else if ((m = s.match(/^CONSTRAINT \w+ UNIQUE \(([^)]+)\)/))) { tables[t].uniques.push(m[1]); if (!m[1].includes(',')) col(t, m[1]).unique = true; }
        else if ((m = s.match(FK))) fk(t, m, s, from);
        else if (!/^(CONSTRAINT|KEY)\b/.test(s)) column(t, s, from);
      }
    }
    for (const [, t, body] of text.matchAll(/ALTER TABLE (\w+) ([^;]+);/g)) {
      for (const m of body.matchAll(/DROP FOREIGN KEY (\w+)/g)) tables[t].fks = tables[t].fks.filter(f => f.name !== m[1]);
      for (const m of body.matchAll(/ADD COLUMN ([^,]+)/g)) if (!col(t, m[1].trim().split(' ')[0])) column(t, m[1].trim(), from); // the migration repeats some of them for older databases
      for (const m of body.matchAll(new RegExp(`ADD ${FK.source}[^,;]*`, 'g'))) if (!tables[t].fks.some(f => f.name === m[1])) fk(t, m, m[0], from);
    }
  }
  return tables;
}

/* ---------- drawio ---------- */
const attr = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
const clean = v => (v ?? '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/\s*\*$/, '').trim();
function cells(path) {
  return [...read(path).matchAll(/<mxCell ([^>]*?)(?:\/>|>([\s\S]*?)<\/mxCell>)/g)].map(([, tag, body]) => {
    const g = body?.match(/<mxGeometry ([^>]*)/)?.[1] ?? '', n = k => Number(attr(g, k) ?? 0);
    return { id: attr(tag, 'id'), text: clean(attr(tag, 'value')), style: attr(tag, 'style') ?? '', edge: attr(tag, 'edge') === '1', vertex: attr(tag, 'vertex') === '1', source: attr(tag, 'source'), target: attr(tag, 'target'), x: n('x'), y: n('y') };
  });
}

export function readErd() {
  const all = cells('internal_medicine_ERD.drawio'), by = Object.fromEntries(all.map(c => [c.id, c])), near = {};
  for (const e of all.filter(c => c.edge)) { (near[e.source] ??= []).push(by[e.target]); (near[e.target] ??= []).push(by[e.source]); }
  const kind = c => !c.vertex ? '' : /^text;/.test(c.style) ? 'text' : /rhombus/.test(c.style) ? 'relationship' : /llipse/.test(c.style) ? (['o', 'd'].includes(c.text) ? 'isa' : 'attribute') : 'entity';
  const attributes = (c, seen = new Set([c.id])) => (near[c.id] ?? []).filter(a => kind(a) === 'attribute' && !seen.has(a.id)).flatMap(a => { seen.add(a.id); return [a.text, ...attributes(a, seen)]; });
  const erd = { entities: {}, relationships: {}, isa: [] };
  for (const c of all) {
    if (kind(c) === 'entity') erd.entities[c.text] = attributes(c);
    if (kind(c) === 'relationship') erd.relationships[c.text] = { between: [...new Set((near[c.id] ?? []).filter(e => kind(e) === 'entity').map(e => e.text))], attributes: attributes(c) };
    if (kind(c) === 'isa') { const [parent, , ...children] = near[c.id].map(e => e.text); erd.isa.push({ parent, children, kind: c.text === 'd' ? 'disjoint' : 'overlapping' }); }
  }
  return erd;
}

export function readMapping() {
  const all = cells('internal_medicine_mapping.drawio'), relations = {}, owner = {}, notes = [];
  let now;
  for (const c of all.filter(c => c.vertex && !/^ellipse/.test(c.style)).sort((a, b) => a.y - b.y || a.x - b.x)) {
    if (/^text;/.test(c.style)) { notes.push(c.text); continue; }
    if (/^[A-Z_]+$/.test(c.text)) { now = c.text.toLowerCase(); relations[now] = []; continue; }
    const [, name, flags = ''] = c.text.match(/^(\w+)\s*(?:\(([^)]*)\))?/), f = flags.split(',').map(x => x.trim());
    relations[now].push({ name, pk: f.includes('PK'), fk: f.includes('FK'), unique: f.includes('UK'), optional: f.some(x => /^NULL/.test(x)) });
    owner[c.id] = `${now}.${name}`;
  }
  const isa = new Set(all.filter(c => /^ellipse/.test(c.style)).map(c => c.id)), arrows = [], subtypes = [];
  for (const e of all.filter(c => c.edge)) {
    if (isa.has(e.source)) subtypes.push(owner[e.target]);
    else if (!isa.has(e.target)) arrows.push(`${owner[e.source]} -> ${owner[e.target]}`);
  }
  return { relations, arrows, subtypes, notes };
}

/* ---------- how each table comes from the ERD ---------- */
/** from: the ERD element that becomes this table. fk: the relationship behind each foreign key. as: columns with another name in the ERD. */
const E = (entity, fk = {}, as = {}) => ({ rule: 'Entity', from: entity, fk, as });
const S = (entity, parent, fk = {}) => ({ rule: `Subtype of ${parent}`, from: entity, fk, as: {} });
const W = (entity, rel, key) => ({ rule: 'Weak entity', from: entity, fk: { [key]: rel }, as: {} });
const M = (entity, attribute, key, column) => ({ rule: 'Multivalued attribute', from: `${entity}.${attribute}`, fk: {}, as: { [column]: `${entity}.${attribute}` }, owner: key });
const R = (rel, fk) => ({ rule: 'Relationship with attributes', from: rel, fk, as: {} });
export const DESIGN = {
  person: E('PERSON'), person_phone: M('PERSON', 'phone', 'ssn', 'phone'), user_account: E('USER_ACCOUNT', { ssn: 'HAS_ACCOUNT' }),
  patient: S('PATIENT', 'PERSON'), patient_emergency_contact: W('PATIENT_EMERGENCY_CONTACT', 'HAS_CONTACT', 'patient_ssn'),
  doctor: { ...S('DOCTOR', 'PERSON', { dept_id: 'WORKS_IN', room_id: 'SEES_IN' }), as: { dept_start_date: 'WORKS_IN.start_date' } },
  doctor_availability: W('DOCTOR_AVAILABILITY', 'HAS_HOURS', 'doctor_ssn'),
  staff: S('STAFF', 'PERSON', { location_id: 'BASED_AT' }), nurse: S('NURSE', 'STAFF'), receptionist: S('RECEPTIONIST', 'STAFF'), admin: S('ADMIN', 'STAFF'),
  insurance_officer: S('INSURANCE_OFFICER', 'PERSON', { company_id: 'WORKS_FOR' }),
  department: E('DEPARTMENT'), department_chair: R('CHAIRED_BY', { dept_id: 'CHAIRED_BY', doctor_ssn: 'CHAIRED_BY' }),
  department_location: E('DEPARTMENT_LOCATION', { dept_id: 'HAS_LOCATION' }), location_phone: M('DEPARTMENT_LOCATION', 'other_phone', 'location_id', 'phone'), room: E('ROOM', { location_id: 'CONTAINS_ROOM' }),
  treatment_relationship: E('TREATMENT_RELATIONSHIP', { patient_ssn: 'RECEIVES_CARE', doctor_ssn: 'TREATS' }), admission: E('ADMISSION', { patient_ssn: 'ADMITTED', admitting_doctor_ssn: 'ADMITS' }),
  admission_admin_review: R('ADMIN_REVIEW', { admission_id: 'ADMIN_REVIEW', admin_ssn: 'ADMIN_REVIEW' }), vital_sign: E('VITAL_SIGN', { patient_ssn: 'MEASURED_ON', nurse_ssn: 'RECORDS' }),
  uploaded_file: E('UPLOADED_FILE', { patient_ssn: 'OWNS_FILE', uploaded_by: 'UPLOADS' }),
  file_content: { rule: 'Attribute kept in its own table', from: 'UPLOADED_FILE.content', fk: {}, as: { content: 'UPLOADED_FILE.content' }, owner: 'file_id' },
  record_access: E('RECORD_ACCESS', { user_id: 'BY_USER', patient_ssn: 'ABOUT', file_id: 'ON_FILE' }),
  prescription: E('PRESCRIPTION', { treatment_id: 'PRESCRIBED_IN', admission_id: 'DURING', appointment_id: 'WRITTEN_AT' }), prescription_item: E('PRESCRIPTION_ITEM', { prescription_id: 'CONTAINS', medication_id: 'REFERS_TO' }), medication: E('MEDICATION'),
  insurance_company: E('INSURANCE_COMPANY'), insurance_company_phone: M('INSURANCE_COMPANY', 'phone', 'company_id', 'phone'), insurance_policy: E('INSURANCE_POLICY', { company_id: 'ISSUES', patient_ssn: 'COVERS' }),
  prescription_approval: E('PRESCRIPTION_APPROVAL', { prescription_id: 'REVIEWS', policy_id: 'UNDER_POLICY', decided_by: 'DECIDES' }), admission_approval: E('ADMISSION_APPROVAL', { admission_id: 'REVIEWS_STAY', policy_id: 'STAY_POLICY', decided_by: 'DECIDES_STAY' }),
  appointment: E('APPOINTMENT', { patient_ssn: 'BOOKS', doctor_ssn: 'ATTENDS', location_id: 'HELD_AT' }), appointment_cancellation: R('CANCELS', { appointment_id: 'CANCELS', cancelled_by: 'CANCELS' }),
  room_reservation: E('ROOM_RESERVATION', { room_id: 'RESERVES', appointment_id: 'FOR_VISIT', admission_id: 'FOR_STAY' }),
  payment: E('PAYMENT', { appointment_id: 'PAYS_FOR', admission_id: 'PAYS_STAY' }), cash_payment: S('CASH_PAYMENT', 'PAYMENT', { received_by_ssn: 'COLLECTS' }), card_payment: S('CARD_PAYMENT', 'PAYMENT'), wallet_payment: S('WALLET_PAYMENT', 'PAYMENT'),
  insurance_payment: S('INSURANCE_PAYMENT', 'PAYMENT', { policy_id: 'CLAIMS_ON' }), refund: E('REFUND', { payment_id: 'REFUNDS' }), contact_request: E('CONTACT_REQUEST', { handled_by_ssn: 'HANDLES' })
};
const COMPOSED = ['PERSON.name']; // drawn as first_name and last_name

/** Where a column is in the ERD, or null. */
function source(erd, t, c) {
  const d = DESIGN[t];
  if (d.fk[c.name]) return `${d.fk[c.name]}`;
  if (d.as[c.name]) return d.as[c.name];
  if (d.owner === c.name) return `key of ${d.from.split('.')[0]}`;
  if (d.rule.startsWith('Subtype') && c.pk) return `key of ${d.rule.slice(11)}`;
  const list = d.rule.startsWith('Relationship') ? erd.relationships[d.from]?.attributes : erd.entities[d.from];
  return list?.includes(c.name) ? `${d.from}.${c.name}` : null;
}

export function compare() {
  const sql = readSql(), erd = readErd(), map = readMapping(), bad = [], used = new Set(), rels = new Set();
  const same = (what, a, b) => { for (const x of a) if (!b.includes(x)) bad.push(`${what}: ${x} is missing`); for (const x of b) if (!a.includes(x)) bad.push(`${what}: ${x} is extra`); };
  same('Mapping tables', Object.keys(sql), Object.keys(map.relations));
  same('Design rules', Object.keys(sql), Object.keys(DESIGN));
  const rows = [];
  for (const [t, table] of Object.entries(sql)) {
    if (!DESIGN[t]) continue;
    const d = DESIGN[t], drawn = map.relations[t] ?? [];
    same(`Mapping columns of ${t}`, table.columns.map(c => c.name), drawn.map(c => c.name));
    if (d.rule === 'Entity' || d.rule === 'Weak entity' || d.rule.startsWith('Subtype')) { if (!erd.entities[d.from]) bad.push(`ERD: entity ${d.from} is missing`); used.add(d.from); }
    if (d.rule.startsWith('Subtype') && !erd.isa.some(i => i.parent === d.rule.slice(11) && i.children.includes(d.from))) bad.push(`ERD: ${d.from} is not drawn as a kind of ${d.rule.slice(11)}`);
    for (const c of table.columns) {
      const m = drawn.find(x => x.name === c.name), fks = table.fks.filter(f => f.column === c.name), from = source(erd, t, c);
      if (!from) bad.push(`ERD: ${t}.${c.name} has no attribute or relationship`); else used.add(from);
      if (d.fk[c.name]) rels.add(d.fk[c.name]);
      if (m) for (const [flag, want] of [['pk', c.pk], ['fk', fks.length > 0], ['unique', c.unique], ['optional', !c.required]]) if (m[flag] !== want) bad.push(`Mapping: ${t}.${c.name} should ${want ? '' : 'not '}be marked ${flag}`);
      rows.push({ t, c, fks, from });
    }
    for (const f of table.fks) {
      const rel = d.fk[f.column], ends = rel && erd.relationships[rel]?.between, want = DESIGN[f.table].from;
      if (rel && !ends) bad.push(`ERD: relationship ${rel} is missing`);
      if (ends && !ends.includes(want)) bad.push(`ERD: ${rel} should connect to ${want} because ${t}.${f.column} references ${f.table}`);
      const arrow = `${t}.${f.column} -> ${f.table}.${f.ref}`, sub = d.rule.startsWith('Subtype') && f.column === table.columns.find(c => c.pk).name;
      if (!map.arrows.includes(arrow) && !(sub && map.subtypes.includes(`${t}.${f.column}`)) && !(f.composite && map.notes.some(n => n.startsWith('Composite FK')))) bad.push(`Mapping: no arrow for ${arrow}`);
    }
    for (const u of table.uniques.filter(u => u.includes(','))) if (!map.notes.some(n => n.includes(`UNIQUE (${u})`))) bad.push(`Mapping: UNIQUE (${u}) of ${t} is not written`);
  }
  const fks = Object.entries(sql).flatMap(([t, x]) => x.fks.map(f => `${t}.${f.column} -> ${f.table}.${f.ref}`));
  for (const a of map.arrows) if (!fks.includes(a)) bad.push(`Mapping: the arrow ${a} is not a foreign key`);
  for (const [e, list] of Object.entries(erd.entities)) { if (!used.has(e)) bad.push(`ERD: entity ${e} has no table`); for (const a of list) if (!used.has(`${e}.${a}`) && !COMPOSED.includes(`${e}.${a}`)) bad.push(`ERD: ${e}.${a} has no column`); }
  for (const [r, x] of Object.entries(erd.relationships)) { if (!rels.has(r)) bad.push(`ERD: relationship ${r} has no foreign key`); for (const a of x.attributes) if (!used.has(`${r}.${a}`)) bad.push(`ERD: ${r}.${a} has no column`); }
  return { sql, erd, map, rows, bad };
}

export function matrix({ sql, erd, map, rows }) {
  const FROM = { base: 'main schema', website: 'website additions', migration: 'startup migration' }, out = [], nFk = new Set(Object.values(sql).flatMap(t => t.fks.map(f => f.name))).size;
  out.push('# Traceability matrix: ERD, mapping and SQL', '', '> Written by `node tests/design.mjs --write`. Do not edit by hand: `tests/design.test.mjs` fails when this file, the diagrams or the SQL no longer agree.', '',
    '| Compared | Count |', '|---|---|', `| ERD entities | ${Object.keys(erd.entities).length} |`, `| ERD relationships | ${Object.keys(erd.relationships).length} |`, `| Mapping relations | ${Object.keys(map.relations).length} |`, `| SQL tables | ${Object.keys(sql).length} |`, `| SQL columns | ${rows.length} |`, `| SQL foreign keys | ${nFk} |`, '',
    '**Why the ERD has fewer entities than the SQL has tables.** Seven tables do not come from an entity, and that is how ER-to-relational mapping works: three come from multivalued attributes, three from relationships that have their own attributes, and one from an attribute that is kept apart because it is large.', '',
    '| SQL table | Comes from |', '|---|---|', ...Object.entries(DESIGN).filter(([, d]) => !['Entity', 'Weak entity'].includes(d.rule) && !d.rule.startsWith('Subtype')).map(([t, d]) => `| \`${t}\` | ${d.rule}: ${d.from} |`), '',
    '## 1. Tables', '', '| SQL table | ERD element | Mapping rule | Mapping relation | Created in |', '|---|---|---|---|---|');
  for (const [t, d] of Object.entries(DESIGN)) out.push(`| \`${t}\` | ${d.from} | ${d.rule} | ${t.toUpperCase()} | ${FROM[sql[t].from]} |`);
  out.push('', '## 2. Foreign keys and relationships', '', 'When the parent row is deleted, *refuse* means that MySQL blocks the deletion while a child row exists.', '', '| Foreign key | References | ERD relationship | Required | Parent deleted |', '|---|---|---|---|---|');
  for (const { t, c, fks } of rows) for (const f of fks) out.push(`| \`${t}.${c.name}\` | \`${f.table}.${f.ref}\`${f.composite ? ' (composite)' : ''} | ${DESIGN[t].fk[c.name] ?? (DESIGN[t].rule.startsWith('Subtype') ? `is a kind of ${DESIGN[t].rule.slice(11)}` : DESIGN[t].from)} | ${c.required ? 'yes' : 'no'} | ${f.onDelete.toLowerCase()} |`);
  out.push('', '## 3. Columns', '');
  for (const t of Object.keys(DESIGN)) {
    out.push(`### ${t}`, '', '| Column | Type | Key | Empty allowed | ERD element |', '|---|---|---|---|---|');
    for (const { c, fks, from } of rows.filter(r => r.t === t)) out.push(`| \`${c.name}\`${c.from !== sql[t].from ? ' (website addition)' : ''} | ${c.type} | ${[c.pk && 'PK', fks.length && 'FK', c.unique && 'UNIQUE'].filter(Boolean).join(', ')} | ${c.required ? '' : 'yes'} | ${from} |`);
    for (const u of sql[t].uniques.filter(u => u.includes(','))) out.push('', `UNIQUE (${u})`);
    out.push('');
  }
  return out.join('\n').trimEnd() + '\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = compare();
  console.log(r.bad.length ? r.bad.join('\n') : `ERD, mapping and SQL agree: ${Object.keys(r.sql).length} tables, ${r.rows.length} columns.`);
  if (process.argv.includes('--write')) { writeFileSync(file(MATRIX), matrix(r)); console.log(`Wrote ${MATRIX}`); }
  process.exitCode = r.bad.length ? 1 : 0;
}
