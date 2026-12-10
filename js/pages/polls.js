// ─────────────────────────────────────────────────────────────
//  Umfragen (Intern): Raider füllen aus und sehen nur ihre eigenen Antworten,
//  Offis erstellen Umfragen und werten pro Spieler aus.
// ─────────────────────────────────────────────────────────────
import { store, auth } from '../store.js';
import { esc, h, toast, openModal, confirmModal, clsColor, CLASSES, specImg, sortPlayers, matchPlayer, todayIso } from '../ui.js';
import { classIconUrl } from '../classstrip.js';
import { QTYPES, watchMyAnswer, saveAnswer, missingRequired, isEmpty, answerText, newId, isOpen, isExpired, endsText, endsLong } from '../polls.js';
import { RUF } from '../guidereads.js';

// Entwürfe liegen in der Offi-Collection comps (comps/polldraft__<id>) – Raider können sie dort nicht lesen.
// Beim Veröffentlichen wandern sie nach polls/<id>.
const DRAFT = 'polldraft__';
const isDraftId = id => String(id).startsWith(DRAFT);
const pollFields = p => ({ title: p.title || '', desc: p.desc || '', questions: p.questions || [], ends: p.ends || '', by: p.by || '', created: p.created || new Date().toISOString() });
/** kleines Etikett „⏳ noch 3 Tage“ (gold am letzten Tag) */
const endsPill = p => p.ends && !p.draft ? `<span class="poll-ends ${isExpired(p) ? 'over' : endsText(p) === 'endet heute' ? 'soon' : ''}">⏳ ${endsText(p)}</span>` : '';

