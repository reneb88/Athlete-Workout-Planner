import { forwardRef, useImperativeHandle, useState } from 'react';
import { Icon, VideoFrame } from './components.jsx';
import { shareUrl, skillLabel, skillVideos } from './util.js';

/**
 * Video panel beside the spreadsheet: shows the video of the row being edited.
 * It keeps its own state so clicking around doesn't redraw the whole sheet.
 */
const VideoDock = forwardRef(function VideoDock({ skills, onClose }, ref) {
  const [id, setId] = useState('');
  const [pick, setPick] = useState(0);
  useImperativeHandle(ref, () => ({ show: (next) => { if (next !== id) { setId(next); setPick(0); } } }), [id]);
  const s = skills.find((x) => x.id === id);
  const list = s ? skillVideos(s) : [];
  const v = list[pick] || list[0];
  return (
    <aside className="video-dock card" aria-label="Video for this row">
      <div className="dock-head">
        <b>{s ? skillLabel(s) : 'Video'}</b>
        <button className="icon-btn sm" onClick={onClose} aria-label="Hide video panel"><Icon name="x" size={18} /></button>
      </div>
      {list.length > 1 && (
        <div className="btn-group video-pick">
          {list.map((x, i) => <button key={x.url} className={`btn sm ${x === v ? 'primary' : 'ghost'}`} onClick={() => setPick(i)}>{i + 1}. {x.label || (i ? `Video ${i + 1}` : 'Main')}</button>)}
        </div>
      )}
      {v ? <VideoFrame key={v.url} url={v.url} title={s.name} />
        : <div className="dock-empty">{s ? 'No video yet' : 'Click any row to see its video'}</div>}
      {v && <a className="small" href={shareUrl(v.url)} target="_blank" rel="noreferrer">Open in new tab</a>}
    </aside>
  );
});
export default VideoDock;
