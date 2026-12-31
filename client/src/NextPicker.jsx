import { useMemo, useState } from 'react';
import { Icon, useApp } from './components.jsx';
import { familyName, familyOptions, nextLabel, skillLabel } from './util.js';

/** "Next trick": type to search, then pick one trick or a whole family. */
export default function NextPicker({ family, skillId, own, onChange }) {
  const { skills, skillById } = useApp();
  const [q, setQ] = useState('');
  const mine = String(own || '').trim().toLowerCase();
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (text) => words.every((w) => text.toLowerCase().includes(w));
  const fams = useMemo(() => familyOptions(skills).flatMap((g) => g.families).filter((f) => f.key.toLowerCase() !== mine), [skills, mine]);
  const famHits = words.length ? fams.filter((f) => hit(f.name)).slice(0, 8) : [];
  const skillHits = words.length ? skills.filter((s) => s.family.trim() && s.family.trim().toLowerCase() !== mine && hit(`${s.name} ${s.target} ${s.family}`)).slice(0, 15) : [];
  const pick = (fam, id) => { onChange({ leads_to: fam, next_skill: id }); setQ(''); };
  return (
    <div className="next-picker">
      {family && (
        <div className="chips"><span className="chip"><b>Next:</b>&nbsp;{nextLabel({ leads_to: family, next_skill: skillId }, skillById)}
          {!skillById[skillId] && <small className="muted">&nbsp;(whole family)</small>}
          <button type="button" aria-label="Remove the next trick" onClick={() => pick('', '')}><Icon name="x" size={16} /></button></span></div>
      )}
      <label className="search"><Icon name="search" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={family ? 'Search to change it…' : 'Search tricks and families…'} aria-label="Next trick" /></label>
      {words.length > 0 && (
        <ul className="next-results">
          {famHits.map((f) => <li key={`f${f.key}`}><button type="button" onClick={() => pick(f.key, '')}><b>{f.name}</b> <small className="muted">whole family · {f.count} step{f.count === 1 ? '' : 's'}</small></button></li>)}
          {skillHits.map((s) => <li key={s.id}><button type="button" onClick={() => pick(familyName(s.family), s.id)}>{skillLabel(s)} <small className="muted">in {s.family}</small></button></li>)}
          {famHits.length + skillHits.length === 0 && <li className="muted none">Nothing found</li>}
        </ul>
      )}
    </div>
  );
}
