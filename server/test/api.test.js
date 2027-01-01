import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../db.js';
import { parseWorkbook, buildWorkbook } from '../workbook.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const seed = fs.readFileSync(path.join(ROOT, 'data', 'library-seed.xlsx'));

async function fresh() {
  const store = openDb(':memory:');
  store.importData(await parseWorkbook(seed));
  for (let i = 1; i <= 5; i++) store.createAthlete({ id: `A0${i}`, name: `Test Athlete ${i}` });
  return store;
}

test('library seed imports all skills and combos', async () => {
  const s = await fresh();
  const snap = s.snapshot();
  assert.equal(snap.skills.length, 240);
  assert.equal(snap.athletes.length, 5);
  assert.deepEqual(snap.combos.map((c) => c.id), ['C001', 'C002']);
  assert.deepEqual(snap.combos[0].checkpoints, ['S201']);
  assert.equal(snap.combos[1].kind, 'routine');
  assert.deepEqual([...new Set(snap.skills.map((x) => x.category))].sort(), ['Manipulation', 'Multiples', 'Power']);
});

test('assigning a checkpoint auto-suggests its combo; dismissals persist per athlete', async () => {
  const s = await fresh();
  let w = s.saveWorkout('A01', { skill_ids: ['S199', 'S201'] });
  assert.deepEqual(w.combos, [{ id: 'C001', source: 'suggested' }]);
  w = s.saveWorkout('A01', { skill_ids: ['S199', 'S201'], dismissed_ids: ['C001'] });
  assert.deepEqual(w.combos, []);
  assert.deepEqual(w.dismissed_ids, ['C001']);
  // other athletes unaffected
  assert.deepEqual(s.saveWorkout('A02', { skill_ids: ['S201'] }).combos.map((c) => c.id), ['C001']);
  // standalone routine can be assigned manually
  w = s.saveWorkout('A03', { skill_ids: [], combo_ids: ['C002'] });
  assert.deepEqual(w.combos, [{ id: 'C002', source: 'manual' }]);
});

test('add mode merges with existing workout', async () => {
  const s = await fresh();
  s.saveWorkout('A01', { skill_ids: ['S001'] });
  const w = s.saveWorkout('A01', { skill_ids: ['S002'], mode: 'add' });
  assert.deepEqual(w.skill_ids.sort(), ['S001', 'S002']);
});

test('progress is saved and removed', async () => {
  const s = await fresh();
  s.saveWorkout('A01', { skill_ids: ['S001'] });
  assert.equal(s.setProgress('A01', 'skill', 'S001', true).progress.length, 1);
  assert.equal(s.setProgress('A01', 'skill', 'S001', false).progress.length, 0);
});

test('skill CRUD, reorder and new IDs', async () => {
  const s = await fresh();
  const n = s.createSkill({ category: 'Power', subcategory: 'Push-ups', family: 'Push-up', name: 'Clap push-up', prerequisites: 'S001, S002' });
  assert.equal(n.id, 'S241');
  assert.deepEqual(n.prerequisites, ['S001', 'S002']);
  assert.equal(n.sequence, 3);
  s.reorderSkills(['S241', 'S5000']);
  assert.equal(s.getSkill('S241').sequence, 1);
  s.updateSkill('S241', { video_url: 'https://youtu.be/x' });
  assert.equal(s.getSkill('S241').video_url, 'https://youtu.be/x');
  // Deleting from a section keeps the skill and its video in the main library…
  s.saveWorkout('A05', { skill_ids: ['S241'], combo_ids: [] });
  assert.ok(s.deleteSkill('S241'));
  assert.equal(s.getSkill('S241').family, 'Kept in main library');
  assert.equal(s.getSkill('S241').category, 'Power');
  assert.equal(s.getSkill('S241').video_url, 'https://youtu.be/x');
  assert.ok(!s.snapshot().skillUse.S241);
  // …and deleting it from there removes it for good.
  assert.ok(s.deleteSkill('S241'));
  assert.ok(!s.getSkill('S241'));
  assert.equal(s.deleteSkill('S241'), false);
});

