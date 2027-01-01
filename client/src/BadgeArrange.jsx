import { useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import { Medal } from './BadgeBoard.jsx';
import { DiffStars, Icon, useApp } from './components.jsx';
import { badgeTricks, matchesSearch, skillLabel } from './util.js';

/** Search box that adds a trick to one badge. */
function AddTrick({ n, name, badges, onAdd, onClose }) {
  const { skills } = useApp();
  const [q, setQ] = useState('');
  const hits = useMemo(() => (q.trim() ? skills.filter((s) => s.badge !== String(n) && matchesSearch(s, q)).slice(0, 40) : []), [q, skills, n]);
  return (
    <div className="arr-add">
      <div className="arr-search">
        <input type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a trick name…" aria-label={`Find a trick for ${name}`}
          onKeyDown={(e) => e.key === 'Escape' && onClose()} />
        <button type="button" className="btn ghost sm" onClick={onClose}>Done</button>
      </div>
      {q.trim() && (
        <ul className="arr-hits">
          {hits.map((s) => (
            <li key={s.id}><button type="button" onClick={() => onAdd(s)}>
              <Icon name="plus" size={16} /><span className="grow">{skillLabel(s)}{s.badge && <small className="muted"> (moves from {badges[s.badge - 1]?.name})</small>}</span><DiffStars skill={s} />
            </button></li>
          ))}
          {hits.length === 0 && <li className="muted small">No tricks found.</li>}
        </ul>
      )}
    </div>
  );
}

/** Five columns, one per badge: add a trick, drag it or use the buttons to move it, or take it out. */
export default function BadgeArrange({ badges }) {
  const { skills, run } = useApp();
  const [adding, setAdding] = useState(0);
  const [drag, setDrag] = useState('');
  const held = useRef(''); // known at once, so a quick drag isn't missed while the screen redraws
  const target = useRef(null);
  const [over, setOverState] = useState(null); // { n, i }: where a dragged trick would land
  const setOver = (x) => { target.current = x; setOverState(x); };
  const move = (s, n, index, msg) => run(() => api.moveBadge(s.id, n ? String(n) : '', index), msg).catch(() => {});

  function drop(n, i) {
    const s = skills.find((x) => x.id === held.current);
    held.current = ''; setDrag(''); setOver(null);
    if (!s) return;
    const list = badgeTricks(skills, n);
    const from = list.findIndex((x) => x.id === s.id);
    const at = from >= 0 && from < i ? i - 1 : i; // it leaves a gap behind when it moves down its own list
    if (from === at) return;
    move(s, n, at, from >= 0 ? undefined : `${s.name} moved to ${badges[n - 1].name}`);
  }

  return (
    <div className="arr-cols">
      {badges.map((b, k) => {
        const n = k + 1;
        const list = badgeTricks(skills, n);
        const allow = (i) => (e) => { if (!held.current) return; e.preventDefault(); e.stopPropagation(); if (target.current?.n !== n || target.current?.i !== i) setOver({ n, i }); };
        return (
          <section key={n} className={`card arr-col ${over?.n === n ? 'over' : ''}`} aria-label={`${b.name} tricks`}
            onDragOver={allow(list.length)} onDrop={(e) => { e.preventDefault(); drop(n, target.current?.n === n ? target.current.i : list.length); }}>
            <header><Medal n={n} earned label="" /><div><b>{b.name}</b><small className="muted">{list.length} trick{list.length === 1 ? '' : 's'}</small></div></header>
            <ol>
              {list.map((s, i) => (
                <li key={s.id} draggable className={`${drag === s.id ? 'dragging' : ''} ${over?.n === n && over.i === i ? 'before' : ''}`}
                  onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', s.id); held.current = s.id; setDrag(s.id); }}
                  onDragEnd={() => { held.current = ''; setDrag(''); setOver(null); }}
                  onDragOver={(e) => { const r = e.currentTarget.getBoundingClientRect(); allow(e.clientY < r.top + r.height / 2 ? i : i + 1)(e); }}>
                  <div className="arr-name"><span className="arr-grip" aria-hidden="true">⠿</span><span>{skillLabel(s)}</span></div>
                  <div className="arr-tools">
                    <button type="button" className="icon-btn sm" aria-label={`Move ${s.name} up`} disabled={i === 0} onClick={() => move(s, n, i - 1)}><Icon name="up" size={18} /></button>
                    <button type="button" className="icon-btn sm" aria-label={`Move ${s.name} down`} disabled={i === list.length - 1} onClick={() => move(s, n, i + 1)}><Icon name="down" size={18} /></button>
                    <select className="select" value={n} aria-label={`Badge for ${s.name}`} onChange={(e) => move(s, Number(e.target.value), undefined, `${s.name} moved to ${badges[e.target.value - 1].name}`)}>
                      {badges.map((x, j) => <option key={j} value={j + 1}>{x.name}</option>)}
                    </select>
                    <button type="button" className="icon-btn sm danger" aria-label={`Take ${s.name} out of ${b.name}`} title="Take out of this badge (the trick stays in your library)"
                      onClick={() => move(s, 0, undefined, `${s.name} taken out of ${b.name}`)}><Icon name="x" size={18} /></button>
                  </div>
                </li>
              ))}
            </ol>
            {adding === n ? <AddTrick n={n} name={b.name} badges={badges} onClose={() => setAdding(0)} onAdd={(s) => move(s, n, undefined, `${s.name} added to ${b.name}`)} />
              : <button type="button" className="btn ghost sm" onClick={() => setAdding(n)}><Icon name="plus" size={16} /> Add a trick</button>}
          </section>
        );
      })}
    </div>
  );
}
