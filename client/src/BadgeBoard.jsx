import { useState } from 'react';
import { Icon } from './components.jsx';
import { STEPS, badgeStatus, skillLabel, skillVideos } from './util.js';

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

/** Three buttons for one trick. `max` = the highest step this person may set (athletes 2, coaches 3). */
export function StepButtons({ level, max, onSet, name }) {
  const locked = level > max; // the coach has signed it off
  return (
    <div className="steps" role="group" aria-label={`Steps for ${name}`}>
      {STEPS.map((label, i) => {
        const n = i + 1;
        const on = level >= n;
        return (
          <button key={n} type="button" className={`step s${n} ${on ? 'on' : ''}`} aria-pressed={on} disabled={locked || n > max}
            title={n > max ? 'Your coach marks this one' : undefined} onClick={() => onSet(level === n ? n - 1 : n)}>
            {on && <Icon name="check" size={14} />}{label}
          </button>
        );
      })}
    </div>
  );
}

/** One athlete's five badges; tap one to see its tricks and steps. */
export function BadgeBoard({ skills, badges, levels = {}, max = 3, onStep, onPlay, collapsible }) {
  const all = badgeStatus(skills, badges, levels);
  const next = all.find((b) => b.tricks.length && !b.earned) || all[0];
  const [pick, setPick] = useState(null); // null = nothing tapped yet
  if (!all.some((b) => b.tricks.length)) return null;
  const open = pick ?? (collapsible ? 0 : next.n);
  const b = all.find((x) => x.n === open);
  return (
    <section className="card badge-board no-print">
      <div className="badge-row">
        {all.map((x) => (
          <button key={x.n} type="button" className={`badge-btn ${x.n === open ? 'on' : ''} ${x.earned ? 'earned' : ''}`} aria-expanded={x.n === open}
            onClick={() => setPick(collapsible && x.n === open ? 0 : x.n)}>
            <Medal n={x.n} earned={x.earned} label={`${x.name} badge, ${x.earned ? 'earned' : 'not earned yet'}`} />
            <b>{x.name}</b>
            <small>{x.earned ? 'Earned' : x.tricks.length ? `${x.got} of ${x.need}` : 'No tricks yet'}</small>
            {!x.earned && x.need > 0 && <span className="badge-bar"><i style={{ width: `${x.pct}%` }} /></span>}
          </button>
        ))}
      </div>
      {b && (
        <div className="badge-list">
          <b>{b.name}:</b> perfect {b.need < b.tricks.length ? `any ${b.need} of these ${b.tricks.length} tricks` : `all ${b.tricks.length} tricks`} to earn it.{max < 3 && ' Your coach marks a trick perfected.'}
          <ul>
            {b.tricks.map((s) => {
              const [main, ...more] = skillVideos(s);
              const level = levels[s.id] || 0;
              return (
                <li key={s.id} className={level === 3 ? 'on' : ''}>
                  <div className="bl-name">{skillLabel(s)}</div>
                  {main && <button type="button" className="icon-btn accent" aria-label={`Watch ${skillLabel(s)}`} onClick={() => onPlay({ url: main.url, more, title: skillLabel(s) })}><Icon name="play" /></button>}
                  <StepButtons level={level} max={max} name={skillLabel(s)} onSet={(n) => onStep(s.id, n)} />
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