test('export → import round-trip keeps everything', async () => {
  const a = await fresh();
  a.saveWorkout('A05', { skill_ids: ['S201', 'S010'], combo_ids: ['C002'] });
  a.setProgress('A05', 'skill', 'S010', true);
  a.createTemplate({ name: 'Rec level 1', skill_ids: ['S001', 'S002'] });
  const buf = await buildWorkbook(a);
  const b = openDb(':memory:');
  const counts = b.importData(await parseWorkbook(buf), { replace: true });
  assert.equal(counts.skills, 240);
  assert.equal(counts.templates, 1);
  const w = b.getWorkout('A05');
  assert.deepEqual(w.skill_ids.sort(), ['S010', 'S201']);
  assert.deepEqual(w.combos.map((c) => c.id).sort(), ['C001', 'C002']);
  assert.equal(w.progress.length, 1);
});

const original = path.join(ROOT, 'data', 'seed.xlsx');
test('original Ropeworks workbook (if present locally) imports roster too', { skip: !fs.existsSync(original) }, async () => {
  const d = await parseWorkbook(fs.readFileSync(original));
  assert.equal(d.skills.length, 240);
  assert.equal(d.athletes.length, 49);
  assert.equal(d.combos.length, 2);
});

test('API requires the coach password', async () => {
  const { createApp } = await import('../index.js');
  const app = await createApp({ dbFile: ':memory:', seedFile: path.join(ROOT, 'data', 'library-seed.xlsx') });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (u, body, cookie) => fetch(base + u, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
  try {
    assert.deepEqual(await (await fetch(base + '/api/auth')).json(), { hasPassword: false, authed: false });
    assert.equal((await fetch(base + '/api/state')).status, 401);
    assert.equal((await fetch(base + '/api/export.xlsx')).status, 401);
    assert.equal((await post('/api/auth/setup', { password: '123' })).status, 400);
    const setup = await post('/api/auth/setup', { password: 'test-pass-1' });
    assert.equal(setup.status, 200);
    const cookie = setup.headers.get('set-cookie').split(';')[0];
    assert.equal((await fetch(base + '/api/state', { headers: { cookie } })).status, 200);
    assert.equal((await post('/api/auth/setup', { password: 'another1' })).status, 409);
    assert.equal((await post('/api/auth/login', { password: 'wrong' })).status, 401);
    const login = await post('/api/auth/login', { password: 'test-pass-1' });
    assert.equal(login.status, 200);
    await post('/api/auth/logout', {}, cookie);
    assert.equal((await fetch(base + '/api/state', { headers: { cookie } })).status, 401);
  } finally { server.close(); }
});

test('"Try" steps link to the family they lead to', async () => {
  const s = await fresh();
  assert.equal(s.getSkill('S004').leads_to, 'Basic bounce');
  assert.equal(s.getSkill('S008').leads_to, 'Double under');
  assert.equal(s.getSkill('S202').leads_to, ''); // "Try CC #1": no CC family
  s.updateSkill('S202', { leads_to: 'Spiderman' });
  assert.equal(s.getSkill('S202').leads_to, 'Spiderman');
  // round-trips through export/import
  const b = openDb(':memory:');
  b.importData(await parseWorkbook(await buildWorkbook(s)), { replace: true });
  assert.equal(b.getSkill('S202').leads_to, 'Spiderman');
  // importing a workbook without a "Leads to" column keeps links made in the app
  b.importData({ skills: [{ id: 'S202', category: 'Manipulation', subcategory: 'Arm Action/Crosses', family: 'Cross', name: 'Try CC #1' }] });
  assert.equal(b.getSkill('S202').leads_to, 'Spiderman');
});

test('re-importing an exported workbook does not duplicate templates', async () => {
  const s = await fresh();
  s.createTemplate({ name: 'Apples', skill_ids: ['S001'] });
  const buf = await buildWorkbook(s);
  s.importData(await parseWorkbook(buf));
  s.importData(await parseWorkbook(buf));
  assert.equal(s.snapshot().templates.filter((t) => t.name === 'Apples').length, 1);
});

test('a videos-only sheet (ID + Video URL) updates just the videos', async () => {
  const s = await fresh();
  s.updateSkill('S110', { teaching_notes: 'keep me' });
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Master Library');
  ws.addRow(['ID', 'Video URL']);
  ws.addRow(['S110', 'https://vimeo.com/120907342']);
  ws.addRow(['S111', 'https://vimeo.com/120907342?t=25']);
  ws.addRow(['S999', 'https://vimeo.com/1']); // unknown ID is ignored
  const counts = s.importData(await parseWorkbook(Buffer.from(await wb.xlsx.writeBuffer())));
  assert.equal(counts.skills, 2);
  const t = s.getSkill('S110');
  assert.equal(t.video_url, 'https://vimeo.com/120907342');
  assert.equal(t.teaching_notes, 'keep me');
  assert.equal(t.name, 'Toad');
  assert.equal(s.getSkill('S111').video_url, 'https://vimeo.com/120907342?t=25');
  assert.equal(s.snapshot().skills.length, 240);
});

test('a family is one progression across categories', async () => {
  const s = await fresh();
  const seq = (fam) => s.snapshot().skills.filter((x) => x.family.toLowerCase() === fam).sort((a, b) => a.sequence - b.sequence)
    .map((x) => `${x.sequence}:${x.id}`).join(' ');
  // 360 turn: Manipulation steps then the Multiples doubles/triples, numbered 1..6
  assert.equal(seq('360 turn'), '1:S016 2:S017 3:S018 4:S019 5:S020 6:S021');
  // renaming a step's family moves it to the end of that family
  s.updateSkill('S021', { family: 'Toad' });
  assert.equal(s.getSkill('S021').sequence, 8); // Toad has 7 steps (6 Leg Overs + 1 double)
  // new steps go to the end of the family, whatever their category
  assert.equal(s.createSkill({ category: 'Multiples', subcategory: 'Doubles', family: '360 turn', name: '360 double cross' }).sequence, 6);
});

test('new or renamed "Try …" steps link themselves', async () => {
  const s = await fresh();
  const n = s.createSkill({ category: 'Manipulation', subcategory: 'Starters', family: 'Basic bounce', name: 'Try Double Under' });
  assert.equal(n.leads_to, 'Double under');
  s.updateSkill('S001', { name: 'Try toad' });
  assert.equal(s.getSkill('S001').leads_to, 'Toad');
});

test('official required elements are stored, normalised and round-trip', async () => {
  const s = await fresh();
  s.updateSkill('S010', { required_elements: ['manipulation'] });
  s.updateSkill('S019', { required_elements: 'multiples; power' });
  assert.equal(s.getSkill('S010').required_elements, 'Manipulation');
  assert.equal(s.getSkill('S019').required_elements, 'Multiples, Power & Gymnastics');
  const b = openDb(':memory:');
  b.importData(await parseWorkbook(await buildWorkbook(s)), { replace: true });
  assert.equal(b.getSkill('S019').required_elements, 'Multiples, Power & Gymnastics');
});

test('combos and routines can be ready after other combos (chains)', async () => {
  const s = await fresh();
  const routine = s.createCombo({ name: 'Big routine', kind: 'routine', after_combos: ['C001'] });
  const finale = s.createCombo({ name: 'Finale', after_combos: [routine.id] });
  assert.deepEqual(s.getCombo(routine.id).after_combos, ['C001']);
  // S201 is C001's checkpoint → C001 suggested → routine → finale
  let w = s.saveWorkout('A01', { skill_ids: ['S201'] });
  assert.deepEqual(w.combos.map((c) => c.id).sort(), ['C001', routine.id, finale.id].sort());
  // dismissing the routine stops it (and what hangs off it only appears if the athlete has the routine)
  w = s.saveWorkout('A01', { skill_ids: ['S201'], dismissed_ids: [routine.id] });
  assert.deepEqual(w.combos.map((c) => c.id), ['C001']);
  // round-trips
  const b = openDb(':memory:');
  b.importData(await parseWorkbook(await buildWorkbook(s)), { replace: true });
  assert.deepEqual(b.getCombo(finale.id).after_combos, [routine.id]);
});

test('filming punch list fields on skills and combos', async () => {
  const s = await fresh();
  s.updateSkill('S110', { film_status: 'Filmed', film_assignee: 'Coach Sam', film_note: 'side view' });
  s.updateSkill('S111', { film_status: 'skip' });
  s.updateCombo('C001', { film_status: 'filmed', film_assignee: 'Jo' });
  assert.equal(s.getSkill('S110').film_status, 'filmed');
  assert.equal(s.getSkill('S111').film_status, 'skip');
  assert.equal(s.getCombo('C001').film_assignee, 'Jo');
  s.saveWorkout('A01', { skill_ids: ['S110'] });
  assert.equal(s.snapshot().skillUse.S110, 1);
  const b = openDb(':memory:');
  b.importData(await parseWorkbook(await buildWorkbook(s)), { replace: true });
  assert.equal(b.getSkill('S110').film_assignee, 'Coach Sam');
  assert.equal(b.getCombo('C001').film_status, 'filmed');
});

test('video board settings and per-athlete view style', async () => {
  const s = await fresh();
  assert.equal(s.getSettings().videoBoardAge, 13);
  assert.equal(s.setSettings({ videoBoardAge: 14 }).videoBoardAge, 14);
  s.updateAthlete('A01', { view_style: 'videos' });
  assert.equal(s.getAthlete('A01').view_style, 'videos');
  s.updateAthlete('A01', { view_style: 'nonsense' });
  assert.equal(s.getAthlete('A01').view_style, '');
});

test('a video can be marked as a how-to lesson, and other edits keep the mark', async () => {
  const s = await fresh();
  assert.equal(s.getSkill('S209').video_kind, '');
  s.updateSkill('S209', { video_kind: 'howto', video_url: 'https://vimeo.com/166971662' });
  assert.equal(s.getSkill('S209').video_kind, 'howto');
  s.updateSkill('S210', { video_kind: 'nonsense' });
  assert.equal(s.getSkill('S210').video_kind, '');
  s.updateSkill('S209', { name: 'EB' });
  assert.equal(s.getSkill('S209').video_kind, 'howto');
});

test('IJRU levels are stored apart from difficulty and tidied up', async () => {
  const s = await fresh();
  s.updateSkill('S209', { level: '1', ijru_level: 'Level 0.5', ijru_source: 'Encycropedia' });
  let k = s.getSkill('S209');
  assert.deepEqual([k.level, k.ijru_level, k.ijru_source], ['1', '0.5', 'Encycropedia']);
  s.updateSkill('S209', { ijru_level: 0 });
  assert.equal(s.getSkill('S209').ijru_level, '0');
  s.updateSkill('S209', { ijru_level: '' });
  k = s.getSkill('S209');
  assert.deepEqual([k.level, k.ijru_level], ['1', '']);
});

test('the next trick can be one skill, or a whole family', async () => {
  const s = await fresh();
  s.updateSkill('S075', { next_skill: 'S079' });
  let k = s.getSkill('S075');
  assert.deepEqual([k.next_skill, k.leads_to], ['S079', s.getSkill('S079').family]);
  s.updateSkill('S075', { leads_to: 'Toad' }); // changed to another family on its own
  k = s.getSkill('S075');
  assert.deepEqual([k.next_skill, k.leads_to], ['', 'Toad']);
  s.updateSkill('S075', { next_skill: 'S079' });
  s.deleteSkill('S079');
  assert.equal(s.getSkill('S075').next_skill, '');
  s.updateSkill('S075', { next_skill: '', leads_to: '' });
  assert.equal(s.getSkill('S075').leads_to, '');
});

test('GIF links are stored and survive a videos-only import', async () => {
  const s = await fresh();
  s.updateSkill('S199', { gif_url: 'https://example.com/cross.gif' });
  assert.equal(s.getSkill('S199').gif_url, 'https://example.com/cross.gif');
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Master Library');
  ws.addRow(['ID', 'Video URL', 'GIF']);
  ws.addRow(['S136', 'https://vimeo.com/166814730', 'https://example.com/jack.gif']);
  s.importData(await parseWorkbook(Buffer.from(await wb.xlsx.writeBuffer())));
  assert.equal(s.getSkill('S136').gif_url, 'https://example.com/jack.gif');
  assert.equal(s.getSkill('S199').gif_url, 'https://example.com/cross.gif');
});

test('assignment history, kept dates and last printed', async () => {
  const s = await fresh();
  s.saveWorkout('A01', { skill_ids: ['S110', 'S111'] });
  s.db.prepare("UPDATE skill_assignments SET assigned_at = '2026-01-01 10:00:00' WHERE athlete_id = 'A01'").run();
  s.markPrinted('A01');
  const w = s.saveWorkout('A01', { skill_ids: ['S110', 'S112'], combo_ids: ['C002'] });
  assert.equal(w.assigned_at['skill:S110'], '2026-01-01 10:00:00'); // kept
  assert.notEqual(w.assigned_at['skill:S112'], '2026-01-01 10:00:00'); // new today
  assert.ok(w.last_printed_at);
  const h = w.history.map((x) => `${x.action}:${x.item_id}`).sort();
  assert.deepEqual(h, ['added:C002', 'added:S110', 'added:S111', 'added:S112', 'removed:S111'].sort());
  assert.ok(w.history.find((x) => x.item_id === 'S112').item_name.startsWith('Toad: Perfect exit'));
});

test('coach notes per athlete: working skills, combos, routine', async () => {
  const s = await fresh();
  let n = s.saveNote('A01', { kind: 'routine', title: 'Comp routine 2027', notes: 'Toad\nCross open\nTriple under' });
  n = s.saveNote('A01', { kind: 'Working combo', title: 'Arms & legs', notes: 'Cross\nToad' });
  assert.equal(n.length, 2);
  assert.equal(n[1].kind, 'combo');
  n = s.setNoteDone(n[1].id, true);
  assert.equal(n[1].done, true);
  assert.equal(s.getWorkout('A01').notes.length, 2);
  assert.throws(() => s.saveNote('A01', { kind: 'skill' }), /title or some notes/);
  const b = openDb(':memory:');
  const buf = await buildWorkbook(s);
  b.importData(await parseWorkbook(buf), { replace: true });
  b.importData(await parseWorkbook(buf)); // merge again: no duplicates
  const bn = b.getWorkout('A01').notes;
  assert.equal(bn.length, 2);
  assert.equal(bn.find((x) => x.kind === 'routine').notes, 'Toad\nCross open\nTriple under');
  assert.equal(bn.find((x) => x.kind === 'combo').done, true);
});

test('a note can be linked to a Combo Library combo', async () => {
  const s = await fresh();
  const c = s.createCombo({ name: 'Toad into cross', kind: 'combo', notes: 'Toad\nCross open' });
  const n = s.saveNote('A01', { kind: 'combo', title: 'Toad into cross', notes: 'Toad\nCross open', combo_id: c.id });
  assert.equal(n[0].combo_id, c.id);
  s.saveNote('A01', { ...n[0], notes: 'Toad\nToad 3x\nCross open' }, n[0].id);
  assert.equal(s.listNotes('A01')[0].combo_id, c.id);
});

test('private athlete links: only that athlete, no password', async () => {
  const { createApp } = await import('../index.js');
  const app = await createApp({ dbFile: ':memory:', seedFile: path.join(ROOT, 'data', 'library-seed.xlsx') });
  const store = app.locals.store;
  store.createAthlete({ id: 'A01', name: 'Kid One', age: '14' });
  store.createAthlete({ id: 'A02', name: 'Kid Two' });
  store.saveWorkout('A01', { skill_ids: ['S110'] });
  store.saveNote('A01', { kind: 'routine', title: 'Routine', notes: 'Toad\nCross' });
  const token = store.shareToken('A01');
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const r = await fetch(`${base}/api/public/${token}`);
    assert.equal(r.status, 200);
    const v = await r.json();
    assert.equal(v.athlete.name, 'Kid One');
    assert.deepEqual(v.workout.skill_ids, ['S110']);
    assert.equal(v.workout.notes.length, 1);
    assert.ok(!('athletes' in v));
    const put = (body) => fetch(`${base}/api/public/${token}/progress`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal((await put({ item_type: 'skill', item_id: 'S110', done: true })).status, 200);
    assert.equal((await put({ item_type: 'skill', item_id: 'S111', done: true })).status, 403);
    assert.equal((await fetch(`${base}/api/public/wrong-token-xxxxxxxxxx`)).status, 404);
    assert.equal((await fetch(`${base}/api/state`)).status, 401);
    const t2 = store.shareToken('A01', true);
    assert.notEqual(t2, token);
    assert.equal((await fetch(`${base}/api/public/${token}`)).status, 404);
  } finally { server.close(); }
});

test('coach notes keep a linked skill and several labelled videos', async () => {
  const s = await fresh();
  let n = s.saveNote('A01', { kind: 'skill', title: 'Toad', skill_id: 'S110', videos: [{ label: 'Practice Nov 23', url: 'https://vimeo.com/1' }, { label: 'x', url: '' }] });
  assert.equal(n[0].skill_id, 'S110');
  assert.deepEqual(n[0].videos, [{ label: 'Practice Nov 23', url: 'https://vimeo.com/1' }]);
  n = s.saveNote('A01', { ...n[0], videos: [...n[0].videos, { label: 'Run-through', url: 'https://vimeo.com/2' }] }, n[0].id);
  assert.equal(n[0].videos.length, 2);
  const b = openDb(':memory:');
  b.importData(await parseWorkbook(await buildWorkbook(s)), { replace: true });
  const bn = b.getWorkout('A01').notes[0];
  assert.equal(bn.skill_id, 'S110');
  assert.deepEqual(bn.videos.map((v) => v.label), ['Practice Nov 23', 'Run-through']);
});

test('difficulty (stored in level) accepts stars and numbers', async () => {
  const s = await fresh();
  s.updateSkill('S010', { level: '***' });
  s.updateSkill('S011', { level: '4 stars' });
  s.updateSkill('S012', { level: '2' });
  assert.equal(s.getSkill('S010').level, '3');
  assert.equal(s.getSkill('S011').level, '4');
  assert.equal(s.getSkill('S012').level, '2');
});

test('Encycropedia videos never replace the main (first) video; new tricks wait to be placed', async () => {
  const s = await fresh();
  s.updateSkill('S069', { video_url: 'https://vimeo.com/111' }); // coach's own long video
  const rows = [
    { name: 'Walk the dog', category: 'Rope manipulation', level: '1', url: 'https://player.vimeo.com/video/222' },
    { name: 'Brand new trick', category: 'Multiple', base: 'EB Toad', level: '4', url: 'https://player.vimeo.com/video/333' },
  ];
  assert.deepEqual(s.mergeEncycropedia(rows), { matched: 1, videos: 1, created: 1 });
  const w = s.getSkill('S069');
  assert.equal(w.video_url, 'https://vimeo.com/111');
  assert.deepEqual(w.extra_videos, [{ label: 'Encycropedia', url: 'https://player.vimeo.com/video/222' }]);
  const n = s.snapshot().skills.find((x) => x.name === 'Brand new trick');
  assert.equal(n.category, 'Multiples');
  assert.equal(n.subcategory, 'Encycropedia (to place)');
  assert.equal(n.ijru_level, '4');
  assert.equal(n.level, '');
  // running again adds nothing
  assert.deepEqual(s.mergeEncycropedia(rows), { matched: 2, videos: 0, created: 0 });
  // extra videos survive export → import
  const b = openDb(':memory:');
  b.importData(await parseWorkbook(await buildWorkbook(s)), { replace: true });
  assert.deepEqual(b.getSkill('S069').extra_videos, w.extra_videos);
  assert.equal(b.getSkill('S069').video_url, 'https://vimeo.com/111');
});

test('merging duplicates keeps every video and everything that used them', async () => {
  const s = await fresh();
  const mk = (o) => s.createSkill({ category: 'Manipulation', subcategory: 'Turns', family: 'Merge fam', ...o }).id;
  const a = mk({ name: '180 X', video_url: 'https://vimeo.com/111' });
  const b = mk({ name: '180 X (older video)', video_url: 'https://player.vimeo.com/video/222', ijru_level: '0.5', teaching_notes: 'Turn early', extra_videos: [{ label: 'Same', url: 'https://player.vimeo.com/video/111' }] });
  const c = mk({ name: 'After', prerequisites: [b, a] });
  const o = s.createSkill({ category: 'Power', family: 'Other fam', name: 'Before', next_skill: b }).id;
  const combo = s.createCombo({ name: 'K', checkpoints: [b], notes: `@${b} | 180 X\nFreeze` });
  s.saveWorkout('A01', { skill_ids: [b] });
  s.setProgress('A01', 'skill', b, true);
  s.saveWorkout('A02', { skill_ids: [a, b] });
  s.saveNote('A01', { kind: 'routine', title: 'R', notes: `@${b} | 180 X`, skill_id: b });
  s.createTemplate({ name: 'T', skill_ids: [a, b] });

  const before = JSON.stringify(s.snapshot());
  const p = s.mergeSkills({ keep: a, ids: [a, b], preview: true });
  assert.equal(JSON.stringify(s.snapshot()), before); // a preview changes nothing
  assert.deepEqual(p.videos, [{ label: '', url: 'https://vimeo.com/111' }, { label: 'Older video', url: 'https://player.vimeo.com/video/222' }]);
  assert.equal(p.athletes, 2);

  // the coach's order is used, and a video left out of it is still kept
  const m = s.mergeSkills({ keep: a, ids: [a, b], videos: [{ label: 'Old', url: 'https://player.vimeo.com/video/222' }] });
  assert.equal(m.video_url, 'https://player.vimeo.com/video/222');
  assert.deepEqual(m.extra_videos, [{ label: '', url: 'https://vimeo.com/111' }]);
  assert.equal(m.ijru_level, '0.5');
  assert.equal(m.teaching_notes, 'Turn early');
  assert.equal(s.getSkill(b), undefined);
  assert.deepEqual(s.getSkill(c).prerequisites, [a]);
  assert.equal(s.getSkill(c).sequence, 2);
  assert.equal(s.getSkill(o).next_skill, a);
  assert.deepEqual(s.getCombo(combo.id).checkpoints, [a]);
  assert.equal(s.getCombo(combo.id).notes, `@${a} | 180 X\nFreeze`);
  const w = s.getWorkout('A01');
  assert.deepEqual(w.skill_ids, [a]);
  assert.deepEqual(w.progress.map((x) => x.item_id), [a]);
  assert.equal(w.notes[0].skill_id, a);
  assert.equal(w.notes[0].notes, `@${a} | 180 X`);
  assert.deepEqual(s.getWorkout('A02').skill_ids, [a]);
  assert.deepEqual(s.snapshot().templates[0].skill_ids, [a]);
  assert.throws(() => s.mergeSkills({ keep: a, ids: [a] }), /at least two/);
  assert.throws(() => s.mergeSkills({ keep: a, ids: ['S9999'] }), /not found/);
});

test('badges: tricks, settings, progress, and the spreadsheet column', async () => {
  const s = await fresh();
  s.updateSkill('S001', { badge: '1' });
  s.updateSkill('S002', { badge: '7' });
  assert.equal(s.getSkill('S001').badge, '1');
  assert.equal(s.getSkill('S002').badge, '');
  s.setProgress('A01', 'skill', 'S001', true);
  s.setProgress('A01', 'skill', 'S002', true);
  assert.deepEqual(s.snapshot().badgeSteps, { A01: { S001: 2 } });
  assert.equal(s.getSettings().badges.length, 5);
  assert.equal(s.getSettings().badges[4].need, 5);
  s.setSettings({ badges: [{ name: 'Hopper', need: 3 }, { name: '' }] });
  assert.deepEqual(s.getSettings().badges[0], { name: 'Hopper', need: 3 });
  assert.equal(s.getSettings().badges[1].name, 'Mover');
  const back = openDb(':memory:');
  back.importData(await parseWorkbook(await buildWorkbook(s)));
  assert.equal(back.getSkill('S001').badge, '1');
  const dup = s.createSkill({ category: 'Manipulation', family: 'Double bounce', name: 'Copy' }).id;
  assert.equal(s.mergeSkills({ keep: dup, ids: [dup, 'S001'] }).badge, '1');
  s.deleteSkill(dup);
  assert.equal(s.getSkill(dup).badge, '');
});

test('badge steps: tried, completed, perfected; athletes can only reach completed', async () => {
  const s = await fresh();
  s.updateSkill('S001', { badge: '1' });
  assert.equal(s.setStep('A01', 'S001', 1).steps.S001, 1);
  assert.equal(s.getWorkout('A01').progress.length, 0);
  assert.equal(s.setStep('A01', 'S001', 3).steps.S001, 3);
  assert.equal(s.getWorkout('A01').progress.length, 1); // perfected is also completed on the checklist
  const back = openDb(':memory:');
  back.importData(await parseWorkbook(await buildWorkbook(s)));
  assert.equal(back.getWorkout('A01').steps.S001, 3);
  const t = s.shareToken('A01');
  assert.throws(() => s.publicStep(t, 'S001', 1), /already/);
  s.setStep('A01', 'S001', 0);
  assert.deepEqual(s.getWorkout('A01').steps, {});
  assert.equal(s.publicStep(t, 'S001', 2).steps.S001, 2);
  assert.throws(() => s.publicStep(t, 'S001', 3), /Only your coach/);
  assert.throws(() => s.publicStep(t, 'S002', 1), /Not a badge/);
  s.setStep('A01', 'S001', 3);
  s.mergeSkills({ keep: 'S002', ids: ['S002', 'S001'] });
  assert.equal(s.getWorkout('A01').steps.S002, 3);
});

test('badge tricks can be added, ordered, moved and taken out', async () => {
  const s = await fresh();
  const order = (n) => s.snapshot().skills.filter((x) => x.badge === n).sort((a, b) => a.badge_order - b.badge_order).map((x) => x.id);
  for (const id of ['S003', 'S001', 'S002']) s.updateSkill(id, { badge: '1' });
  assert.deepEqual(order('1'), ['S003', 'S001', 'S002']);
  s.moveBadge('S002', '1', 0);
  assert.deepEqual(order('1'), ['S002', 'S003', 'S001']);
  s.moveBadge('S003', '2');
  assert.deepEqual([order('1'), order('2')], [['S002', 'S001'], ['S003']]);
  s.moveBadge('S002', '');
  assert.deepEqual(order('1'), ['S001']);
  assert.throws(() => s.moveBadge('S001', '9'), /1 to 5/);
});
