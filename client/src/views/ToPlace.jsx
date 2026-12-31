import { useMemo, useState } from 'react';
import { api } from '../api.js';
import { Empty, FamilySelect, Icon, SearchBox, Seg, VideoModal, useApp } from '../components.jsx';
import { SkillEditor } from './Library.jsx';
import { CATEGORIES, difficulty, familyHomes, famId, matchesSearch, skillLabel } from '../util.js';

export const TO_PLACE_SUB = 'Encycropedia (to place)';
const isNewEnc = (s) => s.subcategory === TO_PLACE_SUB;

/**
 * Library skills that don't have a level (difficulty) yet, e.g. tricks just added from the Encycropedia.
 * Give each one a level and move it into a progression (skill family) from here.
 */
export default function ToPlace() {
  const { skills, run } = useApp();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [only, setOnly] = useState('all'); // all | new | unplaced
  const [kept, setKept] = useState(() => new Set()); // rows done this visit stay on screen (ticked)
  const [video, setVideo] = useState(null);
  const [editing, setEditing] = useState(null);
  const homes = useMemo(() => familyHomes(skills), [skills]);

  const waiting = (s) => difficulty(s) === null || isNewEnc(s);
  const list = useMemo(() => skills.filter((s) => (waiting(s) || kept.has(s.id)) &&
    (cat === 'all' || s.category === cat) && matchesSearch(s, q) &&
    (only === 'all' || (only === 'new' && s.source_page === 'Encycropedia') || (only === 'unplaced' && isNewEnc(s))))
    .sort((a, b) => Number(isNewEnc(b)) - Number(isNewEnc(a)) || a.category.localeCompare(b.category) || a.family.localeCompare(b.family) || a.sort_order - b.sort_order),
  [skills, cat, q, only, kept]);
  const counts = { noLevel: skills.filter((s) => difficulty(s) === null).length, unplaced: skills.filter(isNewEnc).length };

  const keep = (id) => setKept((k) => new Set(k).add(id));
  async function setLevel(s, level) {
    keep(s.id);
    await run(() => api.updateSkill(s.id, { level }), level ? `${s.name}: level ${level}` : `${s.name}: level cleared`);
  }
  async function moveTo(s, family) {
    if (!family) return;
    keep(s.id);
    const home = homes.get(famId({ family }));
    const body = { family };
    if (isNewEnc(s) && home) { body.subcategory = home.subcategory; body.category = home.category; }
    await run(() => api.updateSkill(s.id, body), `${s.name} added to the end of ${home?.name || family}`);
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>To place</h1>
          <p className="muted">Library skills without a level yet: {counts.noLevel} without a level · {counts.unplaced} new Encycropedia tricks not in a progression yet.
            Give each a level and choose the progression it belongs to (it goes to the end; reorder it in the Master Library).</p>
        </div>
      </div>
      <div className="toolbar sticky">
        <SearchBox value={q} onChange={setQ} placeholder="Search…" />
        <Seg value={cat} onChange={setCat} options={[{ value: 'all', label: 'All' }, ...CATEGORIES.map((c) => ({ value: c, label: c }))]} />
        <select className="select" value={only} onChange={(e) => setOnly(e.target.value)} aria-label="Show">
          <option value="all">All without a level</option>
          <option value="unplaced">New, not in a progression yet</option>
          <option value="new">Everything from the Encycropedia</option>
        </select>
      </div>

      {list.length === 0 && <Empty title="Nothing waiting">Every skill here has a level and a progression.</Empty>}

      <ul className="skill-list place-list">
        {list.map((s) => {
          const done = !waiting(s);
          return (
            <li key={s.id} className={`skill-row ${done ? 'placed' : ''}`}>
              <div className="skill-main" onClick={() => setEditing(s)}>
                <div className="skill-name">{done && <Icon name="check" size={16} />} {s.name}</div>
                <div className="skill-meta">
                  <span className="pill">{s.id}</span>
                  <span className="tag">{s.category}</span>
                  {s.ijru_level && <span className="tag" title="IJRU level from the Encycropedia">IJRU {s.ijru_level}</span>}
                  <span className={`tag ${isNewEnc(s) ? 'warn' : ''}`}>{isNewEnc(s) ? `Not in a progression (${s.family.replace(/^Encycropedia:\s*/, '')})` : `In ${s.family || 'General'}`}</span>
                </div>
              </div>
              <div className="row-actions place-actions">
                {s.video_url && <button className="icon-btn accent" aria-label={`Play ${s.name}`} onClick={() => setVideo(s)}><Icon name="play" /></button>}
                <select className="select" value={difficulty(s) ?? ''} onChange={(e) => setLevel(s, e.target.value)} aria-label={`Level for ${s.name}`}>
                  <option value="">Level…</option>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={String(n)}>{'★'.repeat(n)} {n}</option>)}
                </select>
                <FamilySelect className="select" label={`Progression for ${s.name}`} skills={skills.filter((x) => !isNewEnc(x))}
                  value={isNewEnc(s) ? '' : s.family} onChange={(fam) => moveTo(s, fam)} />
                <button className="icon-btn" aria-label={`Edit ${s.name}`} onClick={() => setEditing(s)}><Icon name="edit" /></button>
              </div>
            </li>
          );
        })}
      </ul>

      {video && <VideoModal url={video.video_url} more={video.extra_videos} title={skillLabel(video)} onClose={() => setVideo(null)} />}
      {editing && <SkillEditor skill={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
