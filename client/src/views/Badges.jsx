import { useState } from 'react';
import { api } from '../api.js';
import { BadgeBoard, Medal } from '../BadgeBoard.jsx';
import { Empty, Modal, VideoModal, useApp } from '../components.jsx';
import { badgeStatus } from '../util.js';

/** Level-up badges: everyone at a glance, or one athlete's badges with the tricks to check off. */
export default function Badges({ initial }) {
  const { skills, athletes, settings, badgeDone = {}, run, toast } = useApp();
  const [who, setWho] = useState(initial || '');
  const [video, setVideo] = useState(null);
  const [edit, setEdit] = useState(null);
  const badges = settings.badges;
  const athlete = athletes.find((a) => a.id === who);
  const statusOf = (id, done = badgeDone[id] || []) => badgeStatus(skills, badges, done);

  async function toggle(id, on) {
    const before = badgeDone[who] || [];
    const had = statusOf(who).filter((b) => b.earned).map((b) => b.n);
    await run(() => api.setProgress(who, 'skill', id, on)).catch(() => {});
    const won = statusOf(who, on ? [...before, id] : before).find((b) => b.earned && !had.includes(b.n));
    if (on && won) toast(`${athlete.name} earned the ${won.name} badge!`);
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Badges</h1>
          <p className="muted">Check off a trick and it counts toward the badge. To change which tricks count, use the <b>Badge</b> column on the <a href="#/sheet">Sheet</a>.</p>
        </div>
        <button className="btn ghost" onClick={() => setEdit(badges.map((b) => ({ ...b })))}>Edit badges</button>
      </div>
      <div className="toolbar">
        <select className="select" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Athlete">
          <option value="">Everyone</option>
          {athletes.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </div>

      {athlete ? (
        <BadgeBoard key={who} skills={skills} badges={badges} doneIds={badgeDone[who] || []} onToggle={toggle} onPlay={setVideo} />
      ) : athletes.length === 0 ? <Empty title="No athletes yet" /> : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="badge-team">
            <thead><tr><th>Athlete</th>{badges.map((b, i) => <th key={i}>{b.name}</th>)}</tr></thead>
            <tbody>
              {athletes.map((a) => (
                <tr key={a.id}>
                  <td><button className="link" onClick={() => setWho(a.id)}>{a.name}</button></td>
                  {statusOf(a.id).map((b) => <td key={b.n}>{b.earned ? <Medal n={b.n} earned label={`${b.name} earned`} /> : <span className="muted small">{b.got} of {b.need}</span>}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {edit && (
        <Modal title="Edit badges" onClose={() => setEdit(null)}
          footer={<><button className="btn ghost" onClick={() => setEdit(null)}>Cancel</button>
            <button className="btn primary" onClick={() => run(() => api.saveSettings({ badges: edit }), 'Badges saved').then(() => setEdit(null)).catch(() => {})}>Save</button></>}>
          <div className="badge-edit">
            <span /><b>Name</b><b>Tricks needed</b>
            {edit.map((b, i) => {
              const set = (patch) => setEdit((x) => x.map((y, k) => (k === i ? { ...y, ...patch } : y)));
              const count = skills.filter((s) => s.badge === String(i + 1)).length;
              return [
                <span key={`n${i}`}>{i + 1}</span>,
                <input key={`a${i}`} value={b.name} onChange={(e) => set({ name: e.target.value })} aria-label={`Name of badge ${i + 1}`} />,
                <select key={`b${i}`} className="select" value={b.need} onChange={(e) => set({ need: Number(e.target.value) })} aria-label={`Tricks needed for badge ${i + 1}`}>
                  <option value={0}>All {count}</option>
                  {[...new Set([...Array.from({ length: Math.max(0, count - 1) }, (_, k) => k + 1), ...(b.need ? [b.need] : [])])].sort((x, y) => x - y).map((n) => <option key={n} value={n}>Any {n}</option>)}
                </select>,
              ];
            })}
          </div>
        </Modal>
      )}
      {video && <VideoModal url={video.url} more={video.more} title={video.title} onClose={() => setVideo(null)} />}
    </div>
  );
}
