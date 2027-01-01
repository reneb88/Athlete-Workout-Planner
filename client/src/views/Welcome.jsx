import { useEffect, useState } from 'react';
import BadgeSheet from '../BadgeSheet.jsx';
import { Medal } from '../BadgeBoard.jsx';
import { Icon, useApp } from '../components.jsx';
import { PrintSheet, sheetData } from '../printing.jsx';
import { badgeStatus } from '../util.js';

/** First page of an athlete's private link: practice on a screen, or print it and scan the codes. */
export default function Welcome({ athlete, workout, onStart }) {
  const app = useApp();
  const [paper, setPaper] = useState(null); // { what: 'badges' | 'list' }, a new object each tap so it prints again
  useEffect(() => {
    if (!paper) return undefined;
    const t = setTimeout(() => window.print(), 150);
    return () => clearTimeout(t);
  }, [paper]);
  const first = athlete.name.trim().split(/\s+/)[0];
  const doneIds = workout.progress.filter((p) => p.item_type === 'skill').map((p) => p.item_id);
  const badges = badgeStatus(app.skills, app.settings?.badges, doneIds).filter((b) => b.tricks.length);
  const total = workout.skill_ids.length + workout.combos.length;
  return (
    <div className="page welcome">
      <div className="no-print">
        <header className="welcome-head">
          <h1>Hi, {first}!</h1>
          <p>Your coach has tricks ready for you. How do you want to practice today?</p>
        </header>
        <div className="welcome-cols">
          <section className="card">
            <h2>On a screen</h2>
            <p>Watch the videos, check off your tricks and see your badges.</p>
            <button className="btn primary" onClick={onStart}><Icon name="play" size={18} /> Start practicing</button>
          </section>
          <section className="card">
            <h2>On paper</h2>
            <p>Print your sheet, then point a phone camera at a code to watch that trick. Show your coach when you land one.</p>
            {badges.length > 0 && <button className="btn primary" onClick={() => setPaper({ what: 'badges' })}><Icon name="print" size={18} /> Print my badge sheet</button>}
            {total > 0 && <button className="btn ghost" onClick={() => setPaper({ what: 'list' })}><Icon name="print" size={18} /> Print my whole list ({total})</button>}
          </section>
        </div>
        {badges.length > 0 && (
          <div className="welcome-medals">
            {badges.map((b) => <Medal key={b.n} n={b.n} earned={b.earned} label={`${b.name}: ${b.earned ? 'earned' : 'not earned yet'}`} />)}
            <p>{badges.some((b) => b.earned) ? `You’ve earned ${badges.filter((b) => b.earned).length} of ${badges.length} badges!` : 'Your first badge is waiting for you.'}</p>
          </div>
        )}
      </div>
      {paper?.what === 'badges' && <BadgeSheet athlete={athlete} skills={app.skills} badges={app.settings.badges} doneIds={doneIds} qr />}
      {paper?.what === 'list' && <PrintSheet data={sheetData(athlete, workout, app)} skillById={app.skillById} />}
    </div>
  );
}
