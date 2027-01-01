import { Medal } from './BadgeBoard.jsx';
import { Qr } from './printing.jsx';
import { badgeStatus, shareUrl, skillLabel, skillVideos } from './util.js';

/** Paper badge sheet: one page, or two (front and back) with a QR code to each trick's video. With no athlete it's blank, with a line for the name. */
export default function BadgeSheet({ athlete, skills, badges, doneIds = [], qr }) {
  const done = new Set(doneIds);
  return (
    <div className={`print-sheet badge-sheet ${qr ? 'with-qr' : ''}`}>
      <header className="ps-head">
        <div className="ps-brand"><img src="/icon.svg" alt="" /><div><strong>ROPEWORKS</strong><span>learntojumprope.com</span></div></div>
        <div className="ps-who"><h1>My Jump Rope Badges</h1><span className="bs-name">{athlete ? athlete.name : <>Name: <i /></>}</span></div>
      </header>
      <div className="bs-intro">
        <p>Each badge has its own set of tricks. Land a trick for your coach, then check it off. Finish the set and your coach signs for your badge!{qr && ' Scan a code to watch the trick.'}</p>
      </div>
      <div className="bs-grid">
        {badgeStatus(skills, badges, doneIds).filter((b) => b.tricks.length).map((b) => (
          <section key={b.n} className={`bs-badge ${b.n === 5 ? 'wide' : ''}`}>
            <div className="bs-top">
              <Medal n={b.n} earned label={`Badge ${b.n}`} />
              <div><h2>{b.name}</h2><span>{b.need < b.tricks.length ? `Land any ${b.need} of these ${b.tricks.length}` : `Land all ${b.tricks.length}`}</span></div>
            </div>
            <ul>{b.tricks.map((s) => <li key={s.id}><span className={`ps-box ${done.has(s.id) ? 'on' : ''}`} /><span>{skillLabel(s)}</span>{qr && skillVideos(s)[0] && <Qr url={shareUrl(skillVideos(s)[0].url)} />}</li>)}</ul>
            <p className="bs-sign">Coach <i /> Date <i className="short" /></p>
          </section>
        ))}
      </div>
    </div>
  );
}