const fmtAt = iso => iso ? new Date(iso).toLocaleString('de-AT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

export function render(root, { params = [] } = {}) {
  return params[0] ? renderPoll(root, decodeURIComponent(params[0])) : renderList(root);
}

// ── Übersicht ────────────────────────────────────────────────
function renderList(root) {
  const officer = auth.isOfficer;
  const el = h(`
    <div class="container page">
      <div class="page-head">
        <div>
          <div class="eyebrow">Intern</div>
          <h2 class="page-title">Umfragen</h2>
          <p class="page-sub">${officer ? 'Umfragen erstellen und pro Spieler auswerten. Raider sehen nur ihre eigenen Antworten.' : 'Offene Umfragen der Gildenleitung. Deine Antworten sieht nur die Leitung.'}</p>
        </div>
        <div class="page-actions">${officer ? '<button class="btn btn-primary" data-new>+ Neue Umfrage</button>' : ''}</div>
      </div>
      <div class="poll-grid" data-grid><div class="loading">Lade…</div></div>
    </div>`);
  root.appendChild(el);
  el.querySelector('[data-new]')?.addEventListener('click', () => editPoll(null));

  let polls = [], mine = {}, answers = [], players = [];
  const mySubs = new Map();
  function syncMine() {
    for (const p of polls) if (!p.draft && !mySubs.has(p.id)) mySubs.set(p.id, watchMyAnswer(p.id, a => { mine[p.id] = a; draw(); }));
  }
  function draw() {
    const grid = el.querySelector('[data-grid]');
    // Entwürfe sehen nur Offis (oben einsortiert)
    const list = polls.filter(p => officer || !p.draft).sort((a, b) => (!!b.draft - !!a.draft) || (isOpen(b) - isOpen(a)) || String(b.created).localeCompare(String(a.created)));
    if (!list.length) { grid.innerHTML = `<div class="empty"><div class="big">🗳️</div>Noch keine Umfragen.${officer ? ' Über „+ Neue Umfrage" anlegen.' : ''}</div>`; return; }
    const total = players.filter(p => p.active !== false).length;
    grid.innerHTML = list.map(p => {
      const my = mine[p.id];
      const n = answers.filter(a => a.pollId === p.id).length;
      const status = p.draft ? '<span class="muted">Nur für Offis sichtbar · noch nicht veröffentlicht</span>' : my ? `<span class="ready">✓ Beantwortet</span>` : isOpen(p) ? `<span class="unread-txt">Noch nicht ausgefüllt</span>` : '<span class="muted">Geschlossen</span>';
      return `<a class="card poll-card ${isOpen(p) && !my ? 'unread' : ''} ${isOpen(p) || p.draft ? '' : 'closed'} ${p.draft ? 'draft' : ''}" href="#/umfragen/${encodeURIComponent(p.id)}">
        ${isOpen(p) && !my ? `<div class="gc-ruf">${RUF}</div>` : ''}
        <div class="poll-top">${p.draft ? '<span class="draft-badge">Entwurf</span>' : isOpen(p) ? '<span class="raid-badge">Offen</span>' : '<span class="raid-season">Geschlossen</span>'}<span class="muted">${(p.questions || []).length} Fragen</span>${endsPill(p)}</div>
        <div class="nm">${esc(p.title)}</div>
        ${p.desc ? `<div class="poll-desc">${esc(p.desc)}</div>` : ''}
        <div class="meta">${status}</div>
        ${officer && !p.draft ? `<span class="gr-pill ${n >= total && total ? 'full' : ''}">${n}/${total} beantwortet</span>` : ''}
      </a>`;
    }).join('');
  }
  let pubs = [], drafts = [], migrated = false;
  const merge = () => { polls = [...pubs.filter(p => !p.draft), ...drafts]; syncMine(); draw(); };
  const unsubs = [
    store.watchCol('polls', ps => {
      pubs = ps;
      // Alte Entwürfe (früher in polls gespeichert) einmalig in die Offi-Collection verschieben
      // Abgelaufene Umfragen automatisch schließen (macht der erste Offi, der die Seite öffnet)
      if (officer) ps.filter(p => p.open && !p.draft && isExpired(p)).forEach(p => store.set('polls', p.id, { open: false }).catch(() => {}));
      if (officer && !migrated) { migrated = true; ps.filter(p => p.draft).forEach(p => store.set('comps', DRAFT + p.id, { ...pollFields(p), draft: true, open: false }).then(() => store.remove('polls', p.id)).catch(() => {})); }
      merge();
    }),
    ...(officer ? [
      store.watchCol('comps', cs => { drafts = cs.filter(c => isDraftId(c.id)).map(c => ({ ...c, draft: true, open: false })); merge(); }),
      store.watchCol('pollAnswers', as => { answers = as; draw(); }), store.watchCol('players', ps => { players = ps; draw(); })] : []),
  ];
  return () => { unsubs.forEach(u => u()); mySubs.forEach(u => u()); };
}

// ── Einzelne Umfrage ─────────────────────────────────────────
function renderPoll(root, pollId) {
  const officer = auth.isOfficer;
  const el = h(`
    <div class="container page">
      <a href="#/umfragen" class="back-link">← Alle Umfragen</a>
      <div class="page-head">
        <div>
          <div class="eyebrow" data-eyebrow>Umfrage</div>
          <h2 class="page-title" data-title>–</h2>
          <p class="page-sub" data-desc></p>
        </div>
        <div class="page-actions">${officer ? `
          <button class="btn btn-ghost btn-sm" data-toggle>Schließen</button>
          <button class="btn btn-ghost btn-sm" data-edit>Bearbeiten</button>
          <button class="btn btn-danger btn-sm" data-del>Löschen</button>` : ''}</div>
      </div>
      ${officer ? `<div class="guide-tabs"><button class="guide-tab" data-view="fill">Ausfüllen</button><button class="guide-tab" data-view="eval">Auswertung</button></div>` : ''}
      <div data-body><div class="loading">Lade…</div></div>
    </div>`);
  root.appendChild(el);
  const $ = s => el.querySelector(s);

  let poll, my, editing = false, draft = {}, view = officer ? (sessionStorage.getItem('pn-poll-view') || 'eval') : 'fill';
  let answers = [], players = [], reads = [], openRow = null;

  el.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { view = b.dataset.view; try { sessionStorage.setItem('pn-poll-view', view); } catch {} draw(); });
  $('[data-edit]')?.addEventListener('click', () => editPoll(poll, answers.filter(a => a.pollId === pollId).length));
  $('[data-toggle]')?.addEventListener('click', async () => {
    if (poll.draft) return publishPoll(poll);
    const open = isOpen(poll);
    // Wieder öffnen nach Ablauf: Enddatum entfernen, sonst wäre sie sofort wieder zu
    await store.set('polls', pollId, { open: !open, ...(!open && isExpired(poll) ? { ends: '' } : {}) }); toast(open ? 'Umfrage geschlossen' : 'Umfrage geöffnet');
  });
  $('[data-del]')?.addEventListener('click', async () => {
    if (!await confirmModal('Umfrage löschen?', 'Die Umfrage und alle Antworten werden gelöscht.')) return;
    if (isDraftId(pollId)) { await store.remove('comps', pollId); toast('Entwurf gelöscht'); location.hash = '#/umfragen'; return; }
    for (const a of answers.filter(a => a.pollId === pollId)) await store.remove('pollAnswers', a.id);
    await store.remove('polls', pollId); toast('Gelöscht'); location.hash = '#/umfragen';
  });

  // Infobox rechts neben dem Formular (am Handy darunter)
  const sideBox = () => {
    const qs = poll.questions || [];
    const req = qs.filter(q => q.required).length;
    const n = new Set(answers.filter(a => a.pollId === pollId).map(a => a.uid)).size, total = players.filter(p => p.active !== false).length;
    return `<aside class="card card-pad poll-side">
      ${poll.ends ? `<div class="ps-ends ${endsText(poll) === 'endet heute' ? 'soon' : ''}"><span>⏳</span><div><b>${esc(endsText(poll))}</b><small>bis ${esc(endsLong(poll))}</small></div></div>` : '<div class="ps-row muted">Kein Enddatum</div>'}
      <div class="ps-row"><span>Fragen</span><b>${qs.length}${req ? ` <small>· ${req} Pflicht</small>` : ''}</b></div>
      ${officer && !poll.draft ? `<div class="ps-row"><span>Beantwortet</span><b>${n} / ${total}</b></div><div class="progress-track"><div class="progress-fill" style="width:${total ? n / total * 100 : 0}%"></div></div>` : ''}
      <p class="ps-note">🔒 Deine Antworten sehen nur du und die Gildenleitung.</p>
    </aside>`;
  };

  function draw() {
    const body = $('[data-body]');
    if (poll === undefined) return;
    if (!poll || (poll.draft && !officer)) { body.innerHTML = '<div class="empty">Umfrage nicht gefunden.</div>'; return; }
    $('[data-title]').textContent = poll.title;
    $('[data-desc]').textContent = poll.desc || '';
    $('[data-eyebrow]').innerHTML = `Umfrage · ${poll.draft ? '<span style="color:var(--gold)">Entwurf – nur Offis sehen das</span>' : isOpen(poll) ? `<span style="color:var(--venom)">offen</span>${poll.ends ? ` · ${endsText(poll)}` : ''}` : 'geschlossen'}`;
    const tg = $('[data-toggle]');
    if (tg) { tg.textContent = poll.draft ? '🚀 Jetzt veröffentlichen' : isOpen(poll) ? 'Schließen' : 'Wieder öffnen'; tg.className = `btn btn-sm ${poll.draft ? 'btn-primary' : 'btn-ghost'}`; }
    if (poll.draft && view === 'eval') view = 'fill';
    el.querySelectorAll('[data-view]').forEach(b => {
      b.classList.toggle('active', b.dataset.view === view);
      if (b.dataset.view === 'eval') b.textContent = `Auswertung (${answers.filter(a => a.pollId === pollId).length})`;
    });
    if (view === 'eval' && officer) drawEval(body); else drawFill(body);
  }

  // ── Ausfüllen / eigene Antworten ────────────────────────────
  function drawFill(body) {
    const qs = poll.questions || [];
    if (my && !editing) {
      body.innerHTML = `<div class="poll-fill"><div class="card card-pad poll-form">
        <div class="gr-done" style="margin-bottom:14px">✓ Deine Antworten · ${esc(fmtAt(my.at))}</div>
        ${qs.map(q => `<div class="pq"><div class="pq-label">${esc(q.label)}</div><div class="pq-answer">${esc(answerText(q, my.answers?.[q.id])).replace(/\n/g, '<br>')}</div></div>`).join('')}
        ${isOpen(poll) ? '<button class="btn btn-ghost" data-change style="margin-top:8px">Antworten ändern</button>' : '<p class="hint">Die Umfrage ist geschlossen.</p>'}
        <p class="hint" style="margin-top:12px">Nur du und die Gildenleitung sehen deine Antworten.</p>
      </div>${sideBox()}</div>`;
      body.querySelector('[data-change]')?.addEventListener('click', () => { editing = true; draft = structuredClone(my.answers || {}); draw(); });
      return;
    }
    if (!isOpen(poll) && !poll.draft) { body.innerHTML = '<div class="empty"><div class="big">🔒</div>Diese Umfrage ist geschlossen.</div>'; return; }
    body.innerHTML = `${poll.draft ? '<div class="draft-note">👁️ <b>Vorschau</b> – so sehen die Raider die Umfrage. Absenden geht erst nach dem Veröffentlichen.</div>' : ''}<div class="poll-fill"><form class="card card-pad poll-form" data-form novalidate>
      ${qs.map((q, i) => `<div class="pq" data-q="${esc(q.id)}">
        <div class="pq-label">${i + 1}. ${esc(q.label)}${q.required ? ' <span class="req">*</span>' : ''}</div>
        ${inputHtml(q, draft[q.id])}
      </div>`).join('')}
      <div class="poll-actions">
        <button class="btn btn-primary" type="submit" ${poll.draft ? 'disabled title="Erst nach dem Veröffentlichen"' : ''}>${my ? 'Änderungen speichern' : 'Absenden'}</button>
        ${my ? '<button class="btn btn-ghost" type="button" data-cancel>Abbrechen</button>' : ''}
        <span class="hint">* Pflichtfrage · Deine Antworten sieht nur die Gildenleitung.</span>
      </div>
    </form>${sideBox()}</div>`;
    const form = body.querySelector('[data-form]');
    form.addEventListener('input', () => { draft = readForm(form, qs); });
    form.addEventListener('change', () => { draft = readForm(form, qs); });
    body.querySelector('[data-cancel]')?.addEventListener('click', () => { editing = false; draw(); });
    form.onsubmit = async e => {
      e.preventDefault();
      draft = readForm(form, qs);
      const miss = missingRequired(poll, draft);
      form.querySelectorAll('.pq').forEach(d => d.classList.toggle('pq-miss', miss.some(q => q.id === d.dataset.q)));
      if (miss.length) { toast(`Bitte noch ${miss.length} Pflichtfrage${miss.length > 1 ? 'n' : ''} ausfüllen`, 'err'); return; }
      try { await saveAnswer(poll, draft); editing = false; toast('Danke – gespeichert'); window.scrollTo({ top: 0, behavior: 'smooth' }); }
      catch (err) { console.error(err); toast('Speichern fehlgeschlagen', 'err'); }
    };
  }

  // ── Auswertung (nur Offis) ─────────────────────────────────
  function drawEval(body) {
    const qs = poll.questions || [];
    const list = answers.filter(a => a.pollId === pollId).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const active = players.filter(p => p.active !== false);
    const mapped = new Map(reads.filter(r => r.playerId).map(r => [r.id, r.playerId]));
    const who = a => players.find(p => p.id === mapped.get(a.uid)) || matchPlayer(active, a.name);
    const doneIds = new Set(list.map(who).filter(Boolean).map(p => p.id));
    const missing = sortPlayers(active.filter(p => !doneIds.has(p.id)));
    const chip = p => `<span class="abs-pill" style="--cls:${clsColor(p.klasse)}">${specImg(p, 16)}${esc(p.name)}</span>`;
    const nameOf = a => { const p = who(a); return p ? `<span style="color:${clsColor(p.klasse)};font-weight:600">${esc(p.name)}</span>` : `${esc(a.name)} <span class="muted">(Discord)</span>`; };

    const pct = n => list.length ? `${Math.round(n / list.length * 100)} %` : '';
    const summary = q => {
      const vals = list.map(a => ({ a, v: a.answers?.[q.id] })).filter(x => !isEmpty(x.v));
      if (QTYPES[q.type]?.options) {
        const counts = q.options.map(o => ({ o, who: vals.filter(x => Array.isArray(x.v) ? x.v.includes(o) : x.v === o).map(x => x.a) }));
        const max = Math.max(1, ...counts.map(c => c.who.length));
        return counts.map(c => `<div class="ev-opt">
          <span class="ev-o">${esc(c.o)}</span>
          <div class="ev-bar"><span style="width:${c.who.length / max * 100}%"></span></div>
          <span class="ev-n">${c.who.length}<small>${pct(c.who.length)}</small></span>
          <div class="ev-who">${c.who.map(nameOf).join(', ')}</div>
        </div>`).join('');
      }
      if (q.type === 'reroll') {   // pro Klasse: Anzahl + wer, mit Icon
        const need = q.need || [];
        const counts = Object.entries(CLASSES).map(([k, c]) => ({ k, c, need: need.includes(k), who: vals.filter(x => [].concat(x.v).includes(k)).map(x => x.a) }))
          .filter(x => x.who.length || x.need).sort((a, b) => b.need - a.need || b.who.length - a.who.length || a.c.name.localeCompare(b.c.name));
        if (!counts.length) return '<span class="muted">Noch keine Antworten.</span>';
        const max = Math.max(1, ...counts.map(c => c.who.length));
        return counts.map(x => `<div class="ev-opt" style="--cls:${x.c.color}">
          <span class="ev-o ev-cls"><img src="${classIconUrl(x.k)}" alt="">${esc(x.c.name)}${x.need ? '<em class="ev-need">Gesucht</em>' : ''}</span>
          <div class="ev-bar"><span style="width:${x.who.length / max * 100}%;background:${x.c.color}"></span></div>
          <span class="ev-n">${x.who.length}<small>${pct(x.who.length)}</small></span>
          <div class="ev-who">${x.who.length ? x.who.map(nameOf).join(', ') : '<span class="muted">noch niemand</span>'}</div>
        </div>`).join('');
      }
      if (q.type === 'scale') {
        const nums = vals.map(x => Number(x.v));
        const avg = nums.length ? nums.reduce((s, n) => s + n, 0) / nums.length : 0;
        const steps = Array.from({ length: q.max || 5 }, (_, i) => i + 1);
        const max = Math.max(1, ...steps.map(s => nums.filter(n => n === s).length));
        return `<div class="ev-avg">Ø <b>${avg ? avg.toLocaleString('de-AT', { maximumFractionDigits: 1 }) : '–'}</b> / ${q.max || 5}</div>
          <div class="ev-scale">${steps.map(s => { const n = nums.filter(x => x === s).length; return `<div class="ev-col" title="${n}× ${s}"><b>${n || ''}</b><span style="height:${n / max * 100}%"></span><small>${s}</small></div>`; }).join('')}</div>
          ${q.low || q.high ? `<div class="ev-ends"><span>${esc(q.low || '')}</span><span>${esc(q.high || '')}</span></div>` : ''}`;
      }
      return vals.length ? `<div class="ev-texts">${vals.map(x => `<div class="ev-text"><div>${nameOf(x.a)}</div><p>${esc(x.v).replace(/\n/g, '<br>')}</p></div>`).join('')}</div>` : '<span class="muted">Noch keine Antworten.</span>';
    };

    body.innerHTML = `
      <div class="card card-pad">
        <div class="gr-head"><b>${list.length}</b> Antworten · ${doneIds.size} von ${active.length} aktiven Spielern</div>
        <div class="progress-track" style="margin:10px 0 14px"><div class="progress-fill" style="width:${active.length ? doneIds.size / active.length * 100 : 0}%"></div></div>
        ${missing.length ? `<div class="comp-section-title">Fehlt noch (${missing.length})</div><div class="abs-claims">${missing.map(chip).join('')}</div>` : '<span class="abs-all">Alle aktiven Spieler haben teilgenommen ✓</span>'}
        ${(() => { const un = list.filter(a => !who(a)); return un.length ? `<div class="rc-unknown" style="margin-top:14px"><div class="comp-section-title" style="margin-bottom:8px">Discord-Namen ohne Roster-Spieler – einmal zuordnen (gilt auch für Taktiken)</div>
          ${un.map(a => `<div class="rc-map"><span>${esc(a.name)}</span><select class="select" data-map="${esc(a.uid)}"><option value="">– wählen –</option>${sortPlayers(active).map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></div>`).join('')}</div>` : ''; })()}
        <div style="margin-top:14px"><button class="btn btn-ghost btn-sm" data-csv>Als CSV herunterladen</button></div>
      </div>
      <div class="card" style="margin-top:16px;overflow:auto">
        <div class="abs-list-head"><div class="comp-section-title" style="margin:0">Antworten pro Spieler</div></div>
        ${list.length ? `<table class="ev-table"><thead><tr><th>Spieler</th><th>Abgegeben</th><th></th></tr></thead><tbody>
          ${list.map(a => `<tr class="ev-row ${openRow === a.id ? 'open' : ''}" data-row="${esc(a.id)}"><td>${nameOf(a)}</td><td class="muted">${esc(fmtAt(a.at))}</td><td class="muted" style="text-align:right">${openRow === a.id ? '▲' : '▼'}</td></tr>
            ${openRow === a.id ? `<tr class="ev-detail"><td colspan="3">${qs.map(q => `<div class="pq"><div class="pq-label">${esc(q.label)}</div><div class="pq-answer">${esc(answerText(q, a.answers?.[q.id])).replace(/\n/g, '<br>')}</div></div>`).join('')}</td></tr>` : ''}`).join('')}
        </tbody></table>` : '<div class="empty" style="border:none;margin:0">Noch keine Antworten.</div>'}
      </div>
      <div class="comp-section-title" style="margin:22px 0 10px">Zusammenfassung pro Frage</div>
      ${qs.map((q, i) => `<div class="card card-pad ev-q"><div class="pq-label">${i + 1}. ${esc(q.label)} <span class="muted">· ${QTYPES[q.type]?.label || ''}</span></div>${summary(q)}</div>`).join('')}`;

    body.querySelectorAll('[data-map]').forEach(sel => sel.onchange = async () => {
      if (!sel.value) return;
      await store.set('guideReads', sel.dataset.map, { playerId: sel.value });
      toast('Zugeordnet');
    });
    body.querySelectorAll('[data-row]').forEach(tr => tr.onclick = () => { openRow = openRow === tr.dataset.row ? null : tr.dataset.row; draw(); });
    body.querySelector('[data-csv]').onclick = () => {
      const cell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const rows = [['Spieler', 'Discord', 'Abgegeben', ...qs.map(q => q.label)].map(cell).join(';'),
        ...list.map(a => [who(a)?.name || '', a.name, fmtAt(a.at), ...qs.map(q => answerText(q, a.answers?.[q.id]))].map(cell).join(';'))];
      const blob = new Blob(['﻿' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const link = document.createElement('a'); link.href = URL.createObjectURL(blob);
      link.download = `umfrage-${poll.title.toLowerCase().replace(/[^a-z0-9äöüß]+/g, '-')}.csv`; link.click();
    };
  }

  const unsubs = isDraftId(pollId) ? (officer ? [store.watchDoc('comps', pollId, p => { poll = p ? { ...p, draft: true, open: false } : null; draw(); })] : (poll = null, draw(), [])) : [
    store.watchDoc('polls', pollId, p => { poll = p; draw(); }),
    watchMyAnswer(pollId, a => { my = a; if (!editing) draft = structuredClone(a?.answers || {}); draw(); }),
    ...(officer ? [
      store.watchCol('pollAnswers', as => { answers = as; draw(); }),
      store.watchCol('players', ps => { players = ps; draw(); }),
      store.watchCol('guideReads', rs => { reads = rs; draw(); }, () => {}),
    ] : []),
  ];
  return () => unsubs.forEach(u => u());
}

// ── Eingabefelder ────────────────────────────────────────────
function inputHtml(q, v) {
  const n = `q_${q.id}`;
  // Antworten als Kacheln mit eigenem Kreis (Einfachauswahl) bzw. Haken (Mehrfachauswahl)
  if (q.type === 'single') return `<div class="pq-opts">${q.options.map(o => `<label class="pq-opt"><input type="radio" name="${n}" value="${esc(o)}" ${v === o ? 'checked' : ''}><i class="pq-mark round"></i><span>${esc(o)}</span></label>`).join('')}</div>`;
  if (q.type === 'multi') return `<div class="pq-opts">${q.options.map(o => `<label class="pq-opt"><input type="checkbox" name="${n}" value="${esc(o)}" ${Array.isArray(v) && v.includes(o) ? 'checked' : ''}><i class="pq-mark"></i><span>${esc(o)}</span></label>`).join('')}</div><p class="hint" style="margin-top:6px">Mehrere Antworten möglich.</p>`;
  if (q.type === 'reroll') {   // Klassen mit Icon zum Anklicken (q.one = nur eine)
    const sel = [].concat(v || []), need = q.need || [];
    // gesuchte Klassen zuerst, mit Abzeichen
    const order = Object.keys(CLASSES).sort((a, b) => need.includes(b) - need.includes(a));
    return `${q.needNote || need.length ? `<div class="pq-need">🔎 ${need.length ? `<b>Gesucht:</b> ${need.map(k => `<span style="color:${CLASSES[k]?.color}">${esc(CLASSES[k]?.name || k)}</span>`).join(', ')}` : ''}${q.needNote ? `${need.length ? ' – ' : ''}${esc(q.needNote)}` : ''}</div>` : ''}
      <div class="pq-classes">${order.map(k => { const c = CLASSES[k]; return `<label class="pq-cls ${need.includes(k) ? 'need' : ''}" style="--cls:${c.color}"><input type="${q.one ? 'radio' : 'checkbox'}" name="${n}" value="${k}" ${sel.includes(k) ? 'checked' : ''}><img src="${classIconUrl(k)}" alt=""><span>${esc(c.name)}</span>${need.includes(k) ? '<em>Gesucht</em>' : ''}</label>`; }).join('')}</div>${q.one ? '' : '<p class="hint" style="margin-top:6px">Mehrere Klassen möglich.</p>'}`;
  }
  if (q.type === 'longtext') return `<textarea class="textarea" name="${n}" rows="4" maxlength="2000">${esc(v || '')}</textarea>`;
  if (q.type === 'scale') {
    const max = q.max || 5;
    // große Zahlenknöpfe, darunter die Beschriftung der Enden
    return `<div class="pq-scale" style="--n:${max}">${Array.from({ length: max }, (_, i) => i + 1).map(s => `<label class="pq-step"><input type="radio" name="${n}" value="${s}" ${Number(v) === s ? 'checked' : ''}><span>${s}</span></label>`).join('')}</div>
      ${q.low || q.high ? `<div class="pq-scale-ends"><span>${esc(q.low || '')}</span><span>${esc(q.high || '')}</span></div>` : ''}`;
  }
  return `<input class="input" name="${n}" maxlength="300" value="${esc(v || '')}">`;
}
function readForm(form, qs) {
  const out = {};
  for (const q of qs) {
    const n = `q_${q.id}`;
    if (q.type === 'multi' || q.type === 'reroll') out[q.id] = [...form.querySelectorAll(`[name="${n}"]:checked`)].map(i => i.value);
    else if (q.type === 'single' || q.type === 'scale') { const c = form.querySelector(`[name="${n}"]:checked`); out[q.id] = c ? (q.type === 'scale' ? Number(c.value) : c.value) : null; }
    else out[q.id] = (form.querySelector(`[name="${n}"]`)?.value || '').trim();
    if (isEmpty(out[q.id])) delete out[q.id];
  }
  return out;
}

// ── Editor (Offis) ───────────────────────────────────────────
export function editPoll(poll, answerCount = 0) {
  const p = poll ? structuredClone(poll) : { title: '', desc: '', open: true, questions: [{ id: newId(), type: 'single', label: '', options: ['Ja', 'Nein'], required: true }] };
  const body = h(`<div class="poll-edit">
    <div class="field"><label>Titel</label><input class="input" data-title value="${esc(p.title)}" placeholder="z. B. Raidtage Season 3"></div>
    <div class="field" style="margin-top:10px"><label>Beschreibung (optional)</label><textarea class="textarea pe-desc" rows="2" data-desc>${esc(p.desc || '')}</textarea></div>
    <div class="field pe-ends" style="margin-top:10px"><label>Endet am <span class="muted">(optional – danach schließt sie sich automatisch, Khadgar erinnert am letzten Tag)</span></label>
      <div class="pe-ends-row"><input class="input" type="date" data-ends min="${todayIso()}" value="${esc(p.ends || '')}"><button type="button" class="btn btn-ghost btn-sm" data-ends-clear>Kein Enddatum</button></div></div>
    ${answerCount ? `<p class="hint" style="margin-top:10px;color:var(--gold)">Es gibt schon ${answerCount} Antworten. Fragen umbenennen ist kein Problem – Antwortmöglichkeiten ändern kann alte Antworten unpassend machen.</p>` : ''}
    <div class="pe-list" data-list></div>
    <button class="btn btn-ghost btn-sm" data-addq style="margin-top:10px">+ Frage hinzufügen</button>
  </div>`);
  const list = body.querySelector('[data-list]');

  function sync() {
    p.title = body.querySelector('[data-title]').value;
    p.desc = body.querySelector('[data-desc]').value;
    p.ends = body.querySelector('[data-ends]').value || '';
    list.querySelectorAll('[data-qi]').forEach(card => {
      const q = p.questions[Number(card.dataset.qi)];
      q.label = card.querySelector('[data-label]').value;
      q.type = card.querySelector('[data-type]').value;
      q.required = card.querySelector('[data-req]').checked;
      const opts = card.querySelector('[data-opts]');
      if (opts) q.options = opts.value.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 20);
      const one = card.querySelector('[data-one]');
      if (one) q.one = one.checked; else delete q.one;
      // Reroll: Felder gibt es erst, wenn die Frage schon als Reroll angezeigt wird (beim Umstellen des Typs noch nicht)
      const noteIn = card.querySelector('[data-neednote]');
      if (q.type === 'reroll') { if (noteIn) { q.need = [...card.querySelectorAll('[data-need].on')].map(b => b.dataset.need); q.needNote = noteIn.value.trim(); } }
      else { delete q.need; delete q.needNote; }
      const max = card.querySelector('[data-max]');
      if (max) { q.max = Number(max.value); q.low = card.querySelector('[data-low]').value.trim(); q.high = card.querySelector('[data-high]').value.trim(); }
    });
  }
  function drawQs() {
    list.innerHTML = p.questions.map((q, i) => `<div class="pe-q" data-qi="${i}">
      <div class="pe-row">
        <span class="pe-num">${i + 1}</span>
        <input class="input" data-label value="${esc(q.label)}" placeholder="Frage">
        <select class="select" data-type>${Object.entries(QTYPES).map(([k, t]) => `<option value="${k}" ${q.type === k ? 'selected' : ''}>${t.icon}  ${t.label}</option>`).join('')}</select>
      </div>
      ${QTYPES[q.type]?.options ? `<div class="field" style="margin-top:8px"><label>Antwortmöglichkeiten – eine pro Zeile</label><textarea class="textarea" rows="${Math.max(3, (q.options || []).length + 1)}" data-opts>${esc((q.options || []).join('\n'))}</textarea></div>` : ''}
      ${q.type === 'scale' ? `<div class="pe-scale"><label>Von 1 bis <select class="select" data-max>${[5, 10].map(m => `<option ${Number(q.max || 5) === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
        <input class="input" data-low value="${esc(q.low || '')}" placeholder="Text bei 1 (optional)"><input class="input" data-high value="${esc(q.high || '')}" placeholder="Text beim Maximum (optional)"></div>` : ''}
      ${q.type === 'reroll' ? `<div class="pe-reroll">
        <div class="field"><label>Gesuchte Klassen <span class="muted">(anklicken – werden beim Ausfüllen hervorgehoben)</span></label>
          <div class="pq-classes mini">${Object.entries(CLASSES).map(([k, c]) => `<button type="button" class="pe-need ${(q.need || []).includes(k) ? 'on' : ''}" data-need="${k}" style="--cls:${c.color}" title="${esc(c.name)}"><img src="${classIconUrl(k)}" alt="${esc(c.name)}"></button>`).join('')}</div></div>
        <div class="field"><label>Hinweis <span class="muted">(optional – steht über den Klassen)</span></label><input class="input" data-neednote maxlength="200" value="${esc(q.needNote || '')}" placeholder="z. B. Uns fehlt ein Augmentation-Evoker für Ebon Might"></div>
        <label class="check-row"><input type="checkbox" data-one ${q.one ? 'checked' : ''}> nur eine Klasse wählbar</label></div>` : ''}
      <div class="pe-foot">
        <label class="check-row"><input type="checkbox" data-req ${q.required ? 'checked' : ''}> Pflichtfrage</label>
        <span class="spacer"></span>
        <button class="icon-btn" data-up title="Nach oben" ${i ? '' : 'disabled'}>↑</button>
        <button class="icon-btn" data-down title="Nach unten" ${i < p.questions.length - 1 ? '' : 'disabled'}>↓</button>
        <button class="icon-btn" data-rm title="Frage löschen">✕</button>
      </div>
    </div>`).join('');
    list.querySelectorAll('[data-qi]').forEach(card => {
      const i = Number(card.dataset.qi);
      card.querySelectorAll('[data-need]').forEach(b => b.onclick = () => b.classList.toggle('on'));
      card.querySelector('[data-type]').onchange = e => {
        sync(); const q = p.questions[i];
        if (QTYPES[q.type]?.options && !(q.options || []).length) q.options = ['Option 1', 'Option 2'];
        if (q.type === 'scale' && !q.max) q.max = 5;
        drawQs();
      };
      card.querySelector('[data-up]').onclick = () => { sync(); [p.questions[i - 1], p.questions[i]] = [p.questions[i], p.questions[i - 1]]; drawQs(); };
      card.querySelector('[data-down]').onclick = () => { sync(); [p.questions[i + 1], p.questions[i]] = [p.questions[i], p.questions[i + 1]]; drawQs(); };
      card.querySelector('[data-rm]').onclick = () => { sync(); p.questions.splice(i, 1); drawQs(); };
    });
  }
  body.querySelector('[data-ends-clear]').onclick = () => { body.querySelector('[data-ends]').value = ''; };
  body.querySelector('[data-addq]').onclick = () => { sync(); p.questions.push({ id: newId(), type: 'single', label: '', options: ['Option 1', 'Option 2'], required: false }); drawQs(); };
  drawQs();

  openModal({
    title: poll ? 'Umfrage bearbeiten' : 'Neue Umfrage', body, wide: true,
    actions: [{ label: 'Abbrechen' },
      ...(!poll || poll.draft ? [{ label: poll ? 'Entwurf speichern' : 'Als Entwurf speichern', onClick: () => save(true) }] : []),
      { label: poll && !poll.draft ? 'Speichern' : 'Veröffentlichen', cls: 'btn-primary', onClick: () => save(false) }],
  });
  async function save(asDraft) {
      sync();
      if (!p.title.trim()) { toast('Titel fehlt', 'err'); return true; }
      const qs = p.questions.filter(q => q.label.trim());
      if (!qs.length) { toast('Mindestens eine Frage', 'err'); return true; }
      if (qs.some(q => QTYPES[q.type]?.options && (q.options || []).length < 2)) { toast('Auswahlfragen brauchen mind. 2 Antworten', 'err'); return true; }
      const data = { title: p.title.trim(), desc: p.desc.trim(), questions: qs.map(q => ({ ...q, label: q.label.trim() })), ends: p.ends || '' };
      const publish = !asDraft && (!poll || poll.draft);
      if (asDraft) {
        // Entwurf → Offi-Collection comps
        const id = poll && isDraftId(poll.id) ? poll.id : DRAFT + newId();
        await store.set('comps', id, { ...data, draft: true, open: false, ...(poll ? {} : { created: new Date().toISOString(), by: auth.user?.name || '' }) });
        if (!poll) location.hash = `#/umfragen/${id}`;
      } else if (poll && poll.draft) { await publishPoll({ ...poll, ...data }, false); }
      else if (poll) await store.set('polls', poll.id, data);
      else { const id = await store.add('polls', { ...data, draft: false, open: true, created: new Date().toISOString(), by: auth.user?.name || '' }); location.hash = `#/umfragen/${id}`; }
      toast(asDraft ? 'Entwurf gespeichert – nur Offis sehen ihn' : publish ? 'Umfrage veröffentlicht' : 'Gespeichert');
  }
}

/** Entwurf veröffentlichen: ab jetzt sehen alle Raider die Umfrage (und Khadgar meldet sie) */
async function publishPoll(poll, ask = true) {
  if (ask && !await confirmModal('Umfrage veröffentlichen?', `„${poll.title}“ wird für alle Raider sichtbar und kann ab sofort ausgefüllt werden.`, 'Veröffentlichen', 'btn-primary')) return;
  if (!isDraftId(poll.id)) { await store.set('polls', poll.id, { draft: false, open: true, created: new Date().toISOString() }); if (ask) toast('Umfrage veröffentlicht'); return; }
  // Entwurf aus comps nach polls kopieren, dann den Entwurf löschen
  const id = poll.id.slice(DRAFT.length);
  await store.set('polls', id, { ...pollFields(poll), draft: false, open: true, created: new Date().toISOString() });
  await store.remove('comps', poll.id);
  location.hash = `#/umfragen/${id}`;
  if (ask) toast('Umfrage veröffentlicht');
}
