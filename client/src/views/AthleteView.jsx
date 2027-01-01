import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { showLinked, InstructionalVideo, Check, Confirm, Disclosure, Empty, Field, GifThumb, Icon, Modal, ReTags, Seg, SortableList, VideoModal, useApp, useOpenSet } from '../components.jsx';
import { nextLabel, CATEGORIES, HOWTO, isHowTo, familyVideoUrl, athleteView, familyHomes, groupByType, noteVideos, comboMove, movesOf, parseMove, skillMove, dbDate, fmtDay, newSincePrint, prereqText, buildTree, buildsOnMap, famId, familyKey, familyName, familySkills, isVariant, skillLabel, splitVideo } from '../util.js';
import { go } from '../App.jsx';
import { exportPdf } from '../pdf.js';
import { PrintSheet } from '../printing.jsx';
import SkillPicker from '../SkillPicker.jsx';
import { PickOrNew } from './Library.jsx';
import { BadgeBoard } from '../BadgeBoard.jsx';
import ExploreSkills from './ExploreSkills.jsx';

export default function AthleteView({ athleteId, publicToken, initial }) {
  // Opened through an athlete's private link: their own view, nothing to edit except ticking things off.
  const readOnly = !!publicToken;
  const app = useApp();
  const { athleteById, skillById, comboById, combos, toast } = app;
  const buildsOn = useMemo(() => buildsOnMap(app.skills), [app.skills]);
  const athlete = athleteById[athleteId];
  const [w, setW] = useState(initial || null);
  const [filter, setFilter] = useState('all');
  const [jump, setJump] = useState(null);
  const [tab, setTab] = useState('mine'); // private link only: 'mine' (their list) | 'all' (every skill, to look at)
  const [video, setVideo] = useState(null);
  const tree = useOpenSet();

  const load = useCallback(() => (publicToken ? api.publicView(publicToken).then((v) => setW(v.workout)) : api.workout(athleteId).then(setW))
    .catch((e) => toast(e.message, 'err')), [athleteId, toast, publicToken]);
  useEffect(() => { if (athlete && !initial) load(); }, [athlete, load, initial]);

  const done = useMemo(() => new Set((w?.progress || []).map((p) => `${p.item_type}:${p.item_id}`)), [w]);
  const assignedSkills = useMemo(() => (w?.skill_ids || []).map((id) => skillById[id]).filter(Boolean), [w, skillById]);
  const assignedCombos = useMemo(() => (w?.combos || []).map((c) => ({ ...comboById[c.id], source: c.source })).filter((c) => c.id), [w, comboById]);
  const activeComboIds = new Set(assignedCombos.map((c) => c.id));
  const comboByCheckpoint = useMemo(() => {
    const m = {};
    combos.forEach((c) => { if (activeComboIds.has(c.id)) c.checkpoints.forEach((s) => (m[s] ||= []).push(c)); });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [combos, w]);

  const shown = assignedSkills.filter((s) => filter === 'all' || (filter === 'todo') !== done.has(`skill:${s.id}`));
  const nodes = buildTree(shown, app.skills).filter((c) => c.subs.length);
  const families = nodes.flatMap((c) => c.subs.flatMap((s) => s.families.map((f) => ({ ...f, category: c.name, sub: s.name }))));

  // Families default to open on first view
  useEffect(() => { if (w) tree.setMany(families.map((f) => f.key), true); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [w?.athlete_id]);

  if (!athlete) return <div className="page"><Empty title="Athlete not found"><a href="#/athletes">Back to athletes</a></Empty></div>;
  if (!w) return <div className="loading">Loading…</div>;

  const total = assignedSkills.length + assignedCombos.length;
  const complete = assignedSkills.filter((s) => done.has(`skill:${s.id}`)).length + assignedCombos.filter((c) => done.has(`combo:${c.id}`)).length;
  const pct = total ? Math.round((complete / total) * 100) : 0;

  async function toggle(type, id, on) {
    // optimistic update
    setW((x) => ({ ...x, progress: on ? [...x.progress, { item_type: type, item_id: id, completed_at: new Date().toISOString() }] : x.progress.filter((p) => !(p.item_type === type && p.item_id === id)) }));
    try {
      if (publicToken) setW(await api.publicProgress(publicToken, type, id, on));
      else { setW(await api.setProgress(athleteId, type, id, on)); app.reload(); }
    } catch (e) { toast(e.message, 'err'); load(); }
  }

  async function setStep(id, step) {
    setW((v) => ({ ...v, steps: { ...v.steps, [id]: step } }));
    try {
      if (publicToken) setW(await api.publicStep(publicToken, id, step));
      else { setW(await api.setStep(athleteId, id, step)); app.reload(); }
    } catch (e) { toast(e.message, 'err'); load(); }
  }

  const routines = assignedCombos.filter((c) => c.kind === 'routine');
  const comboList = assignedCombos.filter((c) => c.kind !== 'routine');

  const board = athleteView(athlete, app.settings) === 'videos';
  const fresh = newSincePrint(w);
  const markPrinted = () => (readOnly ? null : api.markPrinted([athlete.id]).then(load).catch(() => {}));
  const setView = (v) => app.run(() => api.updateAthlete(athlete.id, { view_style: v }), v ? `${athlete.name}: ${v === 'videos' ? 'video board' : 'checklist'}` : `${athlete.name}: automatic by age`);

  const exploring = readOnly && tab === 'all';
  // Follow a "Next" link: to their own list when that family is on it, otherwise to "All skills" (look only).
  function goNext(s) {
    const to = { fam: familyName(s.leads_to).toLowerCase(), id: s.next_skill };
    const onList = assignedSkills.some((x) => famId(x) === to.fam && (!to.id || x.id === to.id));
    if (onList) {
      setFilter('all');
      tree.setMany(families.filter((f) => f.name.toLowerCase() === to.fam).map((f) => f.key), true);
      setTimeout(() => showLinked(to), 80);
    } else if (readOnly) { setJump(to); setTab('all'); window.scrollTo(0, 0); } else toast(`${nextLabel(s, skillById)} isn’t on ${athlete.name}’s list yet`);
  }
  const first = athlete.name.trim().split(/\s+/)[0];

  return (
    <div className="page athlete-view">
      <div className="athlete-hero no-print">
        {!readOnly && <button className="btn ghost sm back" onClick={() => go('athletes')}><Icon name="chevron" size={18} /> Athletes</button>}
        <div className="hero-row">
          <div>
            <p className="eyebrow">{readOnly ? 'Made just for you by your coach' : board ? 'Ropeworks video board' : 'Ropeworks training plan'}</p>
            <h1>{readOnly ? `${first}’s list` : athlete.name}</h1>
            {readOnly && total > 0 && <p className="hero-note">{!board && pct === 100 ? 'You finished your whole list. Show your coach!' : !board && complete > 0 ? `${complete} done so far. Keep going!` : `${total} challenges your coach picked for you.`}</p>}
            <p className="muted">{[athlete.age && `Age ${athlete.age}`, athlete.group_notes].filter(Boolean).join(' · ')}</p>
          </div>
          {!board && <div className="ring" style={{ '--p': pct }} aria-label={`${pct}% complete`}><span>{pct}%</span><small>{complete}/{total}</small></div>}
        </div>
        <div className="toolbar">
          {!readOnly && <>
            <Seg value={board ? 'videos' : 'checklist'} onChange={setView} options={[{ value: 'checklist', label: 'Checklist' }, { value: 'videos', label: 'Video board' }]} />
            {athlete.view_style
              ? <button className="btn ghost sm" onClick={() => setView('')}>Use automatic (age {app.settings?.videoBoardAge ?? 13}+ = video board)</button>
              : <small className="muted auto-note">Automatic by age</small>}
          </>}
          {readOnly && <Seg value={tab} onChange={(v) => { setJump(null); setTab(v); }} options={[{ value: 'mine', label: 'My list' }, { value: 'all', label: 'All skills' }]} />}
          {!board && !exploring && <Seg value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'todo', label: 'To do' }, { value: 'done', label: 'Done' }]} />}
          <div className="btn-group">
            {!board && !exploring && <>
              <button className="btn ghost sm" onClick={() => tree.setMany(families.map((f) => f.key), true)}>Expand all</button>
              <button className="btn ghost sm" onClick={() => tree.setOpen(new Set())}>Collapse all</button>
            </>}
            <button className="btn sm" onClick={() => { window.print(); markPrinted(); }}><Icon name="print" size={18} /> Print</button>
            {!readOnly && <button className="btn ghost sm" onClick={() => go('print', athleteId)}>Print options</button>}
            {!readOnly && <ShareButton athlete={athlete} />}
            <button className="btn sm" onClick={async () => { await exportPdf({ athlete, skills: assignedSkills, combos: assignedCombos, done, comboByCheckpoint, all: app.skills, videoBoard: board, fresh, notes: w.notes }); markPrinted(); }}><Icon name="file" size={18} /> PDF</button>
            {!readOnly && <button className="btn ghost sm" onClick={() => go('designer', athleteId)}>Edit workout</button>}
          </div>
        </div>
      </div>

      {!exploring && <BadgeBoard skills={app.skills} badges={app.settings?.badges} collapsible onPlay={setVideo}
        levels={w.steps} max={readOnly ? 2 : 3} onStep={setStep} />}

      {total === 0 && !exploring && (readOnly ? <Empty title="Your list is on its way">Your coach is still picking your skills.</Empty>
        : <Empty title="Nothing assigned yet">Use the Workout Designer to assign challenges to {athlete.name}.</Empty>)}

      {exploring ? <ExploreSkills jump={jump} assignedIds={w.skill_ids} onPlay={setVideo} /> : board ? (
        <VideoBoard onNext={goNext} skills={assignedSkills} all={app.skills} combos={assignedCombos} onPlay={setVideo} skillById={skillById} fresh={fresh} />
      ) : <div className="no-print">
        {families.length === 0 && assignedSkills.length > 0 && <Empty title={filter === 'done' ? 'Nothing checked off yet' : 'Everything is done — nice work!'} />}
        {groupBy(families, (f) => f.category).map(([cat, list]) => (
          <TypeSection key={cat} name={cat} count={`${list.length} famil${list.length === 1 ? 'y' : 'ies'}`}>
        {list.map((f) => {
          const n = f.skills.length;
          const allSkillsInFam = assignedSkills.filter((s) => famId(s) === famId(f.skills[0]));
          const d = allSkillsInFam.filter((s) => done.has(`skill:${s.id}`)).length;
          return (
            <Disclosure key={f.key} fam={f.name} level={2} open={tree.isOpen(f.key)} onToggle={() => tree.toggle(f.key)} className={`fam-card cat-${f.category.toLowerCase()}`}
              header={<><div className="fam-title"><h3>{f.name}</h3><small>{f.category} › {f.sub}</small>
                  {buildsOn[familyKey(f.skills[0])] && <small className="builds-on">Builds on: {buildsOn[familyKey(f.skills[0])].join(', ')}</small>}</div>
                <InstructionalVideo steps={familySkills(app.skills, f.name)} name={f.name} onPlay={setVideo} />
                <span className={`count ${d === allSkillsInFam.length ? 'done' : ''}`}>{d}/{allSkillsInFam.length}</span></>}>
              <ul className="check-list">
                {f.skills.slice(0, n).map((s) => {
                  // The first step's lesson is on the family's button, so it isn't repeated on the step.
                  const clip = s.video_url !== familyVideoUrl(familySkills(app.skills, f.name)) ? s.video_url : '';
                  const on = done.has(`skill:${s.id}`);
                  return (
                    <li key={s.id} data-skill={s.id}>
                      <div className={`check-item ${on ? 'on' : ''}`} onClick={() => toggle('skill', s.id, !on)}>
                        <Check size="lg" checked={on} onChange={(v) => toggle('skill', s.id, v)} label={skillLabel(s)} />
                        <div className="grow">
                          <div className="ci-name">{s.name}{s.target && <span className="target">{s.target}</span>}{fresh.has(`skill:${s.id}`) && <span className="tag new-tag" title={`Added ${fmtDay(w.assigned_at[`skill:${s.id}`])}`}>NEW</span>}{isVariant(s, f) && <span className="tag variant">{s.subcategory || s.category}</span>}</div>
                          {s.teaching_notes && <div className="ci-notes">{s.teaching_notes}</div>}
                          {prereqText(s, skillById) && <div className="ci-prereq">Before this: {prereqText(s, skillById)}</div>}
                          {s.leads_to && <NextButton s={s} onNext={goNext} />}
                          {s.required_elements && <div className="skill-meta"><ReTags skill={s} /></div>}
                        </div>
                        <GifThumb url={s.gif_url} title={skillLabel(s)} size={52} />
                        {isHowTo(s) && clip && <small className="howto-tag">{HOWTO}</small>}
                        {clip && <button className="icon-btn accent lg" aria-label={isHowTo(s) ? HOWTO : 'Watch demo'} onClick={(e) => { e.stopPropagation(); setVideo({ url: clip, more: s.extra_videos, title: skillLabel(s) }); }}><Icon name="play" /></button>}
                      </div>
                      {comboByCheckpoint[s.id]?.map((c) => {
                        const cOn = done.has(`combo:${c.id}`);
                        return (
                          <div key={c.id} className={`combo-callout ${cOn ? 'on' : ''}`}>
                            <Icon name="bolt" />
                            <div className="grow">
                              <div className="cs-title">Can you do this? Try this combo!</div>
                              <div className="cs-name">{c.name}</div>
                            </div>
                            {c.video_url && <button className="icon-btn accent" aria-label="Watch combo" onClick={() => setVideo({ url: c.video_url, title: c.name })}><Icon name="play" /></button>}
                            <Check checked={cOn} onChange={(v) => toggle('combo', c.id, v)} label={`Completed ${c.name}`} tone="orange" />
                          </div>
                        );
                      })}
                    </li>
                  );
                })}
              </ul>
            </Disclosure>
          );
        })}
          </TypeSection>
        ))}

        {assignedCombos.length > 0 && (
          <TypeSection name="Combos & routines" cls="combos" count={`${assignedCombos.length}`}>
          <section className="card combos-section">
            <p className="muted small">Optional — try these when you’re ready.</p>
            {[['Combos', comboList], ['Routines', routines]].map(([label, list]) => list.length > 0 && (
              <div key={label}>
                <h3>{label}</h3>
                <ul className="check-list">
                  {list.filter((c) => filter === 'all' || (filter === 'todo') !== done.has(`combo:${c.id}`)).map((c) => {
                    const on = done.has(`combo:${c.id}`);
                    return (
                      <li key={c.id}>
                        <div className={`check-item ${on ? 'on' : ''}`} onClick={() => toggle('combo', c.id, !on)}>
                          <Check size="lg" checked={on} onChange={(v) => toggle('combo', c.id, v)} label={c.name} tone="orange" />
                          <div className="grow">
                            <div className="ci-name">{c.name}</div>
                            {(c.checkpoints.length > 0 || c.after_combos?.length > 0) && <div className="ci-notes">Ready after: {[
                              ...c.checkpoints.map((id) => skillById[id] ? `${skillById[id].family} – ${skillLabel(skillById[id])}` : id),
                              ...(c.after_combos || []).map((id) => comboById[id]?.name || id)].join('; ')}</div>}
                            {assignedCombos.filter((n) => n.after_combos?.includes(c.id)).map((n) => (
                              <div key={n.id} className="ci-next combo-next"><Icon name="bolt" size={14} /> Can you do this? Try this {n.kind}: {n.name}</div>
                            ))}
                            {c.notes && <div className="ci-notes">{c.notes}</div>}
                          </div>
                          {c.video_url && <button className="icon-btn accent lg" aria-label="Watch demo" onClick={(e) => { e.stopPropagation(); setVideo({ url: c.video_url, title: c.name }); }}><Icon name="play" /></button>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
          </TypeSection>
        )}
      </div>}

      {!exploring && <CoachNotes athlete={athlete} notes={w.notes || []} onChange={(notes) => setW((x) => ({ ...x, notes }))} onPlay={setVideo} readOnly={readOnly} />}
      {!readOnly && <History w={w} lastPrinted={w.last_printed_at} />}
      <PrintSheet data={{ athlete, skills: assignedSkills, combos: assignedCombos, done, comboByCheckpoint, fresh, notes: w.notes }} skillById={skillById} videoBoard={board} />
      {video && <VideoModal url={video.url} more={video.more} title={video.title} note={video.note} onClose={() => setVideo(null)} />}
    </div>
  );
}

/** Video board (older athletes): families as cards with the whole video and each skill's clip — no checklist. */
/** "Next: Triple under": a link to the trick or family that comes after this step. */
function NextButton({ s, onNext }) {
  const { skillById } = useApp();
  return <button type="button" className="next-btn" onClick={(e) => { e.stopPropagation(); onNext(s); }}>Next: {nextLabel(s, skillById)} →</button>;
}

function VideoBoard({ onNext, skills, all, combos, onPlay, skillById, fresh = new Set() }) {
  const buildsOn = buildsOnMap(all);
  const fams = buildTree(skills, all).flatMap((c) => c.subs.flatMap((s) => s.families.map((f) => ({ ...f, cat: c.name, sub: s.name }))));
  return (
    <div className="no-print">
      {groupBy(fams, (f) => f.cat).map(([cat, list]) => (
      <TypeSection key={cat} name={cat} count={`${list.length} famil${list.length === 1 ? 'y' : 'ies'}`}>
      <div className="vb-grid">
        {list.map((f) => {
          const steps = familySkills(all, f.name);
          return (
            <article key={f.key} data-fam={f.name.toLowerCase()} className={`card vb-card cat-${f.cat.toLowerCase()}`}>
              <div className="vb-head">
                <div className="grow"><h3>{f.name}</h3><small className="muted">{f.cat} › {f.sub}</small>
                  {buildsOn[familyKey(f.skills[0])] && <small className="builds-on vb-builds">Builds on: {buildsOn[familyKey(f.skills[0])].join(', ')}</small>}</div>
                <InstructionalVideo steps={steps} name={f.name} onPlay={onPlay} />
              </div>
              <ul className="vb-list">
                {f.skills.map((s) => (
                  <li key={s.id} data-skill={s.id}>
                    {s.video_url && s.video_url !== familyVideoUrl(steps)
                      ? <button className="vb-play" onClick={() => onPlay({ url: s.video_url, more: s.extra_videos, title: skillLabel(s) })} aria-label={`Watch ${skillLabel(s)}`}><Icon name="play" size={18} /></button>
                      : <span className="vb-play none" title="Video coming soon"><Icon name="play" size={18} /></span>}
                    <span className="grow">{s.name}{s.target && <span className="target">{s.target}</span>}{isVariant(s, f) && <span className="tag variant">{s.subcategory || s.category}</span>}{fresh.has(`skill:${s.id}`) && <span className="tag new-tag">NEW</span>}
                      {isHowTo(s) && s.video_url && s.video_url !== familyVideoUrl(steps) && <small className="howto-tag"> {HOWTO}</small>}
                      {prereqText(s, skillById) && <small className="vb-prereq">Before this: {prereqText(s, skillById)}</small>}
                      {s.leads_to && <NextButton s={s} onNext={onNext} />}</span>
                    <GifThumb url={s.gif_url} title={skillLabel(s)} size={44} />
                    {!s.video_url && <small className="muted">video coming soon</small>}
                  </li>
                ))}
              </ul>
            </article>
          );
        })}
      </div>
      </TypeSection>
      ))}
      {combos.length > 0 && (
      <TypeSection name="Combos & routines" cls="combos" count={`${combos.length}`}>
      <div className="vb-grid">
          <article className="card vb-card vb-combos">
                        <ul className="vb-list">
              {combos.map((c) => (
                <li key={c.id}>
                  {c.video_url
                    ? <button className="vb-play" onClick={() => onPlay({ url: c.video_url, title: c.name })} aria-label={`Watch ${c.name}`}><Icon name="play" size={18} /></button>
                    : <span className="vb-play none"><Icon name="play" size={18} /></span>}
                  <span className="grow">{c.name} <small className="muted">({c.kind})</small></span>
                  {!c.video_url && <small className="muted">video coming soon</small>}
                </li>
              ))}
            </ul>
          </article>
      </div>
      </TypeSection>
      )}
      {fams.length === 0 && combos.length === 0 && <Empty title="Nothing assigned yet" />}
    </div>
  );
}

/** Dated log of what was added to / removed from this athlete's workout. */
function History({ w, lastPrinted }) {
  const [open, setOpen] = useState(false);
  const days = [];
  for (const h of w.history || []) {
    const day = fmtDay(h.at);
    let d = days[days.length - 1];
    if (!d || d.day !== day) { d = { day, added: [], removed: [] }; days.push(d); }
    d[h.action === 'removed' ? 'removed' : 'added'].push(h.item_name || h.item_id);
  }
  return (
    <section className="card history no-print">
      <div className="history-head" onClick={() => setOpen((x) => !x)} role="button" tabIndex={0}>
        <h2>Workout history</h2>
        <small className="muted">{lastPrinted ? `Last printed ${fmtDay(lastPrinted)}` : 'Not printed yet'}{w.history?.length ? ` · ${w.history.length} changes` : ''}</small>
        <span className="push">{open ? 'Hide' : 'Show'}</span>
      </div>
      {open && (days.length === 0 ? <p className="muted">No changes recorded yet. Changes are tracked from now on.</p> : (
        <ul className="history-list">
          {days.map((d) => (
            <li key={d.day}>
              <b>{d.day}</b>
              {d.added.length > 0 && <div className="h-added">+ Added: {d.added.join(', ')}</div>}
              {d.removed.length > 0 && <div className="h-removed">− Removed: {d.removed.join(', ')}</div>}
            </li>
          ))}
        </ul>
      ))}
    </section>
  );
}

/** Keep order while grouping: [[key, items], …] */
function groupBy(list, keyOf) {
  const m = new Map();
  for (const x of list) { const k = keyOf(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
  return [...m];
}

/** Collapsible section per type (Manipulation, Multiples, Power, Combos & routines). Remembered on this device. */
const TYPE_KEY = 'ropeworks.collapsedTypes';
function TypeSection({ name, count, cls, children }) {
  const [closed, setClosed] = useState(() => { try { return JSON.parse(localStorage.getItem(TYPE_KEY)) || []; } catch { return []; } });
  const open = !closed.includes(name);
  const toggle = () => {
    const next = open ? [...closed, name] : closed.filter((x) => x !== name);
    setClosed(next);
    try { localStorage.setItem(TYPE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };
  return (
    <section className={`type-section cat-${cls || name.toLowerCase()}`}>
      <button type="button" className={`type-head ${open ? 'open' : ''}`} onClick={toggle} aria-expanded={open}>
        <span className="chev"><Icon name="chevron" /></span>
        <h2>{name}</h2>
        {count && <span className="count">{count}</span>}
        <small className="muted push">{open ? 'Hide' : 'Show'}</small>
      </button>
      {open && <div className="type-body">{children}</div>}
    </section>
  );
}

const NOTE_GROUPS = [
  { kind: 'skill', title: 'Working skills', hint: 'A new trick you’re working on, with coaching notes.' },
  { kind: 'combo', title: 'Working combos', hint: 'A combination — one move per line, in order.' },
  { kind: 'routine', title: 'Routine', hint: 'Their routine written out in order — one element per line.' },
];
const linesOf = (t) => String(t || '').split('\n').map((x) => x.trim()).filter(Boolean);

/** Coach notes on an athlete's profile: working skills, working combos and their routine (in order). */
function CoachNotes({ athlete, notes, onChange, onPlay, readOnly }) {
  const { run, skills = [], skillById = {} } = useApp();
  const homes = useMemo(() => familyHomes(skills), [skills]);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [showDone, setShowDone] = useState({});
  const [picking, setPicking] = useState(false);
  // Add many at once: library skills become working skills; library combos/routines keep their moves and video.
  const addMany = async ({ skills: sIds, combos: cIds }, skillById, comboById) => {
    const have = (kind, title, comboId, skillId) => notes.some((n) => (comboId && n.combo_id === comboId) || (skillId && n.skill_id === skillId)
      || (n.kind === kind && n.title.trim().toLowerCase() === title.trim().toLowerCase()));
    const todo = [
      ...sIds.map((id) => skillById[id]).filter(Boolean).map((s) => ({ kind: 'skill', title: `${s.family}: ${skillLabel(s)}`, notes: s.teaching_notes || '', skill_id: s.id })),
      ...cIds.map((id) => comboById[id]).filter(Boolean).map((c) => ({ kind: c.kind === 'routine' ? 'routine' : 'combo', title: c.name, notes: c.notes || '', combo_id: c.id })),
    ].filter((n) => !have(n.kind, n.title, n.combo_id, n.skill_id));
    if (!todo.length) { setPicking(false); return; }
    let list = notes;
    for (const n of todo) list = await api.saveNote(athlete.id, n);
    onChange(list);
    await run(() => Promise.resolve(), `Added ${todo.length} to ${athlete.name.split(' ')[0]}’s coach notes`);
    setPicking(false);
  };
  const save = async ({ toLibrary, updateLibrary, libCategory, libSubcategory, libFamily, ...note }) => {
    // A working skill written here also goes into the Skill Library, filed where the coach chose.
    if (note.kind === 'skill' && !note.skill_id && toLibrary) {
      const created = await run(() => api.createSkill({
        category: libCategory, subcategory: libSubcategory.trim(), family: libFamily.trim(), name: note.title.trim(),
        teaching_notes: note.notes || '', video_url: (note.videos || [])[0]?.url || '',
      }), `“${note.title.trim()}” added to the Skill Library`);
      note.skill_id = created.id;
    }
    // Combos and routines can live in the Combo Library too, so they can be given to other athletes later.
    if (note.kind !== 'skill') {
      const lib = { name: note.title.trim() || 'Untitled', kind: note.kind === 'routine' ? 'routine' : 'combo', notes: note.notes, video_url: (note.videos || [])[0]?.url || note.video_url || '' };
      if (!note.combo_id && toLibrary) note.combo_id = (await run(() => api.createCombo(lib), `“${lib.name}” added to the Combo Library`)).id;
      else if (note.combo_id && updateLibrary) await run(() => api.updateCombo(note.combo_id, lib), 'Combo Library updated too');
    }
    const list = await run(() => api.saveNote(athlete.id, note, note.id), note.id ? 'Saved' : 'Added');
    onChange(list);
  };
  if (readOnly) {
    const active = notes.filter((n) => !n.done);
    if (!active.length) return null;
    return (
      <section className="card coach-notes no-print">
        <div className="cn-head"><h2>What I’m working on</h2></div>
        {NOTE_GROUPS.map((g) => {
          const items = active.filter((n) => n.kind === g.kind);
          return items.length > 0 && (
            <div key={g.kind} className={`cn-group cn-${g.kind}`}>
              <div className="cn-group-head"><h3>{g.kind === 'routine' ? 'My routine' : g.title}</h3></div>
              {(g.kind === 'skill' ? groupByType(items, skillById, homes) : [['', items]]).map(([head, list]) => (
                <div key={head || 'all'}>
                  {head && <div className="cn-type">{head}</div>}
                  {list.map((n) => <NoteCard key={n.id} n={n} onPlay={onPlay} readOnly />)}
                </div>
              ))}
            </div>
          );
        })}
      </section>
    );
  }
  return (
    <section className="card coach-notes no-print">
      <div className="cn-head">
        <h2>Coach notes</h2>
        <small className="muted">What {athlete.name.split(' ')[0]} is working on right now</small>
        <button className="btn primary sm push" onClick={() => setPicking('skills')}><Icon name="plus" size={16} /> Add from library</button>
      </div>
      {NOTE_GROUPS.map((g) => {
        const items = notes.filter((n) => n.kind === g.kind);
        const active = items.filter((n) => !n.done);
        const doneItems = items.filter((n) => n.done);
        return (
          <div key={g.kind} className={`cn-group cn-${g.kind}`}>
            <div className="cn-group-head">
              <h3>{g.title} {active.length > 0 && <span className="count">{active.length}</span>}</h3>
              {g.kind === 'skill' ? (
                <span className="btn-group">
                  <button className="btn ghost sm" onClick={() => setEditing({ kind: 'skill', title: '', notes: '', video_url: '' })}>Write one</button>
                  <button className="btn sm" onClick={() => setPicking('skills')}><Icon name="plus" size={16} /> Add skills</button>
                </span>
              ) : (
                <button className="btn sm" onClick={() => setEditing({ kind: g.kind, title: '', notes: '', video_url: '' })}><Icon name="plus" size={16} /> Add</button>
              )}
            </div>
            {active.length === 0 && <p className="muted small">{g.hint}</p>}
            {(g.kind === 'skill' ? groupByType(active, skillById, homes) : [['', active]]).map(([head, list]) => (
              <div key={head || 'all'}>
                {head && <div className="cn-type">{head}</div>}
                {list.map((n) => <NoteCard key={n.id} n={n} onEdit={() => setEditing(n)} onDelete={() => setDeleting(n)} onPlay={onPlay}
                  onDone={async (v) => onChange(await run(() => api.noteDone(n.id, v), v ? 'Marked done' : 'Back to working on'))} />)}
              </div>
            ))}
            {doneItems.length > 0 && (
              <button className="btn ghost sm" onClick={() => setShowDone((x) => ({ ...x, [g.kind]: !x[g.kind] }))}>
                {showDone[g.kind] ? 'Hide' : 'Show'} done ({doneItems.length})
              </button>
            )}
            {showDone[g.kind] && doneItems.map((n) => <NoteCard key={n.id} n={n} onEdit={() => setEditing(n)} onDelete={() => setDeleting(n)} onPlay={onPlay}
              onDone={async (v) => onChange(await run(() => api.noteDone(n.id, v)))} />)}
          </div>
        );
      })}
      {picking && <LibraryPicker notes={notes} initialTab={picking} onAdd={addMany} onClose={() => setPicking(false)} />}
      {editing && <NoteEditor note={editing} onSave={async (n) => { await save(n); setEditing(null); }} onClose={() => setEditing(null)} />}
      {deleting && <Confirm text={`Delete “${deleting.title || 'this note'}”?`}
        onConfirm={async () => onChange(await run(() => api.deleteNote(deleting.id), 'Deleted'))} onClose={() => setDeleting(null)} />}
    </section>
  );
}

function NoteCard({ n, onEdit, onDelete, onDone, onPlay, readOnly }) {
  const { skillById = {} } = useApp();
  const lines = linesOf(n.notes);
  if (n.kind === 'skill') {
    // Working skills: a compact focus list, one line each
    return (
      <div className={`cn-skill-row ${n.done ? 'done' : ''}`}>
        {!readOnly && <Check checked={n.done} onChange={onDone} label={`Done: ${n.title}`} />}
        <div className="grow">
          <b>{skillById[n.skill_id] ? skillMove(skillById[n.skill_id]).split(' | ')[1] : n.title}</b>
          {n.notes && <div className="cn-skill-note">{n.notes}</div>}
          <VideoChips n={n} onPlay={onPlay} />
        </div>
        {skillById[n.skill_id]?.gif_url && <GifThumb url={skillById[n.skill_id].gif_url} title={n.title} size={40} />}
        {!readOnly && <button className="icon-btn" aria-label="Edit note" onClick={onEdit}><Icon name="edit" /></button>}
        {!readOnly && <button className="icon-btn danger" aria-label="Delete note" onClick={onDelete}><Icon name="trash" /></button>}
      </div>
    );
  }
  return (
    <article className={`cn-card ${n.done ? 'done' : ''}`}>
      <div className="cn-card-head">
        {!readOnly && <Check checked={n.done} onChange={onDone} label={`Done: ${n.title}`} />}
        <b className="grow">{n.title || (n.kind === 'routine' ? 'Routine' : 'Untitled')}{n.combo_id && <span className="tag lib-tag" title="Saved in the Combo Library">In Combo Library</span>}</b>

        {!readOnly && <button className="icon-btn" aria-label="Edit note" onClick={onEdit}><Icon name="edit" /></button>}
        {!readOnly && <button className="icon-btn danger" aria-label="Delete note" onClick={onDelete}><Icon name="trash" /></button>}
      </div>
      {n.kind === 'skill'
        ? (n.notes && <p className="cn-text">{n.notes}</p>)
        : lines.length > 0 && <MovesList lines={lines} onPlay={onPlay} />}
      <VideoChips n={n} onPlay={onPlay} />
      {!readOnly && <small className="muted">Updated {fmtDay(n.updated_at)}</small>}
    </article>
  );
}

function NoteEditor({ note, onSave, onClose }) {
  const { skills, combos, comboById } = useApp();
  // Older notes kept one video in video_url — fold it into the list of videos.
  const [f, setF] = useState(() => ({ combo_id: '', skill_id: '', ...note,
    videos: [...(note.video_url ? [{ label: 'Video', url: note.video_url }] : []), ...(note.videos || [])], video_url: '',
    toLibrary: note.kind === 'skill' ? !note.id && !note.skill_id : !note.combo_id, updateLibrary: false,
    libCategory: 'Manipulation', libSubcategory: '', libFamily: '' }));
  const linked = f.combo_id ? comboById[f.combo_id] : null;
  const nameClash = f.kind !== 'skill' && !f.combo_id && f.toLibrary && f.title.trim() && combos.find((c) => c.name.trim().toLowerCase() === f.title.trim().toLowerCase());
  const fromLibrary = (id) => {
    const c = comboById[id];
    if (!c) return;
    setF((x) => ({ ...x, kind: c.kind === 'routine' ? 'routine' : 'combo', title: c.name, notes: c.notes || '', combo_id: c.id, toLibrary: false, updateLibrary: false }));
  };
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const ordered = f.kind !== 'skill';
  // Filing a new working skill in the Skill Library: every detail is required.
  const skillToLib = f.kind === 'skill' && !f.skill_id && f.toLibrary;
  const libSubs = [...new Set(skills.filter((s) => s.category === f.libCategory).map((s) => s.subcategory).filter(Boolean))].sort();
  const libFams = [...familyHomes(skills).values()].map((h) => h.name).sort((a, b) => a.localeCompare(b));
  const missing = f.kind === 'skill' && !f.title.trim() ? 'Type the trick name'
    : !f.title.trim() && !f.notes.trim() ? 'Add a title or notes'
    : skillToLib && !f.libSubcategory.trim() ? 'Choose a subcategory'
    : skillToLib && !f.libFamily.trim() ? 'Choose a skill family' : '';
  const options = useMemo(() => [...new Set(skills.map((s) => (s.name.toLowerCase() === s.family.toLowerCase() ? skillLabel(s) : `${s.family} – ${skillLabel(s)}`)))].sort(), [skills]);
  return (
    <Modal title={note.id ? 'Edit note' : 'New note'} onClose={onClose} wide
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button>
        {missing && <span className="muted small">{missing} to save</span>}
        <button className="btn primary" disabled={!!missing} onClick={() => onSave(f)}>Save</button></>}>
      <Field label="Type">
        <Seg value={f.kind} onChange={set('kind')} options={[{ value: 'skill', label: 'Working skill' }, { value: 'combo', label: 'Combo' }, { value: 'routine', label: 'Routine' }]} />
      </Field>
      {ordered && !note.id && combos.length > 0 && (
        <Field label="Start from the Combo Library (optional)" hint="Fills in the title, moves and video — then change anything for this athlete.">
          <select className="select block" value={linked ? f.combo_id : ''} onChange={(e) => fromLibrary(e.target.value)}>
            <option value="">— write a new one —</option>
            {combos.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.kind})</option>)}
          </select>
        </Field>
      )}
      <Field label={f.kind === 'skill' ? 'Trick name' : 'Title'}><input value={f.title} onChange={set('title')} autoFocus
        placeholder={f.kind === 'routine' ? 'e.g. Single rope freestyle 2027' : f.kind === 'combo' ? 'e.g. Toad combo' : 'e.g. Triple under'} /></Field>
      {ordered ? (
        <Field group label="Moves in order" hint="Drag ⋮⋮ or use the arrows to reorder. Shown numbered on the athlete’s page and printout.">
          <MovesBuilder value={f.notes} onChange={(v) => setF((x) => ({ ...x, notes: v }))} />
        </Field>
      ) : (
        <Field label="Notes" hint="Coaching cues, what to focus on, goals…">
          <textarea rows={5} value={f.notes} onChange={set('notes')} placeholder="Keep elbows in, land on the balls of the feet…" />
        </Field>
      )}
      <Field group label="Videos" hint="The library demo is linked automatically. Add your own: practice clips, a run-through of their routine…">
        <VideosEditor note={f} onChange={(videos) => setF((x) => ({ ...x, videos }))} />
      </Field>
      {f.kind === 'skill' && !f.skill_id && (
        <>
          <label className="opt">
            <input type="checkbox" checked={f.toLibrary} onChange={(e) => setF((x) => ({ ...x, toLibrary: e.target.checked }))} />
            Also add to the Skill Library, so I can give it to other athletes later
          </label>
          {f.toLibrary && (
            <div className="form-grid">
              <Field label="Master category">
                <select className="select" value={f.libCategory} onChange={(e) => setF((x) => ({ ...x, libCategory: e.target.value, libSubcategory: '' }))}>
                  {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="Subcategory">
                <PickOrNew value={f.libSubcategory} options={libSubs} placeholder="New subcategory name" what="subcategory"
                  onChange={(v) => setF((x) => ({ ...x, libSubcategory: v }))} />
              </Field>
              <Field label="Skill family">
                <PickOrNew value={f.libFamily} options={libFams} placeholder="New family name" what="family"
                  onChange={(v) => setF((x) => ({ ...x, libFamily: v }))} />
              </Field>
            </div>
          )}
        </>
      )}
      {ordered && !linked && (
        <label className="opt">
          <input type="checkbox" checked={f.toLibrary} onChange={(e) => setF((x) => ({ ...x, toLibrary: e.target.checked }))} />
          Also save to the Combo Library, so I can give it to other athletes later
        </label>
      )}
      {nameClash && <p className="banner warn small">The Combo Library already has “{nameClash.name}”. Pick it under “Start from the Combo Library”, or give this one a different title.</p>}
      {ordered && linked && (
        <label className="opt">
          <input type="checkbox" checked={f.updateLibrary} onChange={(e) => setF((x) => ({ ...x, updateLibrary: e.target.checked }))} />
          Also update “{linked.name}” in the Combo Library with these changes
        </label>
      )}
    </Modal>
  );
}

/** Pick several skills, combos and routines from the library at once. */
function LibraryPicker({ notes, onAdd, onClose, initialTab = 'skills' }) {
  const { combos, skillById, comboById } = useApp();
  const [tab, setTab] = useState(initialTab);
  const [skillIds, setSkillIds] = useState([]);
  const [comboIds, setComboIds] = useState([]);
  const [busy, setBusy] = useState(false);
  const already = (c) => notes.some((n) => n.combo_id === c.id || n.title.trim().toLowerCase() === c.name.trim().toLowerCase());
  const list = combos.filter((c) => (tab === 'routines' ? c.kind === 'routine' : c.kind !== 'routine'));
  const total = skillIds.length + comboIds.length;
  const toggle = (id) => setComboIds((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  return (
    <Modal title="Add from the library" onClose={onClose} wide
      footer={<><span className="muted small grow">{total ? `${skillIds.length} skills · ${comboIds.length} combos/routines selected` : 'Tick as many as you like'}</span>
        <button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!total || busy} onClick={async () => { setBusy(true); try { await onAdd({ skills: skillIds, combos: comboIds }, skillById, comboById); } finally { setBusy(false); } }}>
          {busy ? 'Adding…' : `Add ${total || ''}`}</button></>}>
      <Seg value={tab} onChange={(v) => { setJump(null); setTab(v); }} options={[
        { value: 'skills', label: `Working skills${skillIds.length ? ` (${skillIds.length})` : ''}` },
        { value: 'combos', label: `Combos${comboIds.filter((id) => comboById[id]?.kind !== 'routine').length ? ` (${comboIds.filter((id) => comboById[id]?.kind !== 'routine').length})` : ''}` },
        { value: 'routines', label: `Routines${comboIds.filter((id) => comboById[id]?.kind === 'routine').length ? ` (${comboIds.filter((id) => comboById[id]?.kind === 'routine').length})` : ''}` },
      ]} />
      <div style={{ marginTop: 12 }}>
        {tab === 'skills' && (
          <Field group label="Search and tick skills" hint="Tick single skills, or a whole family. Each one becomes a Working skill (with its video and teaching notes).">
            <SkillPicker value={skillIds} onChange={setSkillIds} placeholder="Search skills, e.g. toad, cross, triple…" />
          </Field>
        )}
        {tab !== 'skills' && (list.length === 0
          ? <p className="muted">No {tab} in the Combo Library yet.</p>
          : (
            <div className="lib-pick">
              {list.map((c) => {
                const on = comboIds.includes(c.id);
                const dup = already(c);
                return (
                  <div key={c.id} className={`picker-item ${on ? 'on' : ''} ${dup ? 'dup' : ''}`} onClick={() => !dup && toggle(c.id)}>
                    <Check checked={dup || on} onChange={() => !dup && toggle(c.id)} label={c.name} />
                    <span className="grow"><b>{c.name}</b>{c.notes && <small className="muted"> · {c.notes.split('\n').filter(Boolean).length} moves</small>}</span>
                    {dup && <small className="muted">already added</small>}
                  </div>
                );
              })}
            </div>
          ))}
      </div>
    </Modal>
  );
}

/** Routine / combo builder: a sequence of skills, combos and notes. */
function MovesBuilder({ value, onChange }) {
  const { skills, combos, skillById, comboById } = useApp();
  const lines = movesOf(value);
  const [skill, setSkill] = useState('');
  const [comboId, setComboId] = useState('');
  const [note, setNote] = useState('');
  const [asText, setAsText] = useState(false);
  const setLines = (ls) => onChange(ls.map((x) => x.trim()).filter(Boolean).join('\n'));
  const add = (...items) => setLines([...lines, ...items]);
  const move = (i, d) => { const ls = [...lines]; const j = i + d; if (j < 0 || j >= ls.length) return; [ls[i], ls[j]] = [ls[j], ls[i]]; setLines(ls); };
  // skill search: "Family: Skill" labels → skill
  const skillByLabel = useMemo(() => Object.fromEntries(skills.map((s) => [skillMove(s).split(' | ')[1].toLowerCase(), s])), [skills]);
  const pickedSkill = skillByLabel[skill.trim().toLowerCase()];
  const combo = comboById[comboId];
  const addSkill = () => { if (pickedSkill) { add(skillMove(pickedSkill)); setSkill(''); } };
  const addNote = () => { if (note.trim()) { add(note); setNote(''); } };
  if (asText) {
    return (
      <div>
        <textarea rows={10} value={value} onChange={(e) => onChange(e.target.value)} />
        <p className="muted small">Lines starting with @S… are library skills and @C… are combos — leave those as they are.</p>
        <button type="button" className="btn ghost sm" onClick={() => { setLines(lines); setAsText(false); }}>Back to the builder</button>
      </div>
    );
  }
  const ids = lines.map((_, i) => `m${i}`);
  return (
    <div className="moves">
      {lines.length === 0 ? <p className="muted small">Nothing yet — add skills, combos and notes below.</p> : (
        <SortableList className="moves-list" items={ids} getId={(x) => x}
          onReorder={(newIds) => setLines(newIds.map((id) => lines[Number(id.slice(1))]))}
          renderItem={(id, i, { rowProps, grip }) => {
            const m = parseMove(lines[i]);
            return (
              <li key={`${id}:${lines[i]}`} {...rowProps} className={`move-row mv-${m.type} ${rowProps.className || ''}`}>
                {grip}
                <span className="move-n">{i + 1}</span>
                <span className={`mv-chip mv-${m.type}`}>{m.type}</span>
                {m.type === 'note'
                  ? <input className="move-text" defaultValue={m.text} aria-label={`Note ${i + 1}`}
                      onBlur={(e) => { if (e.target.value.trim() !== m.text) { const ls = [...lines]; ls[i] = e.target.value; setLines(ls); } }}
                      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
                  : <span className="move-label">{m.type === 'skill' && skillById[m.id] ? skillMove(skillById[m.id]).split(' | ')[1] : m.type === 'combo' && comboById[m.id] ? comboById[m.id].name : m.text}</span>}
                <button type="button" className="icon-btn sm" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><Icon name="up" size={18} /></button>
                <button type="button" className="icon-btn sm" aria-label="Move down" disabled={i === lines.length - 1} onClick={() => move(i, 1)}><Icon name="down" size={18} /></button>
                <button type="button" className="icon-btn sm danger" aria-label={`Remove ${i + 1}`} onClick={() => setLines(lines.filter((_, k) => k !== i))}><Icon name="x" size={18} /></button>
              </li>
            );
          }} />
      )}
      <div className="move-add">
        <div className="move-add-row">
          <span className="mv-chip mv-skill">skill</span>
          <input list="builder-skill-list" value={skill} onChange={(e) => setSkill(e.target.value)} placeholder="Search a skill from the library…"
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSkill(); } }} />
          <datalist id="builder-skill-list">{Object.keys(skillByLabel).length > 0 && skills.map((s) => <option key={s.id} value={skillMove(s).split(' | ')[1]} />)}</datalist>
          <button type="button" className="btn sm" disabled={!pickedSkill} onClick={addSkill}><Icon name="plus" size={16} /> Add skill</button>
        </div>
        {combos.length > 0 && (
          <div className="move-add-row">
            <span className="mv-chip mv-combo">combo</span>
            <select className="select" value={comboId} onChange={(e) => setComboId(e.target.value)} aria-label="Pick a combo">
              <option value="">Pick a combo or routine…</option>
              {combos.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.kind})</option>)}
            </select>
            <button type="button" className="btn sm" disabled={!combo} onClick={() => { add(comboMove(combo)); setComboId(''); }}><Icon name="plus" size={16} /> Add combo</button>
            <button type="button" className="btn ghost sm" disabled={!combo || !movesOf(combo?.notes).length} title="Add each of its moves as separate lines"
              onClick={() => { add(...movesOf(combo.notes)); setComboId(''); }}>Add its moves separately</button>
          </div>
        )}
        <div className="move-add-row">
          <span className="mv-chip mv-note">note</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Write a note (e.g. Opening pose, freeze 4 counts, face judges)…"
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addNote(); } }} />
          <button type="button" className="btn sm" disabled={!note.trim()} onClick={addNote}><Icon name="plus" size={16} /> Add note</button>
        </div>
        <button type="button" className="btn ghost sm" onClick={() => setAsText(true)}>Edit as text</button>
      </div>
    </div>
  );
}

