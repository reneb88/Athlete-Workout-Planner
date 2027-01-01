import { useEffect, useState } from 'react';
import { api } from '../api.js';
import BadgeArrange from '../BadgeArrange.jsx';
import { BadgeBoard, Medal } from '../BadgeBoard.jsx';
import BadgeSheet from '../BadgeSheet.jsx';
import { Empty, Icon, Modal, VideoModal, useApp } from '../components.jsx';
import { badgeStatus } from '../util.js';

/** Level-up badges: everyone at a glance, or one athlete's badges with the tricks to check off. */
export default function Badges({ initial }) {
  const { skills, athletes, settings, badgeSteps = {}, run, toast } = useApp();
  const [who, setWho] = useState(initial || '');
  const [video, setVideo] = useState(null);
  const [edit, setEdit] = useState(null);
  const [arrange, setArrange] = useState(false);
  const [print, setPrint] = useState(null); // the print window's choices while it's open
  const [sheets, setSheets] = useState(null); // athletes being printed ([null] = a blank sheet)
  useEffect(() => {
    if (!sheets) return undefined;
    const t = setTimeout(() => window.print(), 150); // let the sheets draw first
    return () => clearTimeout(t);
  }, [sheets]);
  const badges = settings.badges;
  const athlete = athletes.find((a) => a.id === who);
  const statusOf = (id, levels = badgeSteps[id]) => badgeStatus(skills, badges, levels);

  async function setStep(id, step) {
    const had = statusOf(who).filter((b) => b.earned).map((b) => b.n);
    try { await run(() => api.setStep(who, id, step)); } catch { return; }
    const won = statusOf(who, { ...badgeSteps[who], [id]: step }).find((b) => b.earned && !had.includes(b.n));
    if (won) toast(`${athlete.name} earned the ${won.name} badge!`);
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Badges</h1>
          <p className="muted">{arrange ? 'Drag a trick to move it, or use the arrows and the badge menu. Changes save right away.' : 'Each trick has three steps: tried it, completed it, perfected it. A trick counts toward the badge once you mark it perfected.'}</p>
        </div>
        <div className="btn-group">
        <button className="btn primary" onClick={() => setPrint({ who: who ? 'one' : 'blank', qr: true })}><Icon name="print" /> Print sheets</button>
        <button className={`btn ${arrange ? 'primary' : 'ghost'}`} onClick={() => setArrange((x) => !x)}>{arrange ? 'Done arranging' : 'Arrange tricks'}</button>
        <button className="btn ghost" onClick={() => setEdit(badges.map((b) => ({ ...b })))}>Edit badges</button>
        </div>
      </div>
      {!arrange && <div className="toolbar">
        <select className="select" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Athlete">
          <option value="">Everyone</option>
          {athletes.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </div>}

      {arrange ? <BadgeArrange badges={badges} /> : athlete ? (
        <BadgeBoard key={who} skills={skills} badges={badges} levels={badgeSteps[who]} onStep={setStep} onPlay={setVideo} />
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

      {print && (
        <Modal title="Print badge sheets" onClose={() => setPrint(null)}
          footer={<><button className="btn ghost" onClick={() => setPrint(null)}>Cancel</button>
            <button className="btn primary" onClick={() => { setSheets({ list: print.who === 'one' ? [athlete] : print.who === 'all' ? athletes : [null], qr: print.qr }); setPrint(null); }}><Icon name="print" /> Print</button></>}>
          <p className="muted small">Each sheet has every badge, its tricks and boxes for tried it, completed it and perfected it.</p>
          {[...(athlete ? [['one', `${athlete.name} (their steps so far are filled in)`]] : []),
            ['blank', 'Blank sheet (kids write their own name)'], ['all', `Everyone: ${athletes.length} sheets, one per athlete`]].map(([v, label]) => (
              <label key={v} className="opt" style={{ display: 'flex' }}><input type="radio" name="badge-print" checked={print.who === v} onChange={() => setPrint((p) => ({ ...p, who: v }))} /> {label}</label>
          ))}
          <label className="opt" style={{ display: 'flex', marginTop: 10 }}><input type="checkbox" checked={print.qr} onChange={(e) => setPrint((p) => ({ ...p, qr: e.target.checked }))} />
            QR code for every trick’s video (two pages: print front and back)</label>
        </Modal>
      )}
      {sheets?.list.map((a, i) => <BadgeSheet key={a?.id || `blank${i}`} athlete={a} skills={skills} badges={badges} levels={a ? badgeSteps[a.id] : {}} qr={sheets.qr} />)}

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
