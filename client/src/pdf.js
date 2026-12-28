import { create } from 'qrcode';
import { HOWTO, isHowTo, noteVideos, moveText, prereqText, buildTree, familySkills, familyVideoUrl, isVariant, shareUrl, skillLabel } from './util.js';

// Compact, two-column, paper-saving checklist PDF.
const NAVY = [11, 30, 58];
const ORANGE = [255, 90, 31];
const LINK = [29, 78, 216];
const GREY = [110, 116, 128];
const LINE = [222, 227, 235];
const CAT_COLORS = { Manipulation: [37, 99, 235], Multiples: [255, 90, 31], Power: [16, 163, 127] };

const PAGE = { margin: 28, gutter: 18, headerH: 38, footer: 22 };
const FS = { item: 8.6, note: 7.3, fam: 9, cat: 8.5 };

/** Generate and download a branded PDF checklist for one athlete. */
export const exportPdf = (sheet, opts) => exportPdfMany([sheet], opts);

/** One PDF; each athlete (or poster) starts on a new page, laid out in two columns. */
export async function exportPdfMany(sheets, { showNotes = false, poster = false, qr = true, filename } = {}) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const colW = (W - PAGE.margin * 2 - PAGE.gutter) / 2;
  const top = PAGE.headerH + 14;
  const bottom = H - PAGE.footer;
  let athlete;
  let noBox = false; // video-board athletes get a video link sheet, not a checklist
  let col = 0;
  let y = top;

  const header = () => {
    doc.setFillColor(...NAVY); doc.rect(0, 0, W, PAGE.headerH, 'F');
    doc.setFillColor(...ORANGE); doc.rect(0, PAGE.headerH, W, 2.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bolditalic'); doc.setFontSize(14);
    doc.text('ROPEWORKS', PAGE.margin, 19);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(6.5); doc.setTextColor(...ORANGE);
    doc.text('TRAINING STUDIO', PAGE.margin, 29);
    doc.setTextColor(255, 255, 255); doc.setFontSize(13);
    doc.text(athlete.name + (athlete.addon ? '  ·  add-on' : ''), W - PAGE.margin, 19, { align: 'right' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5);
    doc.text([athlete.age && `Age ${athlete.age}`, athlete.group_notes, !poster && new Date().toLocaleDateString()].filter(Boolean).join('  ·  '),
      W - PAGE.margin, 30, { align: 'right' });
    doc.setFontSize(7); doc.setTextColor(150);
    doc.text(`Page ${doc.internal.getNumberOfPages()}`, W - PAGE.margin, H - 10, { align: 'right' });
  };
  const x0 = () => PAGE.margin + col * (colW + PAGE.gutter);
  const newPage = () => { doc.addPage(); header(); col = 0; y = top; };
  /** Make room for `h` points; moves to the next column/page if needed. */
  const room = (h) => {
    if (y + h <= bottom) return;
    if (col === 0) { col = 1; y = top; } else newPage();
  };

  const text = (str, x, yy, { size = FS.item, style = 'normal', color = [20, 24, 32], maxW } = {}) => {
    doc.setFont('helvetica', style); doc.setFontSize(size); doc.setTextColor(...color);
    const lines = maxW ? doc.splitTextToSize(str, maxW) : [str];
    doc.text(lines, x, yy);
    return lines.length;
  };
  const link = (label, url, xRight, yy, size = 7.2) => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(size); doc.setTextColor(...LINK);
    const w = doc.getTextWidth(label);
    doc.textWithLink(label, xRight - w, yy, { url });
    return w;
  };
  /** QR code (also a tappable link), for reading the PDF on paper. */
  const QR = 38;
  const qrCode = (url, x, yy) => {
    const { modules } = create(url, { errorCorrectionLevel: 'L' });
    const n = modules.size;
    const m = QR / n;
    doc.setFillColor(0, 0, 0);
    // One rectangle per run of dark squares keeps the file small and the edges clean.
    for (let r = 0; r < n; r += 1) {
      for (let c = 0; c < n; c += 1) {
        if (!modules.get(r, c)) continue;
        const from = c;
        while (c + 1 < n && modules.get(r, c + 1)) c += 1;
        doc.rect(x + from * m, yy + r * m, (c - from + 1) * m, m + 0.02, 'F');
      }
    }
    doc.link(x, yy, QR, QR, { url });
  };
  const box = (x, yy, on) => {
    doc.setDrawColor(60); doc.setLineWidth(0.7); doc.rect(x, yy - 7, 7.5, 7.5);
    if (on) { doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...ORANGE); doc.text('X', x + 1.3, yy - 0.6); }
  };

  const LH = 10.5; // wrapped-line height
  /** Height a row will take (label may wrap). */
  const rowLines = (label, linkW, note, withQr = false) => {
    const qrW = withQr ? QR + 8 : 0;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(FS.item);
    const n = doc.splitTextToSize(label, colW - 14 - qrW - (linkW || 0)).length;
    doc.setFontSize(FS.note);
    const m = note ? doc.splitTextToSize(note, colW - 14 - qrW).length : 0;
    return { n, m, h: Math.max((n - 1) * LH + 14 + m * 9, withQr ? QR + 7 : 0) };
  };
  const linkWidth = (word) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(7.2); return doc.getTextWidth(word) + 8; };
  const item = (label, { done, url, gif, note, color, style, word = noBox ? 'watch' : 'video', scan = qr } = {}) => {
    const withQr = !!url && scan;
    const qrW = withQr ? QR + 8 : 0;
    const links = (url ? linkWidth(word) : 0) + (gif ? 22 : 0);
    const { h } = rowLines(label, links, note, withQr);
    room(h);
    const x = x0();
    const base = y + 8;
    if (!noBox) box(x, base, done);
    const n = text(label, noBox ? x : x + 13, base, { maxW: colW - 14 - qrW - links, color, style });
    let right = x + colW - qrW;
    if (url) right -= link(word, url, right, base) + 6;
    if (gif) link('gif', gif, right, base);
    let end = base + (n - 1) * LH;
    if (note) end += text(note, x + 13, end + 9, { size: FS.note, color: GREY, maxW: colW - 14 - qrW }) * 9;
    if (withQr) { qrCode(url, x + colW - QR, y + 1); end = Math.max(end, y + QR - 1); }
    doc.setDrawColor(...LINE); doc.setLineWidth(0.4); doc.line(x, end + 3.5, x + colW, end + 3.5);
    y = end + 6;
  };

  const catBand = (name, color) => {
    room(16 + 28);
    doc.setFillColor(...color); doc.rect(x0(), y, colW, 13, 'F');
    text(name.toUpperCase(), x0() + 5, y + 9.3, { size: FS.cat, style: 'bold', color: [255, 255, 255] });
    y += 17;
  };

  sheets.forEach((sheet, idx) => {
    const { skills, combos, done, comboByCheckpoint, all = skills, videoBoard = false, fresh, onlyNew, notes = [] } = sheet;
    noBox = videoBoard;
    athlete = onlyNew ? { ...sheet.athlete, addon: true } : sheet.athlete;
    if (idx > 0) doc.addPage();
    header(); col = 0; y = top;

    for (const c of buildTree(skills, all).filter((x) => x.subs.length)) {
      catBand(c.name, CAT_COLORS[c.name] || NAVY);
      for (const s of c.subs) for (const f of s.families) {
        // Keep a family together in one column when it fits.
        const famVideo = familyVideoUrl(familySkills(all, f.name));
        const famUrl = famVideo ? shareUrl(famVideo) : '';
        const headH = famUrl && qr ? QR + 6 : 14;
        // The first step's lesson is the family's instructional video, shown once beside the family name.
        const own = (sk) => (sk.video_url && sk.video_url !== famVideo ? sk.video_url : '');
        const rows = f.skills.map((sk) => rowLines(skillLabel(sk), own(sk) ? linkWidth(isHowTo(sk) ? HOWTO.toLowerCase() : 'video') : 0, showNotes ? sk.teaching_notes : '', qr && !!own(sk)).h
          + (comboByCheckpoint[sk.id] || []).length * 14);
        const famH = headH + 1 + rows.reduce((a, b) => a + b, 0);
        if (famH < bottom - top) room(famH); else room(headH + 1 + (rows[0] || 0));
        const x = x0();
        text(f.name, x, y + 9, { size: FS.fam, style: 'bold', color: NAVY });
        doc.setFont('helvetica', 'bold'); doc.setFontSize(FS.fam);
        const nameW = doc.getTextWidth(f.name);
        text(s.name, x + nameW + 5, y + 9, { size: 6.8, color: GREY });
        if (famUrl) {
          link(HOWTO.toLowerCase(), famUrl, x + colW - (qr ? QR + 8 : 0), y + (qr ? 20 : 9));
          if (qr) qrCode(famUrl, x + colW - QR, y + 2);
        }
        y += headH;
        for (const sk of f.skills) {
          item(skillLabel(sk) + (isVariant(sk, f) ? ` (${sk.subcategory || sk.category})` : '') + (fresh?.has(`skill:${sk.id}`) && !onlyNew ? '  NEW' : ''), {
            done: done.has(`skill:${sk.id}`), url: own(sk) ? shareUrl(own(sk)) : '', ...(isHowTo(sk) ? { word: HOWTO.toLowerCase() } : {}), gif: sk.gif_url || '', note: [prereqText(sk, Object.fromEntries(all.map((x) => [x.id, x]))) && `Before this: ${prereqText(sk, Object.fromEntries(all.map((x) => [x.id, x])))}`, showNotes ? sk.teaching_notes : ''].filter(Boolean).join(' · '),
          });
          for (const cb of comboByCheckpoint[sk.id] || []) {
            item(`Try this combo: ${cb.name}`, { done: done.has(`combo:${cb.id}`), url: cb.video_url ? shareUrl(cb.video_url) : '', scan: false, color: ORANGE, style: 'bolditalic' });
          }
        }
        y += 5;
      }
    }
    if (combos.length) {
      catBand('Combos & routines', ORANGE);
      const names = Object.fromEntries(combos.map((c) => [c.id, c.name]));
      for (const c of combos) {
        const after = (c.after_combos || []).filter((id) => names[id]).map((id) => names[id]);
        const note = [after.length ? `Ready after: ${after.join(', ')}` : '', showNotes ? c.notes : ''].filter(Boolean).join(' · ');
        item(`${c.name} (${c.kind})`, { done: done.has(`combo:${c.id}`), url: c.video_url ? shareUrl(c.video_url) : '', note });
      }
    }
    // Coach notes: working skills, combos and the routine written in order
    const active = onlyNew ? [] : notes.filter((n) => !n.done);
    const byId = Object.fromEntries(all.map((x) => [x.id, x]));
    const comboById = Object.fromEntries((sheet.allCombos || combos).map((x) => [x.id, x]));
    if (active.length) {
      catBand('Working on', NAVY);
      for (const [k, label] of [['skill', 'Working skills'], ['combo', 'Working combos'], ['routine', 'Routine']]) {
        for (const n of active.filter((x) => x.kind === k)) {
          room(30);
          text(`${label}: ${n.title || ''}`, x0(), y + 9, { size: FS.fam, style: 'bold', color: NAVY, maxW: colW - 40 });
          let right = x0() + colW;
          for (const v of noteVideos(n, byId, comboById).reverse()) right -= link(v.label.toLowerCase(), shareUrl(v.url), right, y + 9) + 6;
          y += 14;
          const lines = String(n.notes || '').split('\n').map((x) => x.trim()).filter(Boolean);
          lines.forEach((l, i) => {
            doc.setFont('helvetica', 'normal'); doc.setFontSize(FS.item);
            const wrapped = doc.splitTextToSize(k === 'skill' ? l : `${i + 1}. ${moveText(l, byId, comboById)}`, colW - 6);
            room(wrapped.length * LH + 2);
            text(wrapped.join('\n'), x0() + 4, y + 8, { color: [20, 24, 32] });
            y += wrapped.length * LH + 1.5;
          });
          y += 6;
        }
      }
    }
  });

  doc.save(filename || (sheets.length === 1
    ? `Ropeworks-${sheets[0].athlete.name.replace(/[^\w]+/g, '-')}-checklist.pdf`
    : `Ropeworks-${poster ? 'posters' : 'workouts'}-${new Date().toISOString().slice(0, 10)}.pdf`));
}
