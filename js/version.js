// ─────────────────────────────────────────────────────────────
//  Neue Version erkennen + „Was ist neu?“
//  · version.json im Hauptordner: { version, notes: [{ v, date, items: [{ text, offi? }] }] }
//    Bei jedem Release `version` hochzählen und oben in `notes` einen Eintrag ergänzen.
//  · Die Seite fragt alle 5 Minuten (und beim Zurückwechseln in den Tab) nach der Version.
//    Ist sie neuer als die geladene → Leiste „Neue Version – neu laden“.
//    Beim Neuladen werden alle Skripte/Styles frisch geholt (sonst hält der Browser bis zu 10 Min. die alten).
//  · Nach einem Update zeigt die Seite einmal „Was ist neu?“ (nur Einträge seit dem letzten Besuch).
// ─────────────────────────────────────────────────────────────
import { esc, h, openModal } from './ui.js';
import { auth } from './store.js';

const SEEN = 'pn-seen-version';
const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
let loaded = null, bar = null;

async function fetchVersion() {
  try { const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' }); return r.ok ? await r.json() : null; } catch { return null; }
}

/** Alle geladenen eigenen Dateien frisch vom Server holen, dann neu laden */
async function hardReload() {
  bar?.querySelector('button')?.setAttribute('disabled', '');
  const own = performance.getEntriesByType('resource').map(e => e.name)
    .filter(u => u.startsWith(location.origin) && /\.(js|css)(\?|$)/.test(u));
  await Promise.all([location.href.split('#')[0], ...own].map(u => fetch(u, { cache: 'reload' }).catch(() => {})));
  location.reload();
}

function showBar() {
  if (bar) return;
  bar = h(`<div class="update-bar" role="status"><span>✨ Es gibt eine neue Version der Seite.</span><button class="btn btn-primary btn-sm">Neu laden</button><button class="icon-btn" title="Später" aria-label="Später">✕</button></div>`);
  bar.querySelector('.btn').onclick = hardReload;
  bar.querySelector('.icon-btn').onclick = () => bar.classList.add('hidden');
  document.body.appendChild(bar);
}

async function check() {
  const v = await fetchVersion();
  if (v?.version && loaded && v.version !== loaded) showBar();
}

/** „Was ist neu?“ – Einträge, die neuer sind als der zuletzt gesehene Stand */
function showNews(info, since) {
  const officer = auth.isOfficer;
  const notes = (info.notes || []).filter(n => !since || n.v > since)
    .map(n => ({ ...n, items: (n.items || []).filter(i => officer || !i.offi) })).filter(n => n.items.length);
  if (!notes.length) return;
  openModal({
    title: 'Was ist neu?',
    body: `<div class="news">${notes.map(n => `<section><div class="news-date">${esc(n.date || n.v)}</div><ul>${n.items.map(i => `<li>${esc(i.text)}${i.offi ? ' <span class="tab-offi">Offi</span>' : ''}</li>`).join('')}</ul></section>`).join('')}</div>`,
    actions: [{ label: 'Alles klar', cls: 'btn-primary' }],
  });
}

/** Einmal beim Start aufrufen (nach dem Login-Status) */
export async function startVersionCheck() {
  const info = await fetchVersion();
  if (!info?.version) return;
  loaded = info.version;
  const seen = ls.get(SEEN);
  ls.set(SEEN, info.version);
  if (seen && seen !== info.version) setTimeout(() => showNews(info, seen), 800);   // erster Besuch: nichts zeigen
  setInterval(check, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
}

/** Für den Link im Footer: alle Neuigkeiten anzeigen */
export async function openNews() {
  const info = await fetchVersion();
  if (info) showNews(info, '');
}
