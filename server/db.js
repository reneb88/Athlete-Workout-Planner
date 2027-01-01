// Ropeworks Training Studio — SQLite persistence layer (uses Node's built-in node:sqlite).
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';

export const CATEGORIES = ['Manipulation', 'Multiples', 'Power'];
/** Where a skill goes when it is deleted from its section. */
export const KEPT_SUBCATEGORY = 'Not in a section';
export const KEPT_FAMILY = 'Kept in main library';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS skills (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  subcategory TEXT NOT NULL DEFAULT '',
  family TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  level TEXT NOT NULL DEFAULT '',
  sequence REAL NOT NULL DEFAULT 0,
  target TEXT NOT NULL DEFAULT '',
  prerequisites TEXT NOT NULL DEFAULT '[]',
  related TEXT NOT NULL DEFAULT '',
  video_url TEXT NOT NULL DEFAULT '',
  teaching_notes TEXT NOT NULL DEFAULT '',
  common_mistakes TEXT NOT NULL DEFAULT '',
  source_page TEXT NOT NULL DEFAULT '',
  review_notes TEXT NOT NULL DEFAULT '',
  leads_to TEXT NOT NULL DEFAULT '',
  required_elements TEXT NOT NULL DEFAULT '',
  film_status TEXT NOT NULL DEFAULT '',
  film_assignee TEXT NOT NULL DEFAULT '',
  film_note TEXT NOT NULL DEFAULT '',
  gif_url TEXT NOT NULL DEFAULT '',
  video_kind TEXT NOT NULL DEFAULT '',
  ijru_level TEXT NOT NULL DEFAULT '',
  ijru_source TEXT NOT NULL DEFAULT '',
  next_skill TEXT NOT NULL DEFAULT '',
  badge TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS athlete_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  athlete_id TEXT NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'skill',
  title TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  video_url TEXT NOT NULL DEFAULT '',
  combo_id TEXT NOT NULL DEFAULT '',
  skill_id TEXT NOT NULL DEFAULT '',
  videos TEXT NOT NULL DEFAULT '[]',
  done INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS assignment_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  athlete_id TEXT NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL,
  item_id TEXT NOT NULL,
  item_name TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS athletes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  group_notes TEXT NOT NULL DEFAULT '',
  age TEXT NOT NULL DEFAULT '',
  view_style TEXT NOT NULL DEFAULT '',
  last_printed_at TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS combos (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'combo',
  video_url TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  film_status TEXT NOT NULL DEFAULT '',
  film_assignee TEXT NOT NULL DEFAULT '',
  film_note TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS combo_after (
  combo_id TEXT NOT NULL REFERENCES combos(id) ON DELETE CASCADE,
  after_combo_id TEXT NOT NULL REFERENCES combos(id) ON DELETE CASCADE,
  PRIMARY KEY (combo_id, after_combo_id)
);
CREATE TABLE IF NOT EXISTS combo_checkpoints (
  combo_id TEXT NOT NULL REFERENCES combos(id) ON DELETE CASCADE,
  skill_id TEXT NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  PRIMARY KEY (combo_id, skill_id)
);
CREATE TABLE IF NOT EXISTS skill_assignments (
  athlete_id TEXT NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  skill_id TEXT NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (athlete_id, skill_id)
);
CREATE TABLE IF NOT EXISTS combo_assignments (
  athlete_id TEXT NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  combo_id TEXT NOT NULL REFERENCES combos(id) ON DELETE CASCADE,
  source TEXT NOT NULL DEFAULT 'manual',
  assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (athlete_id, combo_id)
);
CREATE TABLE IF NOT EXISTS combo_dismissals (
  athlete_id TEXT NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  combo_id TEXT NOT NULL REFERENCES combos(id) ON DELETE CASCADE,
  PRIMARY KEY (athlete_id, combo_id)
);
CREATE TABLE IF NOT EXISTS progress (
  athlete_id TEXT NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (item_type IN ('skill','combo')),
  item_id TEXT NOT NULL,
  completed_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (athlete_id, item_type, item_id)
);
CREATE TABLE IF NOT EXISTS skill_steps (
  athlete_id TEXT NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
  skill_id TEXT NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  step INTEGER NOT NULL CHECK (step IN (1, 3)),
  at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (athlete_id, skill_id, step)
);
CREATE TABLE IF NOT EXISTS templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  skill_ids TEXT NOT NULL DEFAULT '[]',
  combo_ids TEXT NOT NULL DEFAULT '[]',
  dismissed_ids TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

const SKILL_FIELDS = ['category', 'subcategory', 'family', 'name', 'level', 'sequence', 'target',
  'prerequisites', 'related', 'video_url', 'teaching_notes', 'common_mistakes', 'source_page',
  'review_notes', 'leads_to', 'required_elements', 'film_status', 'film_assignee', 'film_note', 'gif_url', 'video_kind', 'ijru_level', 'ijru_source', 'next_skill', 'sort_order',
  'extra_videos', 'badge', 'badge_order'];

/** Five level-up badges. `need` = how many of its tricks earn it (0 = all of them). */
export const DEFAULT_BADGES = [
  { name: 'Starter', need: 0 }, { name: 'Mover', need: 0 }, { name: 'Trickster', need: 0 }, { name: 'Powerhouse', need: 0 }, { name: 'Rope Master', need: 5 },
];
/** First pick of tricks for each badge (IJRU level 0, 0.5, 1, 2, 3). The coach changes them in the Sheet. */
const BADGE_DRAFT = [
  'S001 S005 S806 S807 S808 S809 S810 S811 S814 S815', 'S136 S141 S261 S199 S204 S168 S010 S016 S022 S184',
  'S071 S957 S296 S209 S110 S102 S225 S058 S094 S973', 'S215 S220 S896 S235 S419 S052 S213 S328 S095 S688',
  'S218 S223 S483 S284 S370 S503 S433 S913 S874 S666'];
const str = (v) => (v === null || v === undefined ? '' : String(v).trim());

/** Official required-element categories (competition rules), separate from the teaching categories. */
export const REQUIRED_ELEMENTS = ['Multiples', 'Power & Gymnastics', 'Manipulation'];
/** Accepts an array or text like "multiples, power" and returns e.g. "Multiples, Power & Gymnastics". */
/**
 * Extra videos on a coach note (practice clips, routine run-throughs): [{ label, url }].
 * Accepts an array, JSON, or text like "Run-through: https://… ; https://…".
 */
export function parseVideos(v) {
  let list = v;
  if (typeof v === 'string') {
    try { list = JSON.parse(v); } catch {
      list = v.split(/[;\n]+/).map((part) => {
        const m = part.match(/^(.*?):?\s*(https?:\/\/\S+)\s*$/);
        return m ? { label: m[1].trim(), url: m[2] } : null;
      });
    }
  }
  return (Array.isArray(list) ? list : []).filter((x) => x && str(x.url))
    .map((x) => ({ label: str(x.label), url: str(x.url) }));
}

/** Coach-note groups on an athlete's profile. */
export const noteKind = (v) => {
  const t = String(v || '').toLowerCase();
  return /routine/.test(t) ? 'routine' : /combo/.test(t) ? 'combo' : 'skill';
};

/** How an athlete's page looks: '' = automatic by age, 'checklist', or 'videos' (video board). */
export const viewStyle = (v) => (['checklist', 'videos'].includes(String(v || '').toLowerCase()) ? String(v).toLowerCase() : '');

/** Filming punch list: '' (to film) | 'filmed' (needs link) | 'skip' (no video needed). Having a video = done. */
export function normalizeFilm(v) {
  const t = String(v ?? '').toLowerCase();
  if (/skip|no video|not needed/.test(t)) return 'skip';
  if (/filmed|uploaded|needs link|edit/.test(t)) return 'filmed';
  return '';
}
export function normalizeRequired(v) {
  const tokens = Array.isArray(v) ? v : String(v ?? '').split(/[,;\n]+/);
  const out = new Set();
  for (const t of tokens.map((x) => String(x).toLowerCase())) {
    if (/multi/.test(t)) out.add('Multiples');
    if (/power|gym/.test(t)) out.add('Power & Gymnastics');
    if (/manip|wrap|release/.test(t)) out.add('Manipulation');
  }
  return REQUIRED_ELEMENTS.filter((r) => out.has(r)).join(', ');
}

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  // Migration: databases created before "Leads to" existed get the new column.
  if (!db.prepare('PRAGMA table_info(skills)').all().some((c) => c.name === 'leads_to')) {
    db.exec("ALTER TABLE skills ADD COLUMN leads_to TEXT NOT NULL DEFAULT ''");
  }
  // Migrations: add columns that newer versions use.
  for (const [table, col] of [['skills', 'required_elements'], ['skills', 'film_status'], ['skills', 'film_assignee'], ['skills', 'film_note'],
    ['combos', 'film_status'], ['combos', 'film_assignee'], ['combos', 'film_note'], ['athletes', 'view_style'], ['skills', 'gif_url'], ['skills', 'video_kind'], ['skills', 'ijru_level'], ['skills', 'ijru_source'], ['skills', 'next_skill'], ['skills', 'badge'], ['athletes', 'last_printed_at'], ['athlete_notes', 'combo_id'], ['athletes', 'share_token'], ['athlete_notes', 'skill_id']]) {
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`);
    }
  }
  if (!db.prepare('PRAGMA table_info(athlete_notes)').all().some((c) => c.name === 'videos')) {
    db.exec("ALTER TABLE athlete_notes ADD COLUMN videos TEXT NOT NULL DEFAULT '[]'");
  }
  if (!db.prepare('PRAGMA table_info(skills)').all().some((c) => c.name === 'extra_videos')) {
    db.exec("ALTER TABLE skills ADD COLUMN extra_videos TEXT NOT NULL DEFAULT '[]'");
  }
  if (!db.prepare('PRAGMA table_info(skills)').all().some((c) => c.name === 'badge_order')) {
    db.exec('ALTER TABLE skills ADD COLUMN badge_order INTEGER NOT NULL DEFAULT 0');
  }
  const store = new Store(db);
  // One time: link existing "Try …" steps to the family they lead to.
  if (!db.prepare("SELECT 1 FROM settings WHERE key = 'autolink_try_v1'").get()) {
    store.autoLinkTry();
    db.prepare("INSERT INTO settings (key, value) VALUES ('autolink_try_v1', '1')").run();
  }
  // One time: give the first tricks their badges (only ones with a competition level of 3 or less).
  if (!db.prepare("SELECT 1 FROM settings WHERE key = 'badges_v1'").get() && !store.isEmpty()) {
    const set = db.prepare("UPDATE skills SET badge = ? WHERE id = ? AND badge = '' AND ijru_level != '' AND CAST(ijru_level AS REAL) <= 3");
    BADGE_DRAFT.forEach((ids, i) => ids.split(' ').forEach((id) => set.run(String(i + 1), id)));
    db.prepare("INSERT INTO settings (key, value) VALUES ('badges_v1', '1')").run();
  }
  // One time: a skill family is one progression across categories (same family name = same family).
  if (!db.prepare("SELECT 1 FROM settings WHERE key = 'family_v2'").get()) {
    store.migrateFamiliesV2();
    db.prepare("INSERT INTO settings (key, value) VALUES ('family_v2', '1')").run();
  }
  return store;
}

const normName = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9#]+/g, ' ').trim();
/** Family identity: the family name, case-insensitive, regardless of category. */
const famKey = (name) => String(name || '').trim().toLowerCase();
/** The same video written two ways (vimeo.com/1 and player.vimeo.com/video/1) is one video; a different start time is a different clip. */
function videoKey(url) {
  try {
    const u = new URL(str(url));
    const part = ['t', 'start', 'end'].map((k) => u.searchParams.get(k) || '').join(',') + u.hash;
    const host = u.hostname.replace(/^www\.|^m\./, '');
    const id = /(^|\.)vimeo\.com$/.test(host) && u.pathname.split('/').find((x) => /^\d+$/.test(x));
    if (id) return `vimeo:${id}:${part}`;
    const yt = host === 'youtu.be' ? u.pathname.slice(1) : host === 'youtube.com' ? u.searchParams.get('v') : '';
    return yt ? `yt:${yt}:${part}` : str(url);
  } catch { return str(url); }
}
/** Label for a merged video: "180 X (older video)" → "Older video"; otherwise the old name when it differs. */
function mergeLabel(s, keep) {
  const m = s.name.match(/\(([^()]+)\)\s*$/);
  const t = m && normName(s.name.slice(0, m.index)) === normName(keep.name.replace(/\([^()]*\)\s*$/, '')) ? m[1].trim() : '';
  if (t) return t[0].toUpperCase() + t.slice(1);
  return normName(s.name) === normName(keep.name) ? '' : s.name;
}
const lastPart = (ref) => String(ref || '').split(/[|›]/).pop().trim();

function tx(db, fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

function nextId(db, table, prefix, width) {
  const rows = db.prepare(`SELECT id FROM ${table} WHERE id LIKE ?`).all(prefix + '%');
  let max = 0;
  for (const { id } of rows) {
    const n = parseInt(String(id).slice(prefix.length), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return prefix + String(max + 1).padStart(width, '0');
}

function parseSkill(row) {
  if (!row) return row;
  return { ...row, prerequisites: JSON.parse(row.prerequisites || '[]'), extra_videos: parseVideos(row.extra_videos || '[]') };
}

export function normalizeSkill(input) {
  const s = {};
  for (const f of SKILL_FIELDS) if (f in input) s[f] = input[f];
  for (const f of ['category', 'subcategory', 'family', 'name', 'level', 'target', 'related', 'video_url',
    'teaching_notes', 'common_mistakes', 'source_page', 'review_notes', 'leads_to', 'gif_url']) if (f in s) s[f] = str(s[f]);
  // 'howto' = a full lesson that breaks the skill down; blank = a short clip of the skill
  if ('video_kind' in s) s.video_kind = /^how/i.test(str(s.video_kind)) ? 'howto' : '';
  // Competition level, 0–8 with 0.5 allowed ("Level 0.5" becomes "0.5"); blank when the skill has none
  if ('ijru_level' in s) {
    const t = str(s.ijru_level).match(/\d+(\.\d+)?/);
    s.ijru_level = t ? String(Number(t[0])) : '';
  }
  // Level-up badge this trick counts toward: 1–5, or blank
  if ('badge' in s) s.badge = str(s.badge).match(/^[1-5](?=\D|$)/)?.[0] || '';
  if ('next_skill' in s) s.next_skill = str(s.next_skill);
  if ('ijru_source' in s) s.ijru_source = str(s.ijru_source);
  if ('extra_videos' in s) s.extra_videos = JSON.stringify(parseVideos(s.extra_videos));
  if ('sequence' in s) s.sequence = Number(s.sequence) || 0;
  if ('badge_order' in s) s.badge_order = Number(s.badge_order) || 0;
  if ('sort_order' in s) s.sort_order = Number(s.sort_order) || 0;
  if ('required_elements' in s) s.required_elements = normalizeRequired(s.required_elements);
  // Difficulty 1–5 is kept in "level": "**" or "2 stars" become "2"
  if ('level' in s) {
    const t = s.level;
    if (/^\*+$/.test(t)) s.level = String(Math.min(5, t.length));
    else if (/^\s*([1-5])\s*(stars?|★+)?\s*$/i.test(t)) s.level = t.match(/[1-5]/)[0];
  }
  if ('film_status' in s) s.film_status = normalizeFilm(s.film_status);
  if ('prerequisites' in s) {
    let p = s.prerequisites;
    if (typeof p === 'string') p = p.split(/[,;\s]+/);
    s.prerequisites = JSON.stringify([...new Set((p || []).map(str).filter(Boolean))]);
  }
  return s;
}

class Store {
  constructor(db) { this.db = db; }

  close() { this.db.close(); }

  isEmpty() {
    return this.db.prepare('SELECT COUNT(*) AS n FROM skills').get().n === 0;
  }

  // ---------- Full state snapshot (the client keeps a live copy) ----------
  snapshot() {
    const d = this.db;
    return {
      skills: d.prepare('SELECT * FROM skills ORDER BY sort_order, id').all().map(parseSkill),
      athletes: d.prepare('SELECT * FROM athletes ORDER BY sort_order, name').all(),
      combos: this.listCombos(),
      settings: this.getSettings(),
      templates: d.prepare('SELECT * FROM templates ORDER BY name').all().map((t) => ({
        ...t,
        skill_ids: JSON.parse(t.skill_ids),
        combo_ids: JSON.parse(t.combo_ids),
        dismissed_ids: JSON.parse(t.dismissed_ids),
      })),
      // step reached on each badge trick: 1 tried it, 2 completed it, 3 perfected it
      badgeSteps: this.stepLevels('', true),
      // how many athletes have each skill — used to prioritise filming
      skillUse: Object.fromEntries(d.prepare('SELECT skill_id, COUNT(*) AS n FROM skill_assignments GROUP BY skill_id').all()
        .map((r) => [r.skill_id, r.n])),
      assignmentCounts: Object.fromEntries(d.prepare(
        'SELECT athlete_id, COUNT(*) AS n FROM skill_assignments GROUP BY athlete_id').all()
        .map((r) => [r.athlete_id, r.n])),
    };
  }

  /**
   * Add Encycropedia videos to the library. A skill's own first video (the instructional / long one)
   * is never replaced: a new link only becomes the first video when the skill has none, otherwise it
   * is added after it. Skills that aren't in the library yet are added under "Encycropedia (to place)"
   * with no difficulty, so they show on the To place page. Safe to run again: known links are skipped.
   */
  mergeEncycropedia(rows) {
    const counts = { matched: 0, videos: 0, created: 0 };
    const vid = (u) => (String(u).match(/vimeo\.com\/(?:video\/)?(\d+)/) || [])[1] || String(u).trim();
    const catOf = (r) => (/manip/i.test(r.category) ? 'Manipulation' : /multi/i.test(r.category) ? 'Multiples'
      : /power|gym/i.test(r.category) ? 'Power' : Number(String(r.multiple).split('-')[0]) > 1 ? 'Multiples' : 'Manipulation');
    // One number (e.g. "3" or "0.5") is the IJRU level; a combination like "2-3-1" is noted, not turned into one level.
    const encLevel = (r) => {
      const t = str(r.level);
      if (/^\d+(\.\d+)?$/.test(t)) return { ijru_level: t, ijru_source: 'Encycropedia' };
      return t ? { ijru_source: `Encycropedia (${t})` } : {};
    };
    tx(this.db, () => {
      const all = this.db.prepare('SELECT * FROM skills').all().map(parseSkill);
      const byName = new Map();
      for (const sk of all) {
        const k = normName(sk.name);
        if (!byName.has(k)) byName.set(k, []);
        byName.get(k).push(sk);
      }
      for (const r of rows || []) {
        const name = str(r.name), url = str(r.url);
        if (!name || !/^https?:\/\//.test(url)) continue;
        const found = byName.get(normName(name));
        if (found) {
          counts.matched++;
          for (const sk of found) {
            const have = [sk.video_url, ...sk.extra_videos.map((x) => x.url)].filter(Boolean).map(vid);
            const upd = {};
            if (!sk.video_url) { upd.video_url = url; sk.video_url = url; }
            else if (!have.includes(vid(url))) { sk.extra_videos = [...sk.extra_videos, { label: 'Encycropedia', url }]; upd.extra_videos = sk.extra_videos; }
            // Encycropedia scoring is the most accurate source, so it wins over other IJRU levels.
            Object.assign(upd, encLevel(r));
            if (upd.video_url || upd.extra_videos) counts.videos++;
            if (Object.keys(upd).length) this.updateSkill(sk.id, upd);
          }
        } else {
          const base = str(r.base) || name;
          const sk = this.createSkill({ category: catOf(r), subcategory: 'Encycropedia (to place)', family: `Encycropedia: ${base}`,
            name, video_url: url, ...encLevel(r), source_page: 'Encycropedia' });
          byName.set(normName(name), [sk]);
          counts.created++;
        }
      }
    });
    return counts;
  }

  // ---------- Skills ----------
  getSkill(id) { return parseSkill(this.db.prepare('SELECT * FROM skills WHERE id = ?').get(id)); }

  createSkill(input) {
    const s = normalizeSkill(input);
    if (!s.name) throw httpError(400, 'Challenge name is required');
    if (!s.category) throw httpError(400, 'Master category is required');
    const id = str(input.id) || nextId(this.db, 'skills', 'S', 3);
    if (this.getSkill(id)) throw httpError(409, `Skill ${id} already exists`);
    this.linkNext(s);
    if (s.leads_to) s.leads_to = this.resolveFamily(s.leads_to, s);
    if (!('sort_order' in s)) {
      s.sort_order = (this.db.prepare('SELECT MAX(sort_order) AS m FROM skills').get().m ?? 0) + 1;
    }
    if (!('sequence' in s)) s.sequence = this.nextStep(s.family);
    const cols = ['id', ...Object.keys(s)];
    this.db.prepare(`INSERT INTO skills (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`)
      .run(id, ...Object.values(s));
    if (!s.leads_to) this.autoLinkTry(id);
    return this.getSkill(id);
  }

  updateSkill(id, input) {
    const cur = this.getSkill(id);
    if (!cur) throw httpError(404, 'Skill not found');
    const s = normalizeSkill(input);
    this.linkNext(s, cur);
    if (s.leads_to) s.leads_to = this.resolveFamily(s.leads_to, { ...cur, ...s });
    // Moved to another family: it joins the end of that family's progression.
    if ('family' in s && famKey(s.family) !== famKey(cur.family) && !('sequence' in s)) s.sequence = this.nextStep(s.family, id);
    const keys = Object.keys(s);
    if (keys.length) {
      this.db.prepare(`UPDATE skills SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`)
        .run(...Object.values(s), id);
    }
    // Renamed to "Try …" (and not linked by hand): link it to that family.
    if ('name' in s && !('leads_to' in s)) this.autoLinkTry(id);
    // Given a badge (or a different one): it joins the end of that badge's list.
    if ('badge' in s && s.badge !== cur.badge) this.moveBadge(id, s.badge);
    return this.getSkill(id);
  }

  /** Put a trick in a badge (1–5, or '' for none) at a position in its list; without one it goes last. */
  moveBadge(id, badge, index = null) {
    if (!this.getSkill(id)) throw httpError(404, 'Skill not found');
    const to = str(badge);
    if (!/^[1-5]?$/.test(to)) throw httpError(400, 'Pick badge 1 to 5');
    const d = this.db;
    if (!to) { d.prepare("UPDATE skills SET badge = '', badge_order = 0 WHERE id = ?").run(id); return this.getSkill(id); }
    const ids = d.prepare('SELECT id FROM skills WHERE badge = ? AND id != ? ORDER BY badge_order, sort_order, id').all(to, id).map((r) => r.id);
    const at = index === null || index === undefined ? ids.length : Math.max(0, Math.min(ids.length, Math.round(Number(index)) || 0));
    ids.splice(at, 0, id);
    const st = d.prepare('UPDATE skills SET badge = ?, badge_order = ? WHERE id = ?');
    ids.forEach((x, i) => st.run(to, i + 1, x));
    return this.getSkill(id);
  }

  /** "Next trick" can be one skill: the family it leads to is then that skill's family. */
  linkNext(s, cur = {}) {
    if (!('next_skill' in s)) {
      // The family was changed on its own (e.g. in the spreadsheet): drop a trick from another family.
      const n = 'leads_to' in s && cur.next_skill ? this.getSkill(cur.next_skill) : null;
      if ('leads_to' in s && cur.next_skill && (!n || famKey(n.family) !== famKey(lastPart(s.leads_to)))) s.next_skill = '';
      return;
    }
    if (!s.next_skill) return;
    const next = this.getSkill(s.next_skill);
    if (!next || famKey(next.family) === famKey(s.family ?? cur.family)) { s.next_skill = ''; return; }
    s.leads_to = next.family;
  }

  /**
   * Taking a skill out of its section keeps it (with its video) in the main library, in the
   * KEPT_FAMILY list. Deleting it from that list, or passing forever, removes it for good.
   */
  deleteSkill(id, { forever = false } = {}) {
    const cur = this.getSkill(id);
    if (!cur) return false;
    if (!forever && famKey(cur.family) !== famKey(KEPT_FAMILY)) {
      return tx(this.db, () => {
        this.db.prepare("UPDATE skills SET next_skill = '' WHERE next_skill = ?").run(id);
        this.db.prepare("DELETE FROM progress WHERE item_type = 'skill' AND item_id = ?").run(id);
        this.db.prepare('DELETE FROM skill_assignments WHERE skill_id = ?').run(id);
        this.db.prepare('DELETE FROM skill_steps WHERE skill_id = ?').run(id);
        this.updateSkill(id, { subcategory: KEPT_SUBCATEGORY, family: KEPT_FAMILY, leads_to: '', next_skill: '', badge: '' });
        return true;
      });
    }
    return tx(this.db, () => {
      this.db.prepare("UPDATE skills SET next_skill = '' WHERE next_skill = ?").run(id);
      this.db.prepare("DELETE FROM progress WHERE item_type = 'skill' AND item_id = ?").run(id);
      return this.db.prepare('DELETE FROM skills WHERE id = ?').run(id).changes > 0;
    });
  }

  /**
   * Merge duplicate skills into one. `keep` stays; every other skill's videos move onto it, blank fields
   * are filled in, and everything that used the old skills (workouts, progress, combos, notes, templates,
   * prerequisites, "next trick") now points to `keep`. The old skills are then removed.
   * With preview = true nothing is changed: it returns what would happen.
   * `videos` (optional) is the coach's own order and labels; a video left out of it is added back, never lost.
   */
  mergeSkills({ keep: keepId, ids = [], name, videos, preview = false } = {}) {
    const keep = this.getSkill(str(keepId));
    if (!keep) throw httpError(404, 'The challenge to keep was not found');
    const oldIds = [...new Set((Array.isArray(ids) ? ids : []).map(str))].filter((id) => id && id !== keep.id);
    if (!oldIds.length) throw httpError(400, 'Pick at least two challenges to merge');
    const olds = oldIds.map((id) => {
      const s = this.getSkill(id);
      if (!s) throw httpError(404, `Challenge ${id} was not found`);
      return s;
    });
    const d = this.db;
    const marks = oldIds.map(() => '?').join(',');

    // Videos: the kept skill's own first, then the others, each video once.
    const all = [];
    const add = (v) => { if (str(v.url) && !all.some((x) => videoKey(x.url) === videoKey(v.url))) all.push({ label: str(v.label), url: str(v.url) }); };
    for (const s of [keep, ...olds]) {
      add({ label: s === keep ? '' : mergeLabel(s, keep), url: s.video_url });
      for (const v of s.extra_videos) add(v);
    }
    let list = all;
    if (videos !== undefined) {
      const chosen = parseVideos(videos).filter((v, i, a) => a.findIndex((x) => videoKey(x.url) === videoKey(v.url)) === i);
      list = [...chosen, ...all.filter((v) => !chosen.some((x) => videoKey(x.url) === videoKey(v.url)))];
    }
    const patch = {
      name: str(name) || keep.name,
      video_url: list[0]?.url || '',
      extra_videos: list.slice(1),
    };
    // "Instructional video" describes the main video, so it follows that video.
    const mainOwner = [keep, ...olds].find((s) => s.video_url && list[0] && videoKey(s.video_url) === videoKey(list[0].url));
    patch.video_kind = mainOwner ? mainOwner.video_kind : '';

    const filled = [];
    for (const f of ['level', 'target', 'related', 'gif_url', 'source_page', 'required_elements', 'badge']) {
      const from = !keep[f] && olds.find((s) => s[f]);
      if (from) { patch[f] = from[f]; filled.push({ field: f, value: from[f], from: from.id }); }
    }
    const lv = !keep.ijru_level && olds.find((s) => s.ijru_level);
    if (lv) { patch.ijru_level = lv.ijru_level; patch.ijru_source = lv.ijru_source; filled.push({ field: 'ijru_level', value: lv.ijru_level, from: lv.id }); }
    const nx = !keep.leads_to && !keep.next_skill && olds.find((s) => s.leads_to && famKey(s.leads_to) !== famKey(keep.family));
    if (nx) { patch.leads_to = nx.leads_to; if (nx.next_skill && nx.next_skill !== keep.id && !oldIds.includes(nx.next_skill)) patch.next_skill = nx.next_skill; filled.push({ field: 'leads_to', value: nx.leads_to, from: nx.id }); }
    // Written notes are joined together, so no coaching text is lost.
    for (const f of ['teaching_notes', 'common_mistakes', 'review_notes']) {
      const parts = [...new Set([keep, ...olds].map((s) => s[f]).filter(Boolean))];
      if (parts.length && parts.join('\n') !== keep[f]) { patch[f] = parts.join('\n'); filled.push({ field: f, value: patch[f], from: 'joined' }); }
    }
    const swap = (list) => [...new Set(list.map((id) => (oldIds.includes(id) ? keep.id : id)))];
    patch.prerequisites = swap([...keep.prerequisites, ...olds.flatMap((s) => s.prerequisites)]).filter((id) => id !== keep.id);

    if (preview) {
      const n = (sql) => d.prepare(sql).get(...oldIds).n;
      return {
        keep: keep.id, remove: oldIds, name: patch.name, videos: list, filled,
        athletes: n(`SELECT COUNT(DISTINCT athlete_id) AS n FROM skill_assignments WHERE skill_id IN (${marks})`),
        combos: n(`SELECT COUNT(DISTINCT combo_id) AS n FROM combo_checkpoints WHERE skill_id IN (${marks})`),
      };
    }

    return tx(d, () => {
      for (const id of oldIds) {
        // Workouts: keep the earliest date it was given. Progress: done on either one counts as done.
        d.prepare(`INSERT INTO skill_assignments (athlete_id, skill_id, assigned_at) SELECT athlete_id, ?, assigned_at FROM skill_assignments WHERE skill_id = ?
          ON CONFLICT(athlete_id, skill_id) DO UPDATE SET assigned_at = min(assigned_at, excluded.assigned_at)`).run(keep.id, id);
        d.prepare(`INSERT INTO progress (athlete_id, item_type, item_id, completed_at) SELECT athlete_id, 'skill', ?, completed_at FROM progress WHERE item_type = 'skill' AND item_id = ?
          ON CONFLICT(athlete_id, item_type, item_id) DO UPDATE SET completed_at = min(completed_at, excluded.completed_at)`).run(keep.id, id);
        d.prepare('INSERT OR IGNORE INTO skill_steps (athlete_id, skill_id, step, at) SELECT athlete_id, ?, step, at FROM skill_steps WHERE skill_id = ?').run(keep.id, id);
        d.prepare('INSERT OR IGNORE INTO combo_checkpoints (combo_id, skill_id) SELECT combo_id, ? FROM combo_checkpoints WHERE skill_id = ?').run(keep.id, id);
        d.prepare('UPDATE athlete_notes SET skill_id = ? WHERE skill_id = ?').run(keep.id, id);
        d.prepare('UPDATE skills SET next_skill = ? WHERE next_skill = ?').run(keep.id, id);
      }
      // Moves in combos and routines are written as "@S010 | 180".
      for (const t of ['combos', 'athlete_notes']) {
        for (const r of d.prepare(`SELECT id, notes FROM ${t} WHERE notes LIKE '%@S%'`).all()) {
          const next = r.notes.replace(/^(\s*@)(S\d+)(?=\s*\|)/gm, (m, at, id) => (oldIds.includes(id) ? at + keep.id : m));
          if (next !== r.notes) d.prepare(`UPDATE ${t} SET notes = ? WHERE id = ?`).run(next, r.id);
        }
      }
      for (const r of d.prepare("SELECT id, prerequisites FROM skills WHERE prerequisites != '[]'").all()) {
        const cur = JSON.parse(r.prerequisites);
        if (cur.some((x) => oldIds.includes(x))) d.prepare('UPDATE skills SET prerequisites = ? WHERE id = ?').run(JSON.stringify(swap(cur).filter((x) => x !== r.id)), r.id);
      }
      for (const r of d.prepare('SELECT id, skill_ids FROM templates').all()) {
        const cur = JSON.parse(r.skill_ids);
        if (cur.some((x) => oldIds.includes(x))) d.prepare('UPDATE templates SET skill_ids = ? WHERE id = ?').run(JSON.stringify(swap(cur)), r.id);
      }
      for (const id of oldIds) {
        d.prepare("DELETE FROM progress WHERE item_type = 'skill' AND item_id = ?").run(id);
        d.prepare('DELETE FROM skills WHERE id = ?').run(id);
      }
      // A trick can't be the "next trick" of its own family (this can happen once two families are joined up).
      for (const r of d.prepare('SELECT s.id FROM skills s JOIN skills n ON n.id = s.next_skill WHERE lower(trim(s.family)) = lower(trim(n.family)) AND n.id = ?').all(keep.id)) {
        d.prepare("UPDATE skills SET next_skill = '' WHERE id = ?").run(r.id);
      }
      this.updateSkill(keep.id, patch);
      this.renumberFamilies();
      return this.getSkill(keep.id);
    });
  }

  /** Next free step number at the end of a family (any category). */
  nextStep(family, exceptId = '') {
    const m = this.db.prepare('SELECT MAX(sequence) AS m FROM skills WHERE lower(trim(family)) = ? AND id != ?').get(famKey(family), exceptId).m;
    return (m ?? 0) + 1;
  }

  /** Renumber every family 1..n across categories (keeping the current order); store "Leads to" as a family name. */
  migrateFamiliesV2() {
    tx(this.db, () => {
      for (const r of this.db.prepare("SELECT id, leads_to FROM skills WHERE leads_to != ''").all()) {
        this.db.prepare('UPDATE skills SET leads_to = ? WHERE id = ?').run(this.resolveFamily(r.leads_to), r.id);
      }
      this.renumberFamilies();
    });
  }

  renumberFamilies() {
    const groups = new Map();
    for (const r of this.db.prepare('SELECT id, family FROM skills ORDER BY sequence, sort_order, id').all()) {
      const k = famKey(r.family);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r.id);
    }
    const st = this.db.prepare('UPDATE skills SET sequence = ? WHERE id = ?');
    for (const ids of groups.values()) ids.forEach((id, i) => st.run(i + 1, id));
  }

  // Reorder: given an ordered list of skill IDs (e.g. one family), rewrite their sequence 1..n
  reorderSkills(ids) {
    tx(this.db, () => {
      const st = this.db.prepare('UPDATE skills SET sequence = ? WHERE id = ?');
      ids.forEach((id, i) => st.run(i + 1, id));
    });
  }

  /**
   * Turn a family reference into the family's name as written in the library ('' if no such family).
   * Accepts a name, or older "Category|Subcategory|Family" / "Category › Subcategory › Family" forms.
   * A step can't lead to its own family.
   */
  resolveFamily(ref, from = {}) {
    const want = normName(lastPart(ref));
    if (!want) return '';
    const hit = this.db.prepare('SELECT family FROM skills ORDER BY sequence, sort_order').all()
      .find((x) => normName(x.family) === want);
    if (!hit || (from.family && famKey(hit.family) === famKey(from.family))) return '';
    return hit.family.trim();
  }

  /** Fill in "Leads to" for "Try X" steps whose X matches an existing skill family (only where it's empty). */
  autoLinkTry(onlyId) {
    const rows = this.db.prepare("SELECT * FROM skills WHERE leads_to = '' AND lower(name) LIKE '%try %'").all()
      .filter((r) => !onlyId || r.id === onlyId);
    let n = 0;
    for (const r of rows) {
      const m = r.name.match(/try\s+(.+)$/i);
      const key = m && this.resolveFamily(m[1], r);
      if (key) { this.db.prepare('UPDATE skills SET leads_to = ? WHERE id = ?').run(key, r.id); n++; }
    }
    return n;
  }

  // ---------- Settings ----------
  getSettings() {
    const rows = this.db.prepare("SELECT key, value FROM settings WHERE key LIKE 'app.%'").all();
    const s = { videoBoardAge: 13, badges: DEFAULT_BADGES };
    for (const r of rows) if (r.key === 'app.badges') s.badges = JSON.parse(r.value);
    for (const r of rows) if (r.key === 'app.videoBoardAge') s.videoBoardAge = Number(r.value) || 0;
    return s;
  }

  setSettings(input) {
    if ('videoBoardAge' in input) {
      const n = Math.max(0, Math.min(99, Number(input.videoBoardAge) || 0));
      this.db.prepare("INSERT INTO settings (key, value) VALUES ('app.videoBoardAge', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(n));
    }
    if (Array.isArray(input.badges)) {
      const cur = this.getSettings().badges;
      const badges = DEFAULT_BADGES.map((_, i) => ({
        name: str(input.badges[i]?.name) || cur[i].name,
        need: Math.max(0, Math.min(999, Math.round(Number(input.badges[i]?.need) || 0))),
      }));
      this.db.prepare("INSERT INTO settings (key, value) VALUES ('app.badges', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify(badges));
    }
    return this.getSettings();
  }

  // ---------- Athletes ----------
  getAthlete(id) { return this.db.prepare('SELECT * FROM athletes WHERE id = ?').get(id); }

  createAthlete(input) {
    const name = str(input.name);
    if (!name) throw httpError(400, 'Athlete name is required');
    const id = str(input.id) || nextId(this.db, 'athletes', 'A', 2);
    const order = (this.db.prepare('SELECT MAX(sort_order) AS m FROM athletes').get().m ?? 0) + 1;
    this.db.prepare('INSERT INTO athletes (id, name, group_notes, age, view_style, sort_order) VALUES (?,?,?,?,?,?)')
      .run(id, name, str(input.group_notes), str(input.age), viewStyle(input.view_style), input.sort_order ?? order);
    return this.getAthlete(id);
  }

  updateAthlete(id, input) {
    const a = this.getAthlete(id);
    if (!a) throw httpError(404, 'Athlete not found');
    const next = { ...a, ...input };
    if (!str(next.name)) throw httpError(400, 'Athlete name is required');
    this.db.prepare('UPDATE athletes SET name = ?, group_notes = ?, age = ?, view_style = ? WHERE id = ?')
      .run(str(next.name), str(next.group_notes), str(next.age), viewStyle(next.view_style), id);
    return this.getAthlete(id);
  }

  // ---------- Coach notes per athlete: working skills, working combos, routine ----------
  listNotes(athleteId) {
    return this.db.prepare('SELECT * FROM athlete_notes WHERE athlete_id = ? ORDER BY sort_order, id').all(athleteId)
      .map((n) => ({ ...n, done: !!n.done, videos: parseVideos(n.videos) }));
  }

  saveNote(athleteId, input, id = null) {
    if (!this.getAthlete(athleteId)) throw httpError(404, 'Athlete not found');
    const kind = noteKind(input.kind);
    const title = str(input.title);
    const notes = String(input.notes ?? '').replace(/\r\n/g, '\n').trim();
    if (!title && !notes) throw httpError(400, 'Give the note a title or some notes');
    if (id) {
      const cur = this.db.prepare('SELECT * FROM athlete_notes WHERE id = ? AND athlete_id = ?').get(id, athleteId);
      if (!cur) throw httpError(404, 'Note not found');
      this.db.prepare("UPDATE athlete_notes SET kind = ?, title = ?, notes = ?, video_url = ?, combo_id = ?, skill_id = ?, videos = ?, done = ?, updated_at = datetime('now') WHERE id = ?")
        .run(kind, title, notes, str(input.video_url ?? cur.video_url), str(input.combo_id ?? cur.combo_id), str(input.skill_id ?? cur.skill_id),
          'videos' in input ? JSON.stringify(parseVideos(input.videos)) : cur.videos, input.done === undefined ? cur.done : (input.done ? 1 : 0), id);
    } else {
      const order = (this.db.prepare('SELECT MAX(sort_order) AS m FROM athlete_notes WHERE athlete_id = ?').get(athleteId).m ?? 0) + 1;
      id = Number(this.db.prepare('INSERT INTO athlete_notes (athlete_id, kind, title, notes, video_url, combo_id, skill_id, videos, done, sort_order) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(athleteId, kind, title, notes, str(input.video_url), str(input.combo_id), str(input.skill_id), JSON.stringify(parseVideos(input.videos)), input.done ? 1 : 0, order).lastInsertRowid);
    }
    return this.listNotes(athleteId);
  }

  setNoteDone(id, done) {
    const n = this.db.prepare('SELECT athlete_id FROM athlete_notes WHERE id = ?').get(id);
    if (!n) throw httpError(404, 'Note not found');
    this.db.prepare("UPDATE athlete_notes SET done = ?, updated_at = datetime('now') WHERE id = ?").run(done ? 1 : 0, id);
    return this.listNotes(n.athlete_id);
  }

  deleteNote(id) {
    const n = this.db.prepare('SELECT athlete_id FROM athlete_notes WHERE id = ?').get(id);
    if (!n) throw httpError(404, 'Note not found');
    this.db.prepare('DELETE FROM athlete_notes WHERE id = ?').run(id);
    return this.listNotes(n.athlete_id);
  }

  allNotes() { return this.db.prepare('SELECT * FROM athlete_notes ORDER BY athlete_id, sort_order, id').all(); }

  // ---------- Private athlete links (no password; only that athlete's page) ----------
  shareToken(id, regenerate = false) {
    const a = this.getAthlete(id);
    if (!a) throw httpError(404, 'Athlete not found');
    if (a.share_token && !regenerate) return a.share_token;
    const token = randomBytes(18).toString('base64url');
    this.db.prepare('UPDATE athletes SET share_token = ? WHERE id = ?').run(token, id);
    return token;
  }

  athleteByToken(token) {
    if (!token || String(token).length < 16) return null;
    return this.db.prepare("SELECT * FROM athletes WHERE share_token = ? AND share_token != ''").get(String(token)) || null;
  }

  /** What an athlete sees through their private link: their workout and notes plus the library it refers to. */
  publicView(token) {
    const a = this.athleteByToken(token);
    if (!a) throw httpError(404, 'This link doesn’t work any more. Ask your coach for a new one.');
    const w = this.getWorkout(a.id);
    const hide = ['film_status', 'film_assignee', 'film_note', 'review_notes', 'source_page'];
    return {
      athlete: { id: a.id, name: a.name, age: a.age, group_notes: a.group_notes, view_style: a.view_style },
      workout: { ...w, history: [], notes: w.notes.filter((n) => !n.done) },
      skills: this.snapshot().skills.map((s) => Object.fromEntries(Object.entries(s).filter(([k]) => !hide.includes(k)))),
      combos: this.listCombos().map(({ film_status, film_assignee, film_note, ...c }) => c),
      settings: this.getSettings(),
    };
  }

  publicProgress(token, itemType, itemId, done) {
    const a = this.athleteByToken(token);
    if (!a) throw httpError(404, 'Link not found');
    const w = this.getWorkout(a.id);
    const assigned = itemType === 'skill' ? w.skill_ids.includes(itemId) : w.combos.some((c) => c.id === itemId);
    if (!assigned) throw httpError(403, 'Not on this athlete’s list');
    return this.setProgress(a.id, itemType, itemId, done);
  }

  /** Through their own link an athlete can say they tried or completed a badge trick; only a coach can mark it perfected. */
  publicStep(token, skillId, level) {
    const a = this.athleteByToken(token);
    if (!a) throw httpError(404, 'Link not found');
    if (!this.getSkill(skillId)?.badge) throw httpError(403, 'Not a badge trick');
    if (Number(level) > 2) throw httpError(403, 'Only your coach can mark a trick perfected');
    if ((this.stepLevels(a.id)[a.id]?.[skillId] || 0) === 3) throw httpError(403, 'Your coach already marked this one perfected');
    return this.setStep(a.id, skillId, level);
  }

  /** Remember when this athlete's checklist was last printed / made into a PDF. */
  markPrinted(id) {
    if (!this.getAthlete(id)) throw httpError(404, 'Athlete not found');
    this.db.prepare("UPDATE athletes SET last_printed_at = datetime('now') WHERE id = ?").run(id);
    return this.getAthlete(id);
  }

  deleteAthlete(id) { return this.db.prepare('DELETE FROM athletes WHERE id = ?').run(id).changes > 0; }

  // ---------- Combos ----------
  listCombos() {
    const cps = this.db.prepare('SELECT * FROM combo_checkpoints').all();
    const after = this.db.prepare('SELECT * FROM combo_after').all();
    return this.db.prepare('SELECT * FROM combos ORDER BY sort_order, id').all().map((c) => ({
      ...c,
      checkpoints: cps.filter((x) => x.combo_id === c.id).map((x) => x.skill_id),
      // other combos/routines this one is ready after
      after_combos: after.filter((x) => x.combo_id === c.id).map((x) => x.after_combo_id),
    }));
  }

  getCombo(id) { return this.listCombos().find((c) => c.id === id); }

  setCheckpoints(comboId, skillIds) {
    this.db.prepare('DELETE FROM combo_checkpoints WHERE combo_id = ?').run(comboId);
    const st = this.db.prepare('INSERT OR IGNORE INTO combo_checkpoints (combo_id, skill_id) VALUES (?, ?)');
    for (const sid of skillIds || []) {
      if (this.getSkill(sid)) st.run(comboId, sid);
    }
  }

  setAfterCombos(comboId, ids) {
    this.db.prepare('DELETE FROM combo_after WHERE combo_id = ?').run(comboId);
    const st = this.db.prepare('INSERT OR IGNORE INTO combo_after (combo_id, after_combo_id) VALUES (?, ?)');
    for (const cid of ids || []) {
      if (cid !== comboId && this.db.prepare('SELECT 1 FROM combos WHERE id = ?').get(cid)) st.run(comboId, cid);
    }
  }

  createCombo(input) {
    const name = str(input.name);
    if (!name) throw httpError(400, 'Combo name is required');
    const id = str(input.id) || nextId(this.db, 'combos', 'C', 3);
    if (this.getCombo(id)) throw httpError(409, `Combo ${id} already exists`);
    const order = (this.db.prepare('SELECT MAX(sort_order) AS m FROM combos').get().m ?? 0) + 1;
    tx(this.db, () => {
      this.db.prepare('INSERT INTO combos (id, name, kind, video_url, notes, film_status, film_assignee, film_note, sort_order) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(id, name, input.kind === 'routine' ? 'routine' : 'combo', str(input.video_url), str(input.notes),
          normalizeFilm(input.film_status), str(input.film_assignee), str(input.film_note), order);
      this.setCheckpoints(id, input.checkpoints);
      this.setAfterCombos(id, input.after_combos);
    });
    return this.getCombo(id);
  }

  updateCombo(id, input) {
    const c = this.getCombo(id);
    if (!c) throw httpError(404, 'Combo not found');
    const next = { ...c, ...input };
    if (!str(next.name)) throw httpError(400, 'Combo name is required');
    tx(this.db, () => {
      this.db.prepare('UPDATE combos SET name = ?, kind = ?, video_url = ?, notes = ?, film_status = ?, film_assignee = ?, film_note = ? WHERE id = ?')
        .run(str(next.name), next.kind === 'routine' ? 'routine' : 'combo', str(next.video_url), str(next.notes),
          normalizeFilm(next.film_status), str(next.film_assignee), str(next.film_note), id);
      if ('checkpoints' in input) this.setCheckpoints(id, input.checkpoints);
      if ('after_combos' in input) this.setAfterCombos(id, input.after_combos);
    });
    return this.getCombo(id);
  }

  deleteCombo(id) {
    return tx(this.db, () => {
      this.db.prepare("DELETE FROM progress WHERE item_type = 'combo' AND item_id = ?").run(id);
      return this.db.prepare('DELETE FROM combos WHERE id = ?').run(id).changes > 0;
    });
  }

  // ---------- Workouts (per athlete) ----------
  getWorkout(athleteId) {
    if (!this.getAthlete(athleteId)) throw httpError(404, 'Athlete not found');
    const d = this.db;
    return {
      athlete_id: athleteId,
      skill_ids: d.prepare('SELECT skill_id FROM skill_assignments WHERE athlete_id = ?').all(athleteId).map((r) => r.skill_id),
      // when each item was first given to this athlete (kept when the workout is re-saved)
      assigned_at: Object.fromEntries([
        ...d.prepare('SELECT skill_id AS id, assigned_at FROM skill_assignments WHERE athlete_id = ?').all(athleteId).map((r) => [`skill:${r.id}`, r.assigned_at]),
        ...d.prepare('SELECT combo_id AS id, assigned_at FROM combo_assignments WHERE athlete_id = ?').all(athleteId).map((r) => [`combo:${r.id}`, r.assigned_at]),
      ]),
      combos: d.prepare('SELECT combo_id, source FROM combo_assignments WHERE athlete_id = ?').all(athleteId)
        .map((r) => ({ id: r.combo_id, source: r.source })),
      last_printed_at: this.getAthlete(athleteId).last_printed_at || '',
      notes: this.listNotes(athleteId),
      history: d.prepare('SELECT item_type, item_id, item_name, action, at FROM assignment_log WHERE athlete_id = ? ORDER BY id DESC LIMIT 300').all(athleteId),
      dismissed_ids: d.prepare('SELECT combo_id FROM combo_dismissals WHERE athlete_id = ?').all(athleteId).map((r) => r.combo_id),
      progress: d.prepare('SELECT item_type, item_id, completed_at FROM progress WHERE athlete_id = ?').all(athleteId),
      steps: this.stepLevels(athleteId)[athleteId] || {},
    };
  }

  /**
   * Save a workout for one athlete.
   * mode 'replace' — the athlete's assignment becomes exactly this set.
   * mode 'add'     — merge into what the athlete already has.
   * Suggested combos: any combo whose checkpoint is in the athlete's skill set is auto-added
   * unless the coach has dismissed it for this athlete.
   */
  saveWorkout(athleteId, { skill_ids = [], combo_ids = [], dismissed_ids = [], mode = 'replace' }) {
    if (!this.getAthlete(athleteId)) throw httpError(404, `Athlete ${athleteId} not found`);
    const d = this.db;
    tx(d, () => {
      const validSkills = new Set(d.prepare('SELECT id FROM skills').all().map((r) => r.id));
      const validCombos = new Set(d.prepare('SELECT id FROM combos').all().map((r) => r.id));
      const cur = this.getWorkout(athleteId);
      let skills = new Set(skill_ids.filter((s) => validSkills.has(s)));
      let combos = new Set(combo_ids.filter((c) => validCombos.has(c)));
      let dismissed = new Set(dismissed_ids.filter((c) => validCombos.has(c)));
      if (mode === 'add') {
        cur.skill_ids.forEach((s) => skills.add(s));
        cur.combos.forEach((c) => { if (!dismissed.has(c.id)) combos.add(c.id); });
        cur.dismissed_ids.forEach((c) => { if (!combos.has(c)) dismissed.add(c); });
      }
      for (const c of combos) dismissed.delete(c);
      // auto-suggest
      const cps = d.prepare('SELECT combo_id, skill_id FROM combo_checkpoints').all();
      const after = d.prepare('SELECT combo_id, after_combo_id FROM combo_after').all();
      const suggested = new Set(cps.filter((x) => skills.has(x.skill_id)).map((x) => x.combo_id));
      for (const c of suggested) if (!dismissed.has(c)) combos.add(c);
      // Combos/routines ready after another combo the athlete has (repeat for chains: combo → bigger combo → routine).
      for (let changed = true; changed;) {
        changed = false;
        for (const x of after) {
          if (combos.has(x.after_combo_id) && !suggested.has(x.combo_id)) {
            suggested.add(x.combo_id);
            if (!dismissed.has(x.combo_id) && !combos.has(x.combo_id)) { combos.add(x.combo_id); changed = true; }
          }
        }
      }

      // History: what was added / removed, and keep the original assigned date for what stays.
      const prevDates = cur.assigned_at || {};
      const name = (type, id) => {
        if (type === 'combo') return d.prepare('SELECT name FROM combos WHERE id = ?').get(id)?.name || id;
        const r = d.prepare('SELECT family, name, target FROM skills WHERE id = ?').get(id);
        return r ? `${r.family}: ${r.name}${r.target ? ' – ' + r.target : ''}` : id;
      };
      const log = d.prepare('INSERT INTO assignment_log (athlete_id, item_type, item_id, item_name, action) VALUES (?, ?, ?, ?, ?)');
      const oldSkills = new Set(cur.skill_ids);
      const oldCombos = new Set(cur.combos.map((c) => c.id));
      for (const s of skills) if (!oldSkills.has(s)) log.run(athleteId, 'skill', s, name('skill', s), 'added');
      for (const s of oldSkills) if (!skills.has(s)) log.run(athleteId, 'skill', s, name('skill', s), 'removed');
      for (const c of combos) if (!oldCombos.has(c)) log.run(athleteId, 'combo', c, name('combo', c), 'added');
      for (const c of oldCombos) if (!combos.has(c)) log.run(athleteId, 'combo', c, name('combo', c), 'removed');

      d.prepare('DELETE FROM skill_assignments WHERE athlete_id = ?').run(athleteId);
      d.prepare('DELETE FROM combo_assignments WHERE athlete_id = ?').run(athleteId);
      d.prepare('DELETE FROM combo_dismissals WHERE athlete_id = ?').run(athleteId);
      const ins = d.prepare("INSERT INTO skill_assignments (athlete_id, skill_id, assigned_at) VALUES (?, ?, COALESCE(?, datetime('now')))");
      for (const s of skills) ins.run(athleteId, s, prevDates[`skill:${s}`] || null);
      const insC = d.prepare("INSERT INTO combo_assignments (athlete_id, combo_id, source, assigned_at) VALUES (?, ?, ?, COALESCE(?, datetime('now')))");
      for (const c of combos) insC.run(athleteId, c, suggested.has(c) ? 'suggested' : 'manual', prevDates[`combo:${c}`] || null);
      const insD = d.prepare('INSERT INTO combo_dismissals (athlete_id, combo_id) VALUES (?, ?)');
      for (const c of dismissed) insD.run(athleteId, c);
    });
    return this.getWorkout(athleteId);
  }

  setProgress(athleteId, itemType, itemId, done) {
    if (!this.getAthlete(athleteId)) throw httpError(404, 'Athlete not found');
    if (!['skill', 'combo'].includes(itemType)) throw httpError(400, 'Invalid item type');
    if (done) {
      this.db.prepare('INSERT OR IGNORE INTO progress (athlete_id, item_type, item_id) VALUES (?, ?, ?)')
        .run(athleteId, itemType, itemId);
    } else {
      this.db.prepare('DELETE FROM progress WHERE athlete_id = ? AND item_type = ? AND item_id = ?')
        .run(athleteId, itemType, itemId);
    }
    return this.getWorkout(athleteId);
  }

  /** Step reached per athlete and skill: { A01: { S001: 3 } }. "Completed it" is the same as the checklist's tick. */
  stepLevels(athleteId = '', badgeOnly = false) {
    const out = {};
    const rows = this.db.prepare(`SELECT x.athlete_id, x.skill_id, MAX(x.step) AS step FROM (
        SELECT athlete_id, skill_id, step FROM skill_steps
        UNION ALL SELECT athlete_id, item_id, 2 FROM progress WHERE item_type = 'skill') x
      JOIN skills s ON s.id = x.skill_id WHERE (? = '' OR x.athlete_id = ?) AND (? = 0 OR s.badge != '')
      GROUP BY x.athlete_id, x.skill_id`).all(athleteId, athleteId, badgeOnly ? 1 : 0);
    for (const r of rows) (out[r.athlete_id] ||= {})[r.skill_id] = r.step;
    return out;
  }

  /** Set how far an athlete is on a trick: 0 not started, 1 tried it, 2 completed it, 3 perfected it (the coach's call). */
  setStep(athleteId, skillId, level) {
    if (!this.getAthlete(athleteId)) throw httpError(404, 'Athlete not found');
    if (!this.getSkill(skillId)) throw httpError(404, 'Skill not found');
    const n = Number(level);
    if (![0, 1, 2, 3].includes(n)) throw httpError(400, 'Step must be 0 to 3');
    const d = this.db;
    tx(d, () => {
      const add = (step) => d.prepare('INSERT OR IGNORE INTO skill_steps (athlete_id, skill_id, step) VALUES (?, ?, ?)').run(athleteId, skillId, step);
      const drop = (step) => d.prepare('DELETE FROM skill_steps WHERE athlete_id = ? AND skill_id = ? AND step = ?').run(athleteId, skillId, step);
      if (n >= 1) add(1); else drop(1);
      if (n >= 3) add(3); else drop(3);
      if (n >= 2) d.prepare("INSERT OR IGNORE INTO progress (athlete_id, item_type, item_id) VALUES (?, 'skill', ?)").run(athleteId, skillId);
      else d.prepare("DELETE FROM progress WHERE athlete_id = ? AND item_type = 'skill' AND item_id = ?").run(athleteId, skillId);
    });
    return this.getWorkout(athleteId);
  }

  // ---------- Templates ----------
  createTemplate({ name, description = '', skill_ids = [], combo_ids = [], dismissed_ids = [] }) {
    if (!str(name)) throw httpError(400, 'Template name is required');
    const r = this.db.prepare('INSERT INTO templates (name, description, skill_ids, combo_ids, dismissed_ids) VALUES (?,?,?,?,?)')
      .run(str(name), str(description), JSON.stringify(skill_ids), JSON.stringify(combo_ids), JSON.stringify(dismissed_ids));
    return Number(r.lastInsertRowid);
  }

  updateTemplate(id, input) {
    const t = this.db.prepare('SELECT * FROM templates WHERE id = ?').get(id);
    if (!t) throw httpError(404, 'Template not found');
    const n = {
      name: 'name' in input ? str(input.name) : t.name,
      description: 'description' in input ? str(input.description) : t.description,
      skill_ids: 'skill_ids' in input ? JSON.stringify(input.skill_ids) : t.skill_ids,
      combo_ids: 'combo_ids' in input ? JSON.stringify(input.combo_ids) : t.combo_ids,
      dismissed_ids: 'dismissed_ids' in input ? JSON.stringify(input.dismissed_ids) : t.dismissed_ids,
    };
    if (!n.name) throw httpError(400, 'Template name is required');
    this.db.prepare('UPDATE templates SET name=?, description=?, skill_ids=?, combo_ids=?, dismissed_ids=? WHERE id=?')
      .run(n.name, n.description, n.skill_ids, n.combo_ids, n.dismissed_ids, id);
  }

  deleteTemplate(id) { return this.db.prepare('DELETE FROM templates WHERE id = ?').run(id).changes > 0; }

  // ---------- Bulk data (import / export) ----------
  allAssignments() {
    const d = this.db;
    return {
      skills: d.prepare('SELECT * FROM skill_assignments ORDER BY athlete_id').all(),
      combos: d.prepare('SELECT * FROM combo_assignments ORDER BY athlete_id').all(),
      dismissals: d.prepare('SELECT * FROM combo_dismissals ORDER BY athlete_id').all(),
      progress: d.prepare('SELECT * FROM progress ORDER BY athlete_id').all(),
      steps: d.prepare('SELECT * FROM skill_steps ORDER BY athlete_id, skill_id, step').all(),
    };
  }

  /**
   * Import parsed workbook data. With replace=true, the library, roster and combos are wiped first
   * (assignments/progress referencing removed rows are cascaded away). Otherwise rows are upserted by ID.
   */
  importData(data, { replace = false } = {}) {
    const d = this.db;
    const counts = { skills: 0, athletes: 0, combos: 0, assignments: 0, progress: 0, templates: 0 };
    tx(d, () => {
      if (replace) {
        d.exec('DELETE FROM skill_steps; DELETE FROM progress; DELETE FROM combo_dismissals; DELETE FROM combo_assignments; DELETE FROM skill_assignments; DELETE FROM combo_checkpoints; DELETE FROM combo_after; DELETE FROM combos; DELETE FROM athletes; DELETE FROM skills;');
        if (data.templates) d.exec('DELETE FROM templates');
      }
      (data.skills || []).forEach((raw, i) => {
        if (!str(raw.id)) return;
        const s = normalizeSkill({ prerequisites: [], sort_order: i + 1, ...raw });
        if (!s.name || !s.category) {
          // Partial row (e.g. only ID + Video URL): update just those columns of an existing skill.
          const cur = this.getSkill(str(raw.id));
          const part = normalizeSkill(raw);
          delete part.name; delete part.category; delete part.sort_order;
          const keys = Object.keys(part);
          if (!cur || !keys.length) return;
          d.prepare(`UPDATE skills SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...Object.values(part), cur.id);
          counts.skills++;
          return;
        }
        // Existing rows: only overwrite columns the spreadsheet actually has, so e.g. videos or
        // "Leads to" links added in the app survive importing an older workbook without those columns.
        const upd = SKILL_FIELDS.filter((f) => f in raw || f === 'sort_order');
        d.prepare(`INSERT INTO skills (id, ${SKILL_FIELDS.join(',')}) VALUES (?, ${SKILL_FIELDS.map(() => '?').join(',')})
          ON CONFLICT(id) DO UPDATE SET ${upd.map((f) => `${f}=excluded.${f}`).join(', ')}`)
          .run(str(raw.id), ...SKILL_FIELDS.map((f) => s[f] ?? (['sequence', 'sort_order', 'badge_order'].includes(f) ? 0 : '')));
        counts.skills++;
      });
      // second pass: "Leads to" may name families that were only just imported
      for (const raw of data.skills || []) {
        if (!str(raw.id) || !str(raw.leads_to)) continue;
        const sk = this.getSkill(str(raw.id));
        if (sk) this.db.prepare('UPDATE skills SET leads_to = ? WHERE id = ?').run(this.resolveFamily(raw.leads_to, sk), sk.id);
      }
      if ((data.skills || []).length) this.autoLinkTry();
      if ((data.skills || []).some((r) => 'sequence' in r || 'family' in r)) this.renumberFamilies();
      (data.athletes || []).forEach((a, i) => {
        if (!str(a.id) || !str(a.name)) return;
        const vs = 'view_style' in a;
        d.prepare(`INSERT INTO athletes (id, name, group_notes, age, sort_order${vs ? ', view_style' : ''}) VALUES (?,?,?,?,?${vs ? ',?' : ''})
          ON CONFLICT(id) DO UPDATE SET name=excluded.name, group_notes=excluded.group_notes, age=excluded.age, sort_order=excluded.sort_order${vs ? ', view_style=excluded.view_style' : ''}`)
          .run(str(a.id), str(a.name), str(a.group_notes), str(a.age), i + 1, ...(vs ? [viewStyle(a.view_style)] : []));
        counts.athletes++;
      });
      (data.combos || []).forEach((c, i) => {
        if (!str(c.id) || !str(c.name)) return;
        const extra = ['film_status', 'film_assignee', 'film_note'].filter((f) => f in c);
        d.prepare(`INSERT INTO combos (id, name, kind, video_url, notes, sort_order${extra.map((f) => ', ' + f).join('')}) VALUES (?,?,?,?,?,?${extra.map(() => ',?').join('')})
          ON CONFLICT(id) DO UPDATE SET name=excluded.name, kind=excluded.kind, video_url=excluded.video_url, notes=excluded.notes, sort_order=excluded.sort_order${extra.map((f) => `, ${f}=excluded.${f}`).join('')}`)
          .run(str(c.id), str(c.name), c.kind === 'routine' ? 'routine' : 'combo', str(c.video_url), str(c.notes), i + 1,
            ...extra.map((f) => (f === 'film_status' ? normalizeFilm(c[f]) : str(c[f]))));
        this.setCheckpoints(str(c.id), (c.checkpoints || []).filter((t) => !/^C\d+$/i.test(t)));
        counts.combos++;
      });
      // second pass: combos ready after other combos (IDs may refer to combos imported just now)
      for (const c of data.combos || []) {
        if (!str(c.id)) continue;
        const ids = [...(c.after_combos || []), ...(c.checkpoints || []).filter((t) => /^C\d+$/i.test(t))].map((t) => String(t).toUpperCase());
        if ('after_combos' in c || ids.length) this.setAfterCombos(str(c.id), ids);
      }
      const has = (t, id) => !!d.prepare(`SELECT 1 FROM ${t} WHERE id = ?`).get(id);
      for (const a of data.skillAssignments || []) {
        if (has('athletes', a.athlete_id) && has('skills', a.skill_id)) {
          d.prepare('INSERT OR IGNORE INTO skill_assignments (athlete_id, skill_id) VALUES (?, ?)').run(a.athlete_id, a.skill_id);
          counts.assignments++;
        }
      }
      for (const a of data.comboAssignments || []) {
        if (has('athletes', a.athlete_id) && has('combos', a.combo_id)) {
          if (a.status === 'dismissed') {
            d.prepare('INSERT OR IGNORE INTO combo_dismissals (athlete_id, combo_id) VALUES (?, ?)').run(a.athlete_id, a.combo_id);
          } else {
            d.prepare('INSERT OR IGNORE INTO combo_assignments (athlete_id, combo_id, source) VALUES (?, ?, ?)')
              .run(a.athlete_id, a.combo_id, a.source === 'suggested' ? 'suggested' : 'manual');
          }
          counts.assignments++;
        }
      }
      for (const p of data.progress || []) {
        if (!has('athletes', p.athlete_id) || !['skill', 'combo'].includes(p.item_type)) continue;
        d.prepare('INSERT OR IGNORE INTO progress (athlete_id, item_type, item_id, completed_at) VALUES (?, ?, ?, ?)')
          .run(p.athlete_id, p.item_type, str(p.item_id), str(p.completed_at) || new Date().toISOString());
        counts.progress++;
      }
      for (const p of data.steps || []) {
        if (!has('athletes', p.athlete_id) || !has('skills', p.skill_id) || !['1', '3'].includes(str(p.step))) continue;
        d.prepare('INSERT OR IGNORE INTO skill_steps (athlete_id, skill_id, step, at) VALUES (?, ?, ?, ?)')
          .run(p.athlete_id, str(p.skill_id), Number(p.step), str(p.at) || new Date().toISOString());
      }
      if (data.athleteNotes) {
        if (replace) d.exec('DELETE FROM athlete_notes');
        for (const n of data.athleteNotes) {
          if (!has('athletes', n.athlete_id) || !(str(n.title) || str(n.notes))) continue;
          // same athlete + type + title = same note (update it rather than adding a copy)
          const ex = d.prepare('SELECT id FROM athlete_notes WHERE athlete_id = ? AND kind = ? AND title = ?').get(n.athlete_id, noteKind(n.kind), str(n.title));
          this.saveNote(n.athlete_id, { ...n, done: /^(yes|true|1|done)$/i.test(str(n.done)) }, ex?.id || null);
        }
      }
      for (const t of data.templates || []) {
        if (!str(t.name)) continue;
        // A template with the same name is updated, not duplicated, so re-importing is safe.
        const existing = d.prepare('SELECT id FROM templates WHERE lower(name) = lower(?)').get(str(t.name));
        if (existing) this.updateTemplate(existing.id, t);
        else this.createTemplate(t);
        counts.templates++;
      }
    });
    return counts;
  }
}

export function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}
