// ─────────────────────────────────────────────────────────────
//  Umfragen – Datenmodell & Helfer
//  polls/<id>        { title, desc, questions:[{ id, type, label, options[], required, max }], open, ends ('YYYY-MM-DD', optional), created, by }
//  pollAnswers/<pollId>__<uid> { pollId, uid, name, answers:{ qid: value }, at }
//  · Umfrage lesen: alle Raider · anlegen/ändern: Offis
//  · Antworten: jeder nur seine eigene · Offis alle
// ─────────────────────────────────────────────────────────────
import { store, auth } from './store.js';
import { CLASSES, todayIso, parseIso, fmtShort, WD } from './ui.js';

export const QTYPES = {
  single:   { label: 'Einfachauswahl',   icon: '◉', options: true },
  multi:    { label: 'Mehrfachauswahl',  icon: '☑', options: true },
  text:     { label: 'Kurze Antwort',    icon: '—' },
  longtext: { label: 'Absatz',           icon: '¶' },
  scale:    { label: 'Skala',            icon: '1–5' },
  reroll:   { label: 'Reroll (Klassen)', icon: '⚔' },   // Antwort: Klassen mit Icon; q.one = nur eine Klasse
};

/** Offen = nicht geschlossen und Enddatum (inkl. diesem Tag) noch nicht vorbei */
export const isOpen = p => !!p?.open && !p.draft && !(p.ends && p.ends < todayIso());
export const isExpired = p => !!(p?.ends && p.ends < todayIso());
/** „endet heute“, „noch 3 Tage“, „beendet am 12.12“ – leer ohne Enddatum */
export function endsText(p) {
  if (!p?.ends) return '';
  const t = todayIso();
  if (p.ends < t) return `beendet am ${fmtShort(p.ends)}`;
  const days = Math.round((parseIso(p.ends) - parseIso(t)) / 864e5);
  return days === 0 ? 'endet heute' : days === 1 ? 'endet morgen' : `noch ${days} Tage`;
}
export const endsLong = p => p?.ends ? `${WD[parseIso(p.ends).getDay()]}, ${fmtShort(p.ends)}` : '';

export const answerId = (pollId, uid = auth.user?.uid) => `${pollId}__${uid}`;

/** Eigene Antwort zu einer Umfrage beobachten (Raider dürfen nur die eigene lesen) */
export function watchMyAnswer(pollId, cb) {
  if (!auth.user?.uid) { cb(null); return () => {}; }
  return store.watchDoc('pollAnswers', answerId(pollId), cb, () => cb(null));
}

export async function saveAnswer(poll, answers) {
  const u = auth.user;
  await store.set('pollAnswers', answerId(poll.id, u.uid), { pollId: poll.id, uid: u.uid, name: u.name || 'Discord', answers, at: new Date().toISOString() });
}

/** Ist eine Antwort vollständig? → Liste fehlender Pflichtfragen */
export function missingRequired(poll, answers) {
  return (poll.questions || []).filter(q => q.required && isEmpty(answers?.[q.id]));
}
export const isEmpty = v => v == null || v === '' || (Array.isArray(v) && !v.length);

/** Antwort als lesbarer Text */
export function answerText(q, v) {
  if (isEmpty(v)) return '–';
  if (q.type === 'reroll') return [].concat(v).map(k => CLASSES[k]?.name || k).join(', ');
  if (Array.isArray(v)) return v.join(', ');
  if (q.type === 'scale') return `${v} / ${q.max || 5}`;
  return String(v);
}

export const newId = () => Math.random().toString(36).slice(2, 9);