/** Coach: get the athlete's private link (and QR code) to send them. */
function ShareButton({ athlete }) {
  const { toast } = useApp();
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState('');
  const [qr, setQr] = useState('');
  const [confirmNew, setConfirmNew] = useState(false);
  const make = async (regenerate = false) => {
    const { token } = await api.shareLink(athlete.id, regenerate);
    const url = `${window.location.origin}/#/a/${token}`;
    setLink(url);
    const QR = (await import('qrcode')).default;
    setQr(await QR.toDataURL(url, { margin: 1, width: 360, color: { dark: '#0b1e3a' } }));
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); toast('Link copied'); } catch { toast('Press and hold the link to copy it'); }
  };
  return (
    <>
      <button className="btn sm" onClick={() => { setOpen(true); make().catch((e) => toast(e.message, 'err')); }}><Icon name="link" size={18} /> Share with athlete</button>
      {open && (
        <Modal title={`${athlete.name}’s private link`} onClose={() => setOpen(false)}>
          <p>Send this to {athlete.name.split(' ')[0]} (or their parent). It opens <b>only their page</b> — their checklist or video board and what they’re working on — with no password. They can tick things off but can’t change anything else.</p>
          {link ? (
            <>
              <div className="share-link"><input readOnly value={link} onFocus={(e) => e.target.select()} /><button className="btn primary sm" onClick={copy}>Copy</button></div>
              {qr && <img className="share-qr" src={qr} alt="QR code for the link" />}
              <p className="muted small">Print the QR code or show it on your screen — they scan it with their phone camera.</p>
              <button className="btn ghost sm danger-text" onClick={() => setConfirmNew(true)}>Make a new link (the old one stops working)</button>
            </>
          ) : <p className="muted">Making the link…</p>}
          {confirmNew && <Confirm text="Make a new link? The old link will stop working for anyone who has it." confirmLabel="Make new link"
            onConfirm={() => make(true).then(() => toast('New link made')).catch((e) => toast(e.message, 'err'))} onClose={() => setConfirmNew(false)} />}
        </Modal>
      )}
    </>
  );
}

