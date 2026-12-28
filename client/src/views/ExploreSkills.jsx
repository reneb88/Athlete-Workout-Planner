import { useEffect, useMemo, useState } from 'react';
import { Disclosure, Empty, GifThumb, Icon, InstructionalVideo, showLinked, SearchBox, useApp, useOpenSet } from '../components.jsx';
import { HOWTO, buildTree, famId, familySkills, familyVideoUrl, isHowTo, matchesSearch, skillLabel } from '../util.js';

/** Where a skill stands for this athlete: on their list, the next step after it, or something for later. */
export function skillStatus(all, assignedIds) {
  const mine = new Set(assignedIds);
  const byFam = new Map();
  for (const s of all) { const k = famId(s); if (!byFam.has(k)) byFam.set(k, []); byFam.get(k).push(s); }
  const out = {};
  for (const steps of byFam.values()) {
    steps.sort((a, b) => a.sequence - b.sequence || a.sort_order - b.sort_order);
    const last = steps.findLastIndex((s) => mine.has(s.id));
    steps.forEach((s, i) => { out[s.id] = mine.has(s.id) ? 'mine' : last >= 0 && i === last + 1 ? 'next' : 'later'; });
  }
  return out;
}
const ASK = 'Just watch this one for now. Ask your coach before you try it.';
const TAG = { mine: 'On your list', next: 'Next step', later: 'Ask your coach first' };

/** Every skill in the library, to look at only: nothing here can be ticked off or added. */
export default function ExploreSkills({ assignedIds, onPlay, jump }) {
  const { skills } = useApp();
  const [q, setQ] = useState('');
  const tree = useOpenSet();
  // Unfinished placeholders ("New challenge") aren't for athletes.
  const all = useMemo(() => skills.filter((s) => s.family.trim() || s.name.trim().toLowerCase() !== 'new challenge'), [skills]);
  const status = useMemo(() => skillStatus(all, assignedIds), [all, assignedIds]);
  const cats = buildTree(all.filter((s) => matchesSearch(s, q)), all).filter((c) => c.subs.length);
  // Opened from a "Next" button: go straight to that family.
  useEffect(() => {
    if (!jump) return;
    setQ('');
    for (const c of cats) for (const s of c.subs) for (const f of s.families) if (f.name.toLowerCase() === jump.fam) tree.setMany([f.key], true);
    setTimeout(() => showLinked(jump), 80);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump]);
  return (
    <div className="no-print explore">
      <div className="card explore-intro">
        <div className="grow"><h2>All the skills</h2>
          <p>Look around and see what’s out there. Practice the ones on <b>your list</b>. If you want to try something else, ask your coach first.</p></div>
        <SearchBox value={q} onChange={setQ} />
      </div>
      {cats.length === 0 && <Empty title="No skills found" />}
      {cats.map((c) => (
        <section key={c.key} className={`explore-cat cat-${c.name.toLowerCase()}`}>
          <h2>{c.name}</h2>
          {c.subs.flatMap((s) => s.families.map((f) => {
            const n = f.skills.filter((x) => status[x.id] === 'mine').length;
            const steps = familySkills(all, f.name);
            const askFirst = steps[0] && status[steps[0].id] !== 'mine' && n === 0;
            return (
              <Disclosure key={f.key} fam={f.name} level={2} open={!!q || tree.isOpen(f.key)} onToggle={() => tree.toggle(f.key)} className={`fam-card cat-${c.name.toLowerCase()}`}
                header={<><div className="fam-title"><h3>{f.name}</h3><small>{s.name}</small></div>
                  <InstructionalVideo steps={steps} name={f.name} onPlay={(v) => onPlay({ ...v, note: askFirst ? ASK : '' })} />{n > 0 && <span className="st st-mine">{n} on your list</span>}<span className="count">{f.skills.length}</span></>}>
                <ul className="vb-list">
                  {f.skills.map((x) => {
                    const st = status[x.id];
                    return (
                      <li key={x.id} data-skill={x.id}>
                        {x.video_url && x.video_url !== familyVideoUrl(steps)
                          ? <button className="vb-play" aria-label={`Watch ${skillLabel(x)}`}
                            onClick={() => onPlay({ url: x.video_url, title: skillLabel(x), note: st === 'mine' ? '' : ASK })}><Icon name="play" size={18} /></button>
                          : <span className="vb-play none"><Icon name="play" size={18} /></span>}
                        <span className="grow">{x.name}{x.target && <span className="target">{x.target}</span>}
                          {isHowTo(x) && x.video_url && x.video_url !== familyVideoUrl(steps) && <small className="howto-tag"> {HOWTO}</small>}</span>
                        <GifThumb url={x.gif_url} title={skillLabel(x)} size={44} />
                        <span className={`st st-${st}`}>{TAG[st]}</span>
                      </li>
                    );
                  })}
                </ul>
              </Disclosure>
            );
          }))}
        </section>
      ))}
    </div>
  );
}
