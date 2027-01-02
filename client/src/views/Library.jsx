import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { showLinked, InstructionalVideo, DiffSelect, DiffStars, Check, Confirm, Disclosure, Empty, Field, GifThumb, Icon, Modal, ReTags, SearchBox, Seg, SortableList, VideoModal, useApp, useOpenSet } from '../components.jsx';
import SkillPicker from '../SkillPicker.jsx';
import NextPicker from '../NextPicker.jsx';
import FamilyVideo from '../FamilyVideo.jsx';
import { duplicateSkill } from '../duplicate.js';
import { isKept, nextLabel, diffMatch, CATEGORIES, REQUIRED_ELEMENTS, reList, buildTree, buildsOnMap, familyHomes, familyKey, familyName, familySkills, homeOf, isVariant, matchesSearch, skillLabel } from '../util.js';

const subKey = (category, subcategory) => `${category}|${subcategory}`;

export default function Library() {
  const { skills, combos, run, skillById } = useApp();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [sub, setSub] = useState('all'); // 'all' or "Category|Subcategory"
  const [flag, setFlag] = useState('all');
  const [diff, setDiff] = useState('any');
  const [editing, setEditing] = useState(null); // skill object or {new defaults}
  const [deleting, setDeleting] = useState(null);
  const [video, setVideo] = useState(null);
  const [famVideo, setFamVideo] = useState(null);
  const [famPlay, setFamPlay] = useState(null);
  const [flat, setFlat] = useState(false); // one long A–Z list instead of sections
  const tree = useOpenSet(['c:Manipulation']);
  const buildsOn = useMemo(() => buildsOnMap(skills), [skills]);

  const comboBySkill = useMemo(() => {
    const m = {};
    combos.forEach((c) => c.checkpoints.forEach((s) => (m[s] ||= []).push(c)));
    return m;
  }, [combos]);

  const homes = useMemo(() => familyHomes(skills), [skills]);
  // Every subcategory in use, by master category: where families live, and where single steps sit (e.g. Doubles).
  const subOptions = useMemo(() => {
    const m = new Map(CATEGORIES.map((c) => [c, new Set()]));
    [...skills].sort((a, b) => a.sort_order - b.sort_order).forEach((s) => {
      for (const x of [homeOf(homes, s), s]) if (x?.subcategory) m.get(x.category)?.add(x.subcategory);
    });
    return [...m].map(([c, set]) => ({ category: c, subs: [...set] })).filter((g) => g.subs.length && (cat === 'all' || g.category === cat));
  }, [skills, homes, cat]);
  // A subcategory shows the whole families that live there, plus any steps filed there from other families.
  const inSub = (s) => [homeOf(homes, s), s].some((x) => x && subKey(x.category, x.subcategory) === sub);
  const filtered = useMemo(() => skills.filter((s) =>
    (sub !== 'all' ? inSub(s) : cat === 'all' || homeOf(homes, s)?.category === cat) && matchesSearch(s, q) && diffMatch(s, diff) &&
    (flag === 'all' || (flag === 'review' && s.review_notes) || (flag === 'video' && s.video_url) ||
      (flag === 'novideo' && !s.video_url) || (flag === 'combo' && comboBySkill[s.id]) || (flag === 're-any' && reList(s).length) || (flag.startsWith('re:') && reList(s).includes(flag.slice(3))))), [skills, homes, cat, sub, q, flag, comboBySkill, diff]);
  const nodes = useMemo(() => buildTree(filtered, skills).filter((c) => c.subs.length), [filtered, skills]);
  const az = useMemo(() => [...filtered].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), [filtered]);
  const searching = q.trim() || flag !== 'all' || diff !== 'any';
  const isOpen = (k) => searching || tree.isOpen(k);
  // With a subcategory picked, its sections open by themselves and the families can still be opened one by one.
  const sectionOpen = (k) => sub !== 'all' || isOpen(k);
  // Steps can only be reordered when the whole family is showing.
  const canOrder = (f) => !searching && (sub === 'all' || f.skills.length === familySkills(skills, f.name).length);

  const allKeys = nodes.flatMap((c) => [c.key, ...c.subs.flatMap((s) => [s.key, ...s.families.map((f) => f.key)])]);

  // Follow a "Next" link: clear the filters, open that family and show it.
  const [jump, setJump] = useState(null);
  const goNext = (sk) => { setQ(''); setCat('all'); setSub('all'); setFlag('all'); setDiff('any'); setJump({ fam: familyName(sk.leads_to).toLowerCase(), id: sk.next_skill }); };
  useEffect(() => {
    if (!jump || searching || cat !== 'all' || sub !== 'all') return;
    for (const c of nodes) for (const s of c.subs) for (const f of s.families) if (f.name.toLowerCase() === jump.fam) tree.setMany([c.key, s.key, f.key], true);
    setTimeout(() => showLinked(jump), 60);
    setJump(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump, searching, cat, sub, nodes]);

  async function move(family, idx, dir) {
    const ids = family.skills.map((s) => s.id);
    const j = idx + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[idx], ids[j]] = [ids[j], ids[idx]];
    await run(() => api.reorderSkills(ids));
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Master Library</h1>
          <p className="muted">{skills.length} challenges · {filtered.length !== skills.length ? `${filtered.length} shown` : 'all shown'}</p>
        </div>
        <button className="btn primary" onClick={() => setEditing(sub !== 'all' ? { category: sub.split('|')[0], subcategory: sub.split('|')[1] } : { category: cat === 'all' ? 'Manipulation' : cat })}><Icon name="plus" /> Add challenge</button>
      </div>

      <div className="toolbar sticky">
        <SearchBox value={q} onChange={setQ} placeholder="Search name, family, target, notes, ID…" />
        <Seg value={cat} onChange={(v) => { setCat(v); setSub('all'); }} options={[{ value: 'all', label: 'All' }, ...CATEGORIES.map((c) => ({ value: c, label: c }))]} />
        <select className="select" value={sub} onChange={(e) => setSub(e.target.value)} aria-label="Subcategory">
          <option value="all">All subcategories</option>
          {subOptions.map((g) => (
            <optgroup key={g.category} label={g.category}>
              {g.subs.map((x) => <option key={x} value={subKey(g.category, x)}>{x}</option>)}
            </optgroup>
          ))}
        </select>
        <DiffSelect value={diff} onChange={setDiff} />
        <select className="select" value={flag} onChange={(e) => setFlag(e.target.value)} aria-label="Filter">
          <option value="all">All challenges</option>
          <option value="review">Needs review</option>
          <option value="video">Has video</option>
          <option value="novideo">Missing video</option>
          <option value="combo">Combo checkpoints</option>
          <optgroup label="Official required elements">
            <option value="re-any">Any required element</option>
            {REQUIRED_ELEMENTS.map((r) => <option key={r} value={`re:${r}`}>Required: {r}</option>)}
          </optgroup>
        </select>
        <Seg value={flat ? 'list' : 'sections'} onChange={(v) => setFlat(v === 'list')} options={[{ value: 'sections', label: 'Sections' }, { value: 'list', label: 'A–Z list' }]} />
        {!searching && !flat && (
          <div className="btn-group">
            <button className="btn ghost sm" onClick={() => tree.setMany(allKeys, true)}>Expand all</button>
            <button className="btn ghost sm" onClick={() => tree.setOpen(new Set())}>Collapse all</button>
          </div>
        )}
      </div>

      {nodes.length === 0 && <Empty title="No challenges match">Try a different search or filter.</Empty>}

      {flat && az.length > 0 && (
        <ul className="skill-list card">
          {az.map((sk) => (
            <li key={sk.id} data-skill={sk.id} className="skill-row">
              <div className="skill-main" onClick={() => setEditing(sk)}>
                <div className="skill-name">{sk.name}{sk.target && <span className="target">{sk.target}</span>}<DiffStars skill={sk} /></div>
                <div className="skill-meta">
                  <span className="tag">{isKept(sk) ? `${sk.category} · not in a section` : `${sk.category} · ${sk.family}`}</span>
                </div>
              </div>
              <div className="row-actions">
                {sk.video_url && <button className="icon-btn accent" aria-label={`Play video of ${sk.name}`} onClick={() => setVideo(sk)}><Icon name="play" /></button>}
                <button className="icon-btn" aria-label={`Edit ${sk.name}`} onClick={() => setEditing(sk)}><Icon name="edit" /></button>
                <button className="icon-btn danger" aria-label={`Delete ${sk.name}`} onClick={() => setDeleting(sk)}><Icon name="trash" /></button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {!flat && nodes.map((c) => (
        <Disclosure key={c.key} level={0} open={sectionOpen(c.key)} onToggle={() => tree.toggle(c.key)}
          className={`cat-${c.name.toLowerCase()}`}
          header={<><h2>{c.name}</h2><span className="count">{c.subs.reduce((n, s) => n + s.families.reduce((m, f) => m + f.skills.length, 0), 0)}</span></>}>
          {c.subs.map((s) => (
            <Disclosure key={s.key} level={1} open={sectionOpen(s.key)} onToggle={() => tree.toggle(s.key)}
              header={<><h3>{s.name}</h3><span className="count">{s.families.reduce((m, f) => m + f.skills.length, 0)}</span></>}>
              {s.families.map((f) => (
                <Disclosure key={f.key} level={2} fam={f.name} open={isOpen(f.key)} onToggle={() => tree.toggle(f.key)}
                  header={<><h4>{f.name}</h4>{buildsOn[familyKey(f.skills[0])] && <span className="tag back">Builds on {buildsOn[familyKey(f.skills[0])].join(', ')}</span>}<span className="count">{f.skills.length}</span>
                    <span className="push" />
                    <InstructionalVideo steps={familySkills(skills, f.name)} name={f.name} onPlay={setFamPlay} />
                    <button className="icon-btn sm" title="Set video times: use one long video for several steps" aria-label={`Set video times for ${f.name}`} onClick={(e) => { e.stopPropagation(); setFamVideo(f); }}>
                      <Icon name="edit" size={16} /></button>
                    <button className="btn ghost sm" onClick={(e) => { e.stopPropagation(); setEditing({ category: c.name, subcategory: s.name, family: f.name }); }}>
                      <Icon name="plus" size={18} /> Add step</button></>}>
                  <SortableList className="skill-list" items={f.skills} enabled={canOrder(f)}
                    onReorder={(ids) => run(() => api.reorderSkills(ids), `${f.name}: new order saved`)}
                    renderItem={(sk, i, { rowProps, grip }) => (
                      <li key={sk.id} data-skill={sk.id} {...rowProps} className={`skill-row ${rowProps.className || ''}`}>
                        {grip}
                        <span className="seq">{i + 1}</span>
                        <div className="skill-main" onClick={() => setEditing(sk)}>
                          <div className="skill-name">{sk.name}{sk.target && <span className="target">{sk.target}</span>}<DiffStars skill={sk} />{isVariant(sk, f) && <span className="tag variant">{sk.category} · {sk.subcategory}</span>}</div>
                          <div className="skill-meta">
                            <span className="pill">{sk.id}</span>
                            {sk.related && <span className="tag">Related: {sk.related}</span>}
                            {sk.prerequisites.length > 0 && <span className="tag">Prereq: {sk.prerequisites.join(', ')}</span>}
                            {sk.extra_videos?.length > 0 && <span className="tag">{sk.extra_videos.length + (sk.video_url ? 1 : 0)} videos</span>}
                            {sk.teaching_notes && <span className="tag">Notes</span>}
                            {sk.review_notes && <span className="tag warn">Review</span>}
                            <ReTags skill={sk} />
                            {sk.leads_to && <button type="button" className="tag next" onClick={(e) => { e.stopPropagation(); goNext(sk); }}>→ Next: {nextLabel(sk, skillById)}</button>}
                            {comboBySkill[sk.id]?.map((cb) => <span key={cb.id} className="tag combo"><Icon name="bolt" size={14} /> {cb.name}</span>)}
                          </div>
                        </div>
                        <div className="row-actions">
                          <GifThumb url={sk.gif_url} title={skillLabel(sk)} size={44} />
                          {sk.video_url && <button className="icon-btn accent" aria-label="Play video" onClick={() => setVideo(sk)}><Icon name="play" /></button>}
                          {canOrder(f) && <>
                            <button className="icon-btn" aria-label="Move up" disabled={i === 0} onClick={() => move(f, i, -1)}><Icon name="up" /></button>
                            <button className="icon-btn" aria-label="Move down" disabled={i === f.skills.length - 1} onClick={() => move(f, i, 1)}><Icon name="down" /></button>
                          </>}
                          <button className="icon-btn" aria-label="Edit" onClick={() => setEditing(sk)}><Icon name="edit" /></button>
                          <button className="icon-btn" aria-label={`Duplicate ${sk.id}`} title="Duplicate (copy right below)"
                            onClick={async () => setEditing(await duplicateSkill(run, skills, sk))}><Icon name="copy" /></button>
                          <button className="icon-btn danger" aria-label="Delete" onClick={() => setDeleting(sk)}><Icon name="trash" /></button>
                        </div>
                      </li>
                    )} />
                </Disclosure>
              ))}
            </Disclosure>
          ))}
        </Disclosure>
      ))}

      {editing && <SkillEditor skill={editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <Confirm text={isKept(deleting)
          ? `Delete “${skillLabel(deleting)}” (${deleting.id}) for good? This also removes its video link and can’t be undone.`
          : `Take “${skillLabel(deleting)}” (${deleting.id}) out of ${deleting.family}? It comes off every athlete’s workout, but the skill and its video stay in the main library under “Kept in main library”.`}
          onConfirm={() => run(() => api.deleteSkill(deleting.id), isKept(deleting) ? 'Deleted for good' : 'Kept in the main library')} onClose={() => setDeleting(null)} />
      )}
      {video && <VideoModal url={video.video_url} more={video.extra_videos} title={skillLabel(video)} onClose={() => setVideo(null)} />}
      {famPlay && <VideoModal url={famPlay.url} title={famPlay.title} onClose={() => setFamPlay(null)} />}
      {famVideo && <FamilyVideo family={famVideo} onClose={() => setFamVideo(null)} />}
    </div>
  );
}

export function SkillEditor({ skill, onClose, onSaved }) {
  const { skills, combos, run } = useApp();
  const isNew = !skill.id;
  const [f, setF] = useState({
    category: 'Manipulation', subcategory: '', family: '', name: '', target: '', level: '', sequence: '',
    prerequisites: [], related: '', video_url: '', video_kind: '', extra_videos: [], ijru_level: '', gif_url: '', teaching_notes: '', common_mistakes: '', review_notes: '', leads_to: '', next_skill: '', required_elements: '', ...skill,
  });
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const subs = [...new Set(skills.filter((s) => s.category === f.category).sort((a, b) => a.sort_order - b.sort_order).map((s) => s.subcategory).filter(Boolean))];
  // Any family can be chosen: a family is one progression across categories (e.g. 360 doubles belong to 360).
  const homes = familyHomes(skills);
  const fams = [...homes.values()].map((h) => h.name).sort((a, b) => a.localeCompare(b));
  // Families with steps in the chosen subcategory are listed first, so they are quick to find.
  const inChosen = (x) => x && x.category === f.category && x.subcategory === f.subcategory;
  const nearFams = f.subcategory ? [...homes].filter(([k, h]) => inChosen(h) || skills.some((s) => inChosen(s) && (s.family || '').trim().toLowerCase() === k)).map(([, h]) => h.name) : [];
  // Steps already in the chosen family, so a new line can go in the right place.
  const famSteps = f.family.trim() ? familySkills(skills, f.family).filter((s) => s.id !== skill.id) : [];
  const [after, setAfter] = useState('end');
  // Combos & routines this trick unlocks (stored on the combo as a readiness checkpoint).
  const [comboIds, setComboIds] = useState(() => combos.filter((c) => skill.id && c.checkpoints.includes(skill.id)).map((c) => c.id));

  // What still has to be filled in. A new challenge needs its whole place in the library: category, subcategory, family and name.
  const missing = !f.name.trim() ? 'Type the trick name'
    : !f.category ? 'Choose a master category'
    : isNew && !String(f.subcategory || '').trim() ? 'Choose a subcategory'
    : !f.family.trim() ? 'Choose a skill family' : '';

  async function save() {
    if (missing) return;
    const body = { ...f };
    // Position is changed with the Step controls (saved straight away), so never send a stale step number.
    delete body.sequence;
    delete body.id; delete body.sort_order;
    const saved = await run(() => (isNew ? api.createSkill(body) : api.updateSkill(skill.id, body)), isNew ? `“${f.name}” added to ${f.family || 'the library'}` : 'Challenge saved');
    if (isNew && after !== 'end' && famSteps.length) {
      const ids = famSteps.map((x) => x.id);
      ids.splice(after === 'start' ? 0 : ids.indexOf(after) + 1, 0, saved.id);
      await run(() => api.reorderSkills(ids));
    }
    // Sync combo checkpoints with the boxes ticked here.
    const sid = isNew ? saved.id : skill.id;
    for (const c of combos) {
      const has = c.checkpoints.includes(sid);
      const want = comboIds.includes(c.id);
      if (has !== want) {
        await run(() => api.updateCombo(c.id, { checkpoints: want ? [...c.checkpoints, sid] : c.checkpoints.filter((x) => x !== sid) }));
      }
    }
    // Let the screen that opened the editor use the new challenge (the Designer ticks it into the workout).
    if (isNew && onSaved && saved?.id) onSaved(saved);
    onClose();
  }

  return (
    <Modal title={isNew ? 'Add challenge' : `Edit ${skill.id}`} onClose={onClose} wide
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button>
        {missing && <span className="muted small">{missing} to save</span>}
        <button className="btn primary" disabled={!!missing} onClick={save}>Save</button></>}>
      <div className="form-grid">
        <Field label="Master category">
          <select className="select" value={f.category} onChange={(e) => setF((x) => ({ ...x, category: e.target.value, subcategory: '' }))}>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="Subcategory">
          <PickOrNew value={f.subcategory} options={subs} placeholder="New subcategory name" what="subcategory"
            onChange={(v) => setF((x) => ({ ...x, subcategory: v }))} />
        </Field>
        <Field label="Skill family">
          <PickOrNew value={f.family} options={fams} first={nearFams} firstLabel={`In ${f.subcategory}`} placeholder="New family name" what="family"
            onChange={(v) => {
              const h = homes.get(v.trim().toLowerCase());
              // New step with no subcategory yet: start from where the family lives (change it for a double, etc.)
              setF((x) => ({ ...x, family: v, ...(isNew && h && !x.subcategory ? { category: h.category, subcategory: h.subcategory } : {}) }));
              setAfter('end');
            }} />
        </Field>
        <Field label="Challenge / progression step"><input value={f.name} onChange={set('name')} autoFocus={isNew && !!skill.family} placeholder="e.g. Toad double" /></Field>
        {(() => {
          const same = famSteps.find((x) => x.name.trim().toLowerCase() === f.name.trim().toLowerCase()
            && (x.target || '').trim().toLowerCase() === (f.target || '').trim().toLowerCase());
          return f.name.trim() && same ? (
            <p className="banner warn" style={{ gridColumn: '1 / -1' }}>
              {f.family} already has a step called “{skillLabel(same)}” (step {famSteps.indexOf(same) + 1}). Is this a duplicate?
            </p>
          ) : null;
        })()}
        {isNew && famSteps.length > 0 && (
          <Field label="Where in the progression?">
            <select className="select block" value={after} onChange={(e) => setAfter(e.target.value)}>
              <option value="end">At the end (after step {famSteps.length})</option>
              <option value="start">At the start (step 1)</option>
              {famSteps.slice(0, -1).map((x, i) => <option key={x.id} value={x.id}>After step {i + 1}: {skillLabel(x)}</option>)}
            </select>
          </Field>
        )}
        <Field label="Target"><input value={f.target} onChange={set('target')} placeholder="e.g. 10 jumps" /></Field>
        <Field label="Difficulty">
          <select className="select block" value={['1', '2', '3', '4', '5'].includes(String(f.level)) || !f.level ? String(f.level || '') : f.level} onChange={set('level')}>
            <option value="">Not rated</option>
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={String(n)}>{'★'.repeat(n)} {n}</option>)}
            {f.level && !['1', '2', '3', '4', '5'].includes(String(f.level)) && <option value={f.level}>{f.level}</option>}
          </select>
        </Field>
        <Field label="IJRU level" hint="For competition. Leave blank if it has none."><input value={f.ijru_level} onChange={set('ijru_level')} inputMode="decimal" placeholder="e.g. 0.5 or 3" /></Field>
        {!isNew && <StepControl skill={skill} family={f.family} />}
        <Field label="Related manipulation"><input value={f.related} onChange={set('related')} /></Field>
        <Field label="Main video (always first)" hint="Your instructional / long video. YouTube, Vimeo or a direct .mp4 link">
          <input type="url" inputMode="url" value={f.video_url} onChange={set('video_url')} placeholder="https://" />
        </Field>
        <Field label="What the video shows">
          <select className="select" value={f.video_kind || ''} onChange={set('video_kind')}>
            <option value="">A clip of the skill</option>
            <option value="howto">Instructional video (full lesson)</option>
          </select>
        </Field>
        <MoreVideos value={f.extra_videos} onChange={set('extra_videos')} />
        <Field label="GIF link" hint="An animated GIF of the skill (shows as a small moving preview)">
          <div className="gif-field">
            <input type="url" inputMode="url" value={f.gif_url} onChange={set('gif_url')} placeholder="https://….gif" />
            <GifThumb url={f.gif_url} title={f.name} size={44} />
          </div>
        </Field>
      </div>
      <Field group label="Prerequisites" hint="Search, then tick as many skills as you like — or tick a whole family.">
        <SkillPicker value={f.prerequisites} onChange={set('prerequisites')} exclude={skill.id} placeholder="Search for a prerequisite skill…" />
      </Field>
      <Field group label="Official required element (rules)" hint="For competition routines — separate from the teaching category above. Pick any that apply.">
        <div className="re-pick">
          {REQUIRED_ELEMENTS.map((r) => {
            const on = reList(f).includes(r);
            return (
              <label key={r} className="opt">
                <Check checked={on} label={r} onChange={() => setF((x) => {
                  const cur = reList(x);
                  return { ...x, required_elements: (on ? cur.filter((y) => y !== r) : [...cur, r]).join(', ') };
                })} /> {r}
              </label>
            );
          })}
        </div>
      </Field>
      <Field group label="Next trick" hint="A link to what comes after this step: one trick, or a whole family. Athletes see it as a button.">
        <NextPicker family={f.leads_to} skillId={f.next_skill} own={f.family} onChange={(v) => setF((x) => ({ ...x, ...v }))} />
      </Field>
      <div className="form-grid two">
        <Field label="Teaching notes / cues"><textarea rows={4} value={f.teaching_notes} onChange={set('teaching_notes')} /></Field>
        <Field label="Common mistakes"><textarea rows={4} value={f.common_mistakes} onChange={set('common_mistakes')} /></Field>
      </div>
      <Field label="Review notes (coach only)"><input value={f.review_notes} onChange={set('review_notes')} /></Field>
      <Field group label="Combos & routines to try" hint="When this trick is assigned, these are suggested: “Can you do this? Try this combo!” (Same as the readiness checkpoints in the Combo Library.)">
        <div className="chips">
          {comboIds.map((id) => {
            const c = combos.find((x) => x.id === id);
            return c && (
              <span key={id} className="chip"><Icon name="bolt" size={14} /> {c.name} <small className="muted">({c.kind})</small>
                <button type="button" aria-label={`Remove ${c.name}`} onClick={() => setComboIds((x) => x.filter((y) => y !== id))}><Icon name="x" size={16} /></button>
              </span>
            );
          })}
        </div>
        <select className="select block" value="" onChange={(e) => e.target.value && setComboIds((x) => [...x, e.target.value])} aria-label="Add a combo or routine">
          <option value="">+ Link a combo or routine…</option>
          {combos.filter((c) => !comboIds.includes(c.id)).map((c) => <option key={c.id} value={c.id}>{c.name} ({c.kind})</option>)}
        </select>
      </Field>
    </Modal>
  );
}

/** Pick an existing name from a list, or choose "New…" and type one. Names in `first` go in their own group at the top. */
export function PickOrNew({ value, options, first = [], firstLabel, onChange, placeholder, what, disabled }) {
  const [typing, setTyping] = useState(() => !!value && !options.includes(value));
  if (typing || (value && !options.includes(value))) {
    return (
      <div className="pick-new">
        <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoFocus={typing} />
        {options.length > 0 && <button type="button" className="btn ghost sm" onClick={() => { setTyping(false); onChange(''); }}>Choose from list</button>}
      </div>
    );
  }
  return (
    <select className="select block" value={value} disabled={disabled} onChange={(e) => {
      if (e.target.value === '__new') { setTyping(true); onChange(''); } else onChange(e.target.value);
    }}>
      <option value="">{disabled ? 'Choose a subcategory first' : `Choose a ${what}…`}</option>
      {first.length > 0 ? <>
        <optgroup label={firstLabel}>{options.filter((o) => first.includes(o)).map((o) => <option key={o} value={o}>{o}</option>)}</optgroup>
        <optgroup label="All other families">{options.filter((o) => !first.includes(o)).map((o) => <option key={o} value={o}>{o}</option>)}</optgroup>
      </> : options.map((o) => <option key={o} value={o}>{o}</option>)}
      <option value="__new">＋ New {what}…</option>
    </select>
  );
}

/** Extra videos after the main one (Encycropedia clips, other angles). The main video always stays first. */
function MoreVideos({ value, onChange }) {
  const list = value || [];
  const put = (i, k, v) => onChange(list.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <Field label="More videos" hint="Played after the main video. Use the arrows to change their order.">
      <div className="more-videos">
        {list.map((v, i) => (
          <div key={i} className="mv-row">
            <input className="mv-label" value={v.label} onChange={(e) => put(i, 'label', e.target.value)} placeholder="Label, e.g. Encycropedia" aria-label={`Label for video ${i + 2}`} />
            <input type="url" inputMode="url" value={v.url} onChange={(e) => put(i, 'url', e.target.value)} placeholder="https://" aria-label={`Link for video ${i + 2}`} />
            <button type="button" className="icon-btn" aria-label="Move up" disabled={i === 0} onClick={() => { const n = [...list]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; onChange(n); }}><Icon name="up" /></button>
            <button type="button" className="icon-btn danger" aria-label="Remove video" onClick={() => onChange(list.filter((_, j) => j !== i))}><Icon name="trash" /></button>
          </div>
        ))}
        <button type="button" className="btn ghost sm" onClick={() => onChange([...list, { label: '', url: '' }])}><Icon name="plus" size={16} /> Add a video</button>
      </div>
    </Field>
  );
}

/** Move an existing challenge up/down within its family; saved immediately. */
function StepControl({ skill, family }) {
  const { skills, run } = useApp();
  const fam = familySkills(skills, skill.family);
  const pos = fam.findIndex((x) => x.id === skill.id);
  if (family.trim().toLowerCase() !== String(skill.family).trim().toLowerCase()) {
    return <Field label="Step"><p className="muted small">Saving moves it to the end of “{family}”. You can then move it here.</p></Field>;
  }
  const moveTo = (to) => {
    const ids = fam.map((x) => x.id).filter((id) => id !== skill.id);
    ids.splice(Math.max(0, Math.min(ids.length, to)), 0, skill.id);
    return run(() => api.reorderSkills(ids), `Moved to step ${Math.max(0, Math.min(ids.length - 1, to)) + 1}`);
  };
  return (
    <Field group label="Step in the progression">
      <div className="step-control">
        <button type="button" className="icon-btn" aria-label="Move up" disabled={pos <= 0} onClick={() => moveTo(pos - 1)}><Icon name="up" /></button>
        <b>Step {pos + 1} of {fam.length}</b>
        <button type="button" className="icon-btn" aria-label="Move down" disabled={pos >= fam.length - 1} onClick={() => moveTo(pos + 1)}><Icon name="down" /></button>
        <select className="select" value="" aria-label="Move to step" onChange={(e) => e.target.value !== '' && moveTo(Number(e.target.value))}>
          <option value="">Move to…</option>
          {fam.map((x, i) => i !== pos && <option key={x.id} value={i}>Step {i + 1}{i < pos ? ' (before' : ' (after'} “{skillLabel(x)}”)</option>)}
        </select>
      </div>
    </Field>
  );
}
