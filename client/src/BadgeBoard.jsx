import { useState } from 'react';
import { Check, Icon } from './components.jsx';
import { badgeStatus, skillLabel, skillVideos } from './util.js';

const COLORS = ['#10a37f', '#2563eb', '#7c3aed', '#ff5a1f', '#c88a00'];

/** A medal with the badge's number: in colour once earned, gray until then. */
export function Medal({ n, earned, label }) {
  const c = earned ? COLORS[n - 1] : '#b6c0ce';
  const edge = Array.from({ length: 24 }, (_, i) => {
    const r = i % 2 ? 29 : 33; const a = (i / 24) * 2 * Math.PI;
    return `${(40 + r * Math.sin(a)).toFixed(1)},${(36 - r * Math.cos(a)).toFixed(1)}`;
  }).join(' ');
  return (
    <svg className="medal" viewBox="0 0 80 92" role="img" aria-label={label}>
      <path d="M26 58l-8 30 13-6 7 9 5-26zM54 58l8 30-13-6-7 9-5-26z" fill={c} opacity=".65" />
      <polygon points={edge} fill={c} />
      <circle cx="40" cy="36" r="23" fill="#fff" />
      <text x="40" y="46" textAnchor="middle" fontSize="28" fontWeight="800" fill={earned ? c : '#64748b'}>{n}</text>
    </svg>
  );
}

/** One athlete's five badges; tap one to see its tricks. Without onToggle the tricks can only be watched. */
export function BadgeBoard({ skills, badges, doneIds, onToggle, onPlay, collapsible }) {
  const all = badgeStatus(skills, badges, doneIds);
  const next = all.find((b) => b.tricks.length && !b.earned) || all[0];
  const [pick, setPick] = useState(null); // null = nothing tapped yet
  if (!all.some((b) => b.tricks.length)) return null;
  const open = pick ?? (collapsible ? 0 : next.n);
  const b = all.find((x) => x.n === open);
  const done = new Set(doneIds);
  return (
    <section className="card badge-board no-print">
      <div className="badge-row">
        {all.map((x) => (
          <button key={x.n} type="button" className={`badge-btn ${x.n === open ? 'on' : ''} ${x.earned ? 'earned' : ''}`} aria-expanded={x.n === open}
            onClick={() => setPick(collapsible && x.n === open ? 0 : x.n)}>
            <Medal n={x.n} earned={x.earned} label={`${x.name} badge, ${x.earned ? 'earned' : 'not earned yet'}`} />
            <b>{x.name}</b>
            <small>{x.earned ? 'Earned' : x.tricks.length ? `${x.got} of ${x.need}` : 'No tricks yet'}</small>
            {!x.earned && x.need > 0 && <span className="badge-bar"><i style={{ width: `${Math.round((x.got / x.need) * 100)}%` }} /></span>}
          </button>
        ))}
      </div>
      {b && (
        <div className="badge-list">
          <b>{b.name}:</b> {b.need < b.tricks.length ? `any ${b.need} of these ${b.tricks.length} tricks` : `all ${b.tricks.length} tricks`}
          <ul>
            {b.tricks.map((s) => {
              const on = done.has(s.id);
              const [main, ...more] = skillVideos(s);
              return (
                <li key={s.id} className={on ? 'on' : ''}>
                  {onToggle ? <Check checked={on} onChange={(v) => onToggle(s.id, v)} label={skillLabel(s)} />
                    : <span className="badge-tick">{on && <Icon name="check" />}</span>}
                  <span className="grow">{skillLabel(s)}</span>
                  {main && <button type="button" className="icon-btn accent" aria-label={`Watch ${skillLabel(s)}`} onClick={() => onPlay({ url: main.url, more, title: skillLabel(s) })}><Icon name="play" /></button>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
