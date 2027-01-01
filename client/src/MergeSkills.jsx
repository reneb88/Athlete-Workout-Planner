import { useEffect, useState } from 'react';
import { api } from './api.js';
import { Field, Icon, Modal, useApp } from './components.jsx';
import { embedUrl, isDirectVideo, skillLabel, skillVideos } from './util.js';

const FIELD_NAMES = { badge: 'Badge', level: 'Difficulty', ijru_level: 'IJRU level', target: 'Target', related: 'Related manipulation', gif_url: 'GIF', source_page: 'Source page',
  required_elements: 'Required element', leads_to: 'Next trick', teaching_notes: 'Teaching notes', common_mistakes: 'Common mistakes', review_notes: 'Review notes' };

/** A video that waits for a tap, so several can sit next to each other. */
function StillVideo({ url, title }) {
  const src = embedUrl(url);
  if (!src) return <div className="merge-video none">{url ? 'Can’t be played here' : 'No video'}</div>;
  if (isDirectVideo(src)) return <video className="merge-video" src={src} controls muted playsInline />;
  return <iframe className="merge-video" src={src.replace('autoplay=1', 'autoplay=0')} title={title} loading="lazy" allow="fullscreen; picture-in-picture; encrypted-media" allowFullScreen />;
}

/** Combine two or more challenges into one that keeps all their videos. */
export default function MergeSkills({ skills, onClose, onMerged }) {
  const { run } = useApp();
  const [keep, setKeep] = useState(skills[0].id);
  const [plan, setPlan] = useState(null);
  const [name, setName] = useState('');
  const [videos, setVideos] = useState([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const ids = skills.map((s) => s.id);
  const key = ids.join(',');

  useEffect(() => {
    let stale = false;
    setPlan(null); setErr('');
    api.mergeSkills({ keep, ids: key.split(','), preview: true }).then((p) => {
      if (stale) return;
      setPlan(p); setName(p.name); setVideos(p.videos);
    }).catch((e) => !stale && setErr(e.message));
    return () => { stale = true; };
  }, [keep, key]);

  const kept = skills.find((s) => s.id === keep);
  const differs = [
    ['category', 'category'], ['level', 'difficulty'], ['ijru_level', 'IJRU level'], ['target', 'target'],
  ].filter(([f]) => new Set(skills.map((s) => s[f]).filter(Boolean)).size > 1).map(([, label]) => label);

  const makeMain = (i) => setVideos((v) => [v[i], ...v.filter((_, x) => x !== i)]);
  const setLabel = (i, label) => setVideos((v) => v.map((x, n) => (n === i ? { ...x, label } : x)));

  async function merge() {
    setBusy(true);
    try {
      await run(() => api.mergeSkills({ keep, ids, name, videos }), `Merged into “${name}”`);
      onMerged(keep);
    } catch { setBusy(false); }
  }

  return (
    <Modal title={`Merge ${skills.length} challenges into one`} onClose={onClose} wide
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!plan || busy || !name.trim()} onClick={merge}>Merge into one</button></>}>
      <p className="muted small">Pick which one to keep. Its details win, and the videos from the others are added to it.</p>
      <div className="merge-cols">
        {skills.map((s) => {
          const vids = skillVideos(s);
          return (
            <label key={s.id} className={`merge-card ${s.id === keep ? 'on' : ''}`}>
              <StillVideo url={vids[0]?.url} title={s.name} />
              <span className="merge-pick"><input type="radio" name="merge-keep" checked={s.id === keep} onChange={() => setKeep(s.id)} /> <b>Keep {s.id}</b></span>
              <span>{skillLabel(s)}</span>
              <small className="muted">{[s.category, s.level && `${s.level} star`, s.ijru_level !== '' && `IJRU ${s.ijru_level}`, vids.length > 1 && `${vids.length} videos`].filter(Boolean).join(' · ')}</small>
            </label>
          );
        })}
      </div>

      {differs.length > 0 && (
        <p className="banner warn">These don’t have the same {differs.join(' or ')}, so they may be different tricks. If you merge them, athletes can’t check them off separately.</p>
      )}
      {err && <p className="banner warn">{err}</p>}

      {plan && <>
        <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        {videos.length > 0 && <>
          <h3 className="merge-h">Videos on this trick</h3>
          <p className="muted small">The first one is the main video. Labels show on the buttons athletes tap to switch videos.</p>
          <ol className="merge-videos">
            {videos.map((v, i) => (
              <li key={v.url}>
                <span className="seq">{i + 1}</span>
                <input value={v.label} disabled={i === 0} placeholder={i === 0 ? 'Main video' : 'Label, like Demo or Tutorial'} aria-label={`Label for video ${i + 1}`} onChange={(e) => setLabel(i, e.target.value)} />
                <span className="muted small merge-url">{v.url}</span>
                {i > 0 ? <button type="button" className="btn ghost sm" onClick={() => makeMain(i)}>Make main</button> : <span className="tag">Main</span>}
              </li>
            ))}
          </ol>
        </>}
        <ul className="merge-notes small">
          {plan.filled.length > 0 && <li>Filled in from the others: {plan.filled.map((f) => `${FIELD_NAMES[f.field] || f.field}${['level', 'ijru_level', 'target'].includes(f.field) ? ` ${f.value}` : ''}`).join(', ')}.</li>}
          {plan.athletes > 0 && <li>{plan.athletes} athlete{plan.athletes > 1 ? 's' : ''} will have {kept?.id} on their workout instead. Anything already checked off stays checked off.</li>}
          {plan.combos > 0 && <li>{plan.combos} combo{plan.combos > 1 ? 's' : ''} will use {kept?.id} instead.</li>}
          <li><b>{plan.remove.join(', ')}</b> will be removed. This can’t be undone.</li>
        </ul>
      </>}
      {!plan && !err && <p className="muted"><Icon name="play" size={14} /> Checking…</p>}
    </Modal>
  );
}