/** A routine / combo shown as a numbered sequence: skills (with video), combos (with their moves), notes. */
export function MovesList({ lines, onPlay, depth = 0 }) {
  const { skillById, comboById } = useApp();
  return (
    <ol className="cn-moves">
      {lines.map((l, i) => {
        const m = parseMove(l);
        if (m.type === 'skill') {
          const sk = skillById[m.id];
          return (
            <li key={i} className="mv-li mv-skill">
              <span>{sk ? skillMove(sk).split(' | ')[1] : m.text}</span>
              {sk?.video_url && onPlay && <button className="mv-play" aria-label={`Watch ${m.text}`} onClick={() => onPlay({ url: sk.video_url, title: skillLabel(sk) })}><Icon name="play" size={14} /></button>}
              {sk?.gif_url && <GifThumb url={sk.gif_url} title={skillLabel(sk)} size={30} />}
            </li>
          );
        }
        if (m.type === 'combo') {
          const c = comboById[m.id];
          const inner = movesOf(c?.notes);
          return (
            <li key={i} className="mv-li mv-combo">
              <span><span className="mv-chip mv-combo">{c?.kind || 'combo'}</span> {c ? c.name : m.text}</span>
              {c?.video_url && onPlay && <button className="mv-play" aria-label={`Watch ${c.name}`} onClick={() => onPlay({ url: c.video_url, title: c.name })}><Icon name="play" size={14} /></button>}
              {inner.length > 0 && depth < 1 && <div className="mv-inner"><MovesList lines={inner} onPlay={onPlay} depth={depth + 1} /></div>}
            </li>
          );
        }
        return <li key={i} className="mv-li mv-note"><em>{m.text}</em></li>;
      })}
    </ol>
  );
}

