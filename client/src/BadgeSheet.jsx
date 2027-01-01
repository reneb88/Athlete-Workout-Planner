import { Medal } from './BadgeBoard.jsx';
import { Qr } from './printing.jsx';
import { badgeStatus, shareUrl, skillLabel, skillVideos } from './util.js';

/**
 * Paper badge sheet: one page, or two (front and back) with a QR code to each trick's video.
 * Every trick has a box for Tried it, Completed it and Perfected it (coach's initials). With no athlete it's blank, with a line for the name.
 */
export default function BadgeSheet({ athlete, skills, badges, levels = {}, qr }) {
  return (
    <div className={`print-sheet badge-sheet ${qr ? 'with-qr' : ''}`}>
      <header className="ps-head">
        <div className="ps-brand"><img src="/icon.svg" alt="" /><div><strong>ROPEWORKS</strong><span>learntojumprope.com</span></div></div>
        <div className="ps-who"><h1>My Jump Rope Badges</h1><span className="bs-name">{athlete ? athlete.name : <>Name: <i /></>}</span></div>
      </header>
      <p className="bs-intro">Every trick has three steps. Check the box when you’ve tried it, then when you’ve completed it. When you’ve perfected it, show your coach to get their initials.{qr && ' Scan a code to watch the trick.'}</p>
      <div className="bs-grid">
        {badgeStatus(skills, badges, levels).filter((b) => b.tricks.length).map((b) => {
          const half = qr || b.n === 5 ? Math.ceil(b.tricks.length / 2) : b.tricks.length;
          return (
            <section key={b.n} className={`bs-badge ${b.n === 5 ? 'wide' : ''}`}>
              <div className="bs-top">
                <Medal n={b.n} earned label={`Badge ${b.n}`} />
                <div><h2>{b.name}</h2><span>{b.need < b.tricks.length ? `Perfect any ${b.need} of these ${b.tricks.length}` : `Perfect all ${b.tricks.length}`}</span></div>
              </div>
              <div className="bs-lists">
                {[b.tricks.slice(0, half), b.tricks.slice(half)].filter((l) => l.length).map((list, k) => (
                  <ul key={k}>
                    <li className="bs-key"><span className="bs-trick" /><small>Tried</small><small>Completed</small><small className="bs-coach">Perfected (coach)</small>{qr && <small className="bs-video">Video</small>}</li>
                    {list.map((s) => {
                      const n = levels[s.id] || 0;
                      const v = skillVideos(s)[0];
                      return (
                        <li key={s.id}>
                          <span className="bs-trick">{skillLabel(s)}</span>
                          <span className="bs-cell"><span className={`ps-box ${n >= 1 ? 'on' : ''}`} /></span>
                          <span className="bs-cell"><span className={`ps-box ${n >= 2 ? 'on' : ''}`} /></span>
                          <span className={`bs-coach bs-initials ${n === 3 ? 'on' : ''}`} />
                          {qr && <span className="bs-video">{v && <Qr url={shareUrl(v.url)} />}</span>}
                        </li>
                      );
                    })}
                  </ul>
                ))}
              </div>
              <p className="bs-sign">Badge earned! Coach <i /> Date <i className="short" /></p>
            </section>
          );
        })}
      </div>
    </div>
  );
}