/** Buttons for every video on a note: library demo + the coach's own clips. */
function VideoChips({ n, onPlay }) {
  const { skillById = {}, comboById = {} } = useApp();
  const vids = noteVideos(n, skillById, comboById);
  if (!vids.length) return null;
  return (
    <div className="video-chips">
      {vids.map((v, i) => (
        <button key={i} type="button" className={`video-chip ${v.demo ? 'demo' : ''}`} onClick={() => onPlay({ url: v.url, title: `${n.title} – ${v.label}` })}>
          <Icon name="play" size={13} /> {v.label}
        </button>
      ))}
    </div>
  );
}

/** Edit a note's own videos (label + link); shows the linked library demo too. */
function VideosEditor({ note, onChange }) {
  const { skillById = {}, comboById = {} } = useApp();
  const demo = (note.skill_id && skillById[note.skill_id]?.video_url) || (note.combo_id && comboById[note.combo_id]?.video_url);
  const vids = note.videos || [];
  const setAt = (i, k, v) => onChange(vids.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <div className="videos-editor">
      {demo && <div className="ve-demo"><span className="video-chip demo"><Icon name="play" size={13} /> Demo</span> <small className="muted">from the library — updates when the library video changes</small></div>}
      {vids.map((v, i) => (
        <div key={i} className="ve-row">
          <input value={v.label} onChange={(e) => setAt(i, 'label', e.target.value)} placeholder="Label (e.g. Run-through Nov 23)" aria-label="Video label" />
          <input type="url" inputMode="url" value={v.url} onChange={(e) => setAt(i, 'url', e.target.value)} placeholder="https://vimeo.com/…" aria-label="Video link" />
          <button type="button" className="icon-btn sm danger" aria-label="Remove video" onClick={() => onChange(vids.filter((_, j) => j !== i))}><Icon name="x" size={18} /></button>
        </div>
      ))}
      <button type="button" className="btn ghost sm" onClick={() => onChange([...vids, { label: vids.length ? '' : 'Run-through', url: '' }])}><Icon name="plus" size={16} /> Add a video</button>
    </div>
  );
}
