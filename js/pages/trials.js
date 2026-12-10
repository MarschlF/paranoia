// ─────────────────────────────────────────────────────────────
//  Trials (Offi): Trial-Spieler über mehrere Raidabende bewerten und entscheiden
//  Gespeichert in der Offi-Collection comps (keine neue Firestore-Regel nötig):
//  comps/trial__<id> { kind:'trial', char, realm, klasse, spec, appId, start, raids, mentor,
//                      status: 'laeuft' | 'uebernommen' | 'abgelehnt',
//                      ratings:{ '<datum>__<uid>': { date, uid, by, m, l, v, a, note, log, absent, at } },
//                      decision:{ result, text, by, at }, extended, by, created }
//  Jede Bewertung ist ein eigener Map-Eintrag → mehrere Offis gleichzeitig kein Problem.
//  #/trials · #/trials/neu · #/trials/neu/<bewerbungs-id> · #/trials/<id>
// ─────────────────────────────────────────────────────────────
import { store, auth } from '../store.js';
import { CLASSES, clsColor, clsName, esc, h, toast, openModal, confirmModal, specIcon, fmtDate, todayIso, parseIso, WD } from '../ui.js';
import { openPlayerForm, guessRole } from '../players.js';

const PREFIX = 'trial__';
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const nowIso = () => new Date().toISOString();
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const CATS = [
  { k: 'm', label: 'Mechaniken',   hint: 'Vermeidbarer Schaden, Aufgaben erfüllt, Positionierung' },
  { k: 'l', label: 'Leistung',     hint: 'DPS/HPS, Logs im Vergleich zum Spec, Uptime' },
  { k: 'v', label: 'Vorbereitung', hint: 'Gear, Verzauberungen, Consumables, Taktik gelesen' },
  { k: 'a', label: 'Auftreten',    hint: 'Kommunikation, Pünktlichkeit, passt ins Team' },
];
const RESULT = {
  laeuft:      { label: 'Läuft',       cls: 'run' },
  uebernommen: { label: 'Übernommen',  cls: 'ok' },
  abgelehnt:   { label: 'Abgelehnt',   cls: 'no' },
};

/** Raidabende des Trials: ab Start an den Raidtagen der Gilde (ohne Ausfalltage) */
export function trialDates(t, st = {}) {
  const wd = new Set(st.raidWeekdays?.length ? st.raidWeekdays : [3, 4]);
  const skip = new Set(st.skipDays || []);
  const out = [], d = parseIso(t.start || todayIso());
  for (let i = 0; out.length < (t.raids || 6) && i < 400; i++, d.setDate(d.getDate() + 1)) {
    const s = iso(d);
    if (wd.has(d.getDay()) && !skip.has(s)) out.push(s);
  }
  return out;
}
const ratingsOf = t => Object.values(t.ratings || {});
const avg = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
const ratingAvg = r => r.absent ? null : avg(CATS.map(c => r[c.k]).filter(Boolean));
const catAvg = (t, k, date) => avg(ratingsOf(t).filter(r => !r.absent && r[k] && (!date || r.date === date)).map(r => r[k]));
const totalAvg = (t, date) => avg(ratingsOf(t).filter(r => !date || r.date === date).map(ratingAvg).filter(x => x != null));
const fmtAvg = x => x == null ? '–' : x.toFixed(1).replace('.', ',');
const light = x => x == null ? 'none' : x >= 3.5 ? 'green' : x >= 2.5 ? 'yellow' : 'red';
const dayShort = s => `${WD[parseIso(s).getDay()]} ${fmtDate(s).slice(0, 5)}`;
const icon = t => specIcon(t.klasse, t.spec) ? `<img class="tr-ico" src="${specIcon(t.klasse, t.spec)}" alt="">` : `<span class="tr-ico">${esc(CLASSES[t.klasse]?.abbr || '?')}</span>`;

export function render(root, { params = [] } = {}) {
  const el = h(`
    <div class="container page">
      <div class="page-head">
        <div>
          <div class="eyebrow">Offi</div>
          <h2 class="page-title">Trials</h2>
          <p class="page-sub">Trial-Spieler nach jedem Raidabend kurz bewerten – am Ende steht die Entscheidung auf einem Blick da.</p>
        </div>
        <div class="page-actions" data-actions></div>
      </div>
      <div data-body><div class="loading"></div></div>
    </div>`);
  root.appendChild(el);
  const body = el.querySelector('[data-body]'), actions = el.querySelector('[data-actions]');
  let list = null, apps = [], settings = {};
  const [id, sub] = params;
  const me = () => auth.user?.uid || 'demo';
  const today = todayIso();

  const draw = () => {
    if (!list) return;
    if (id === 'neu') return drawNew(sub);
    if (id) {
      const t = list.find(x => x.id === PREFIX + id);
      if (!t) { actions.innerHTML = ''; body.innerHTML = '<div class="empty">Trial nicht gefunden. <a href="#/trials">Zur Übersicht</a></div>'; return; }
      return drawDetail(t);
    }
    drawList();
  };

  // ── Übersicht ─────────────────────────────────────────────
  function drawList() {
    actions.innerHTML = '<a class="btn btn-primary" href="#/trials/neu">+ Trial starten</a>';
    const running = list.filter(t => t.status === 'laeuft').sort((a, b) => String(a.start).localeCompare(String(b.start)));
    const done = list.filter(t => t.status !== 'laeuft').sort((a, b) => String(b.decision?.at || '').localeCompare(String(a.decision?.at || '')));
    // Meine offenen Bewertungen (vergangene Raidabende ohne Eintrag von mir)
    const missing = running.flatMap(t => trialDates(t, settings).filter(d => d < today && !t.ratings?.[`${d}__${me()}`]).map(d => ({ t, d })));
    if (!running.length && !done.length) {
      body.innerHTML = `<div class="empty"><div class="big">🧪</div>Noch kein Trial.<br><span class="muted">Oben rechts „+ Trial starten“ – oder direkt in einer Bewerbung.</span></div>`;
      return;
    }
    body.innerHTML = `
      ${missing.length ? `<div class="tr-missing card card-pad"><b>Deine Bewertung fehlt noch:</b> ${missing.slice(0, 6).map(({ t, d }) =>
        `<button class="tr-miss" data-rate="${esc(t.id)}|${esc(d)}">${esc(t.char)} · ${esc(dayShort(d))}</button>`).join('')}${missing.length > 6 ? ` <span class="muted">+${missing.length - 6}</span>` : ''}</div>` : ''}
      <div class="mt-arch-head"><h3>Laufend <span class="muted">${running.length}</span></h3></div>
      <section class="tr-grid">${running.map(cardHtml).join('') || '<div class="empty">Gerade kein Trial am Laufen.</div>'}</section>
      ${done.length ? `<div class="mt-arch-head"><h3>Archiv <span class="muted">${done.length}</span></h3></div>
      <section class="mt-list">${done.map(archHtml).join('')}</section>` : ''}`;
    bindRate();
  }

  function cardHtml(t) {
    const dates = trialDates(t, settings), past = dates.filter(d => d <= today).length, a = totalAvg(t);
    const raters = new Set(ratingsOf(t).map(r => r.by)).size;
    return `<a class="card tr-card" href="#/trials/${esc(t.id.slice(PREFIX.length))}" style="--cls:${clsColor(t.klasse)}">
      <div class="tr-card-top">
        ${icon(t)}
        <div class="tr-who"><div class="tr-name">${esc(t.char)}</div><div class="muted">${esc(t.spec)} ${esc(clsName(t.klasse))}</div></div>
        <div class="tr-score ${light(a)}"><b>${fmtAvg(a)}</b><small>Ø / 5</small></div>
      </div>
      <div class="tr-prog"><span style="width:${Math.round(past / dates.length * 100)}%"></span></div>
      <div class="tr-card-foot">
        <span>Raid <b>${Math.min(past, dates.length)}</b> von ${dates.length}</span>
        <span class="muted">${t.mentor ? `Mentor: ${esc(t.mentor)}` : ''}${raters ? ` · ${raters} Offi${raters === 1 ? '' : 's'} bewertet` : ''}</span>
      </div>
      <div class="tr-mini">${CATS.map(c => { const x = catAvg(t, c.k); return `<span><i class="${light(x)}" style="width:${x ? x / 5 * 100 : 0}%"></i><em>${esc(c.label)}</em><b>${fmtAvg(x)}</b></span>`; }).join('')}</div>
    </a>`;
  }
  function archHtml(t) {
    const r = RESULT[t.status] || RESULT.laeuft, a = totalAvg(t);
    return `<a class="card mt-card tr-arch" href="#/trials/${esc(t.id.slice(PREFIX.length))}" style="--cls:${clsColor(t.klasse)}">
      ${icon(t)}
      <div class="mt-main"><div class="mt-title">${esc(t.char)} <span class="muted">· ${esc(t.spec)} ${esc(clsName(t.klasse))}</span></div>
        <div class="mt-meta">${t.decision?.text ? esc(t.decision.text) : '<span class="muted">ohne Begründung</span>'}</div></div>
      <div class="mt-pills"><span class="tr-res ${r.cls}">${r.label}</span><span class="mt-pill">Ø ${fmtAvg(a)}${t.decision?.at ? ` · ${esc(fmtDate(t.decision.at.slice(0, 10)))}` : ''}</span></div>
    </a>`;
  }

  // ── Detail ────────────────────────────────────────────────
  function drawDetail(t) {
    const short = t.id.slice(PREFIX.length), run = t.status === 'laeuft', r = RESULT[t.status] || RESULT.laeuft;
    actions.innerHTML = `<a class="btn btn-ghost" href="#/trials">← Übersicht</a>${t.appId ? `<a class="btn btn-ghost" href="#/bewerbungen">Bewerbung</a>` : ''}`;
    const dates = trialDates(t, settings), a = totalAvg(t);
    const evAvg = dates.map(d => totalAvg(t, d));
    const offis = [...new Map(ratingsOf(t).map(x => [x.uid, x.by])).entries()];
    body.innerHTML = `
      <article class="tr-detail" style="--cls:${clsColor(t.klasse)}">
        <header class="card card-pad tr-head">
          ${icon(t)}
          <div class="tr-head-main">
            <h3 class="mt-h">${esc(t.char)} <span class="tr-res ${r.cls}">${r.label}</span></h3>
            <div class="muted">${esc(t.spec)} ${esc(clsName(t.klasse))}${t.realm ? ` · ${esc(t.realm)}` : ''} · ab ${esc(fmtDate(t.start))} · ${dates.length} Raidabende${t.extended ? ` (verlängert um ${t.extended})` : ''}${t.mentor ? ` · Mentor: <b>${esc(t.mentor)}</b>` : ''}</div>
          </div>
          <div class="tr-score big ${light(a)}"><b>${fmtAvg(a)}</b><small>Ø / 5</small></div>
        </header>

        <div class="tr-cols">
          <section class="card card-pad">
            <div class="mt-sec-head"><h3>Kategorien</h3><span class="muted">Durchschnitt aller Offis</span></div>
            <div class="tr-cats">${CATS.map(c => { const x = catAvg(t, c.k); return `
              <div class="tr-cat"><div class="tr-cat-l"><b>${esc(c.label)}</b><small class="muted">${esc(c.hint)}</small></div>
                <div class="tr-bar"><i class="${light(x)}" style="width:${x ? x / 5 * 100 : 0}%"></i></div><span class="tr-cat-v">${fmtAvg(x)}</span></div>`; }).join('')}</div>
          </section>
          <section class="card card-pad">
            <div class="mt-sec-head"><h3>Verlauf</h3><span class="muted">Ø pro Raidabend</span></div>
            ${trend(dates, evAvg)}
          </section>
        </div>

        <section class="card card-pad">
          <div class="mt-sec-head"><h3>Raidabende</h3><span class="muted">${offis.length ? `bewertet von ${esc(offis.map(o => o[1]).join(', '))}` : ''}</span></div>
          <div class="tr-legend">${CATS.map(c => `<span><b>${c.label[0]}</b> ${esc(c.label)}</span>`).join('')}</div>
          <div class="tr-evs">${dates.map((d, i) => evening(t, d, i, run)).join('')}</div>
        </section>

        ${run ? `<section class="card card-pad tr-decide">
          <div class="mt-sec-head"><h3>Entscheidung</h3><span class="muted">${dates.filter(d => d <= today).length >= dates.length ? 'Trial ist durch – jetzt entscheiden' : `noch ${dates.filter(d => d > today).length} Raidabend${dates.filter(d => d > today).length === 1 ? '' : 'e'}`}</span></div>
          <div class="tr-dec-btns">
            <button class="btn tr-dec ok" data-dec="uebernommen">✓ Übernehmen</button>
            <button class="btn tr-dec ext" data-dec="verlaengern">↻ Verlängern</button>
            <button class="btn tr-dec no" data-dec="abgelehnt">✕ Ablehnen</button>
          </div>
        </section>` : `<section class="card card-pad tr-decided ${r.cls}">
          <div class="mt-sec-head"><h3>Entscheidung: ${r.label}</h3><span class="muted">${t.decision?.by ? `${esc(t.decision.by)} · ` : ''}${t.decision?.at ? esc(fmtDate(t.decision.at.slice(0, 10))) : ''}</span></div>
          <p style="margin:0">${t.decision?.text ? esc(t.decision.text) : '<span class="muted">Keine Begründung.</span>'}</p>
          <div style="margin-top:12px"><button class="btn btn-ghost btn-sm" data-reopen>Wieder öffnen</button></div>
        </section>`}
        <div class="tr-foot"><button class="btn btn-danger btn-sm" data-del>Trial löschen</button></div>
      </article>`;
    bindRate();
    body.querySelectorAll('[data-dec]').forEach(b => b.onclick = () => decide(t, b.dataset.dec));
    body.querySelector('[data-reopen]')?.addEventListener('click', () => store.set('comps', t.id, { status: 'laeuft', decision: null }));
    body.querySelector('[data-del]').onclick = async () => {
      if (!(await confirmModal('Trial löschen?', `${t.char} wird mit allen Bewertungen entfernt.`))) return;
      await store.remove('comps', t.id); toast('Gelöscht'); location.hash = '#/trials';
    };
  }

  function evening(t, d, i, run) {
    const rs = ratingsOf(t).filter(r => r.date === d).sort((a, b) => String(a.by).localeCompare(String(b.by)));
    const future = d > today, mine = t.ratings?.[`${d}__${me()}`], x = totalAvg(t, d);
    return `<div class="tr-ev ${future ? 'future' : ''}">
      <div class="tr-ev-head">
        <span class="tr-ev-n">${i + 1}</span>
        <b>${esc(dayShort(d))}</b>
        ${future ? '<span class="muted">kommt noch</span>' : rs.length ? `<span class="tr-pill ${light(x)}">Ø ${fmtAvg(x)}</span>` : '<span class="muted">noch keine Bewertung</span>'}
        ${!future && run ? `<button class="btn btn-sm ${mine ? 'btn-ghost' : 'btn-primary'}" data-rate="${esc(t.id)}|${esc(d)}">${mine ? 'Meine ändern' : 'Bewerten'}</button>` : ''}
      </div>
      ${rs.length ? `<div class="tr-rs">${rs.map(r => `
        <div class="tr-r">
          <span class="tr-r-by">${esc(r.by)}</span>
          ${r.absent ? '<span class="muted">nicht dabei</span>' : `<span class="tr-r-sc">${CATS.map(c => `<span class="tr-dot s${r[c.k] || 0}" title="${esc(c.label)}: ${r[c.k] || '–'}"><small>${c.label[0]}</small>${r[c.k] || '–'}</span>`).join('')}</span>`}
          <span class="tr-r-note">${r.note ? esc(r.note) : ''}${r.log ? ` <a href="${esc(r.log)}" target="_blank" rel="noopener">Log ↗</a>` : ''}</span>
        </div>`).join('')}</div>` : ''}
    </div>`;
  }

  /** Kleiner Verlauf: Ø pro Raidabend als Linie */
  function trend(dates, vals) {
    const pts = vals.map((v, i) => v == null ? null : [i, v]).filter(Boolean);
    if (pts.length < 2) return '<p class="muted" style="margin:0">Ab zwei bewerteten Raidabenden siehst du hier, ob er besser wird.</p>';
    const W = 320, H = 120, px = i => 16 + i * ((W - 32) / Math.max(1, dates.length - 1)), py = v => H - 18 - (v - 1) / 4 * (H - 36);
    const path = pts.map(([i, v], k) => `${k ? 'L' : 'M'}${px(i).toFixed(1)},${py(v).toFixed(1)}`).join(' ');
    const diff = pts[pts.length - 1][1] - pts[0][1];
    return `<svg class="tr-trend" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        ${[1, 3, 5].map(v => `<line x1="0" x2="${W}" y1="${py(v)}" y2="${py(v)}" class="g"/><text x="2" y="${py(v) - 3}">${v}</text>`).join('')}
        <path d="${path}" class="l"/>
        ${pts.map(([i, v]) => `<circle cx="${px(i)}" cy="${py(v)}" r="4" class="${light(v)}"><title>${dayShort(dates[i])}: Ø ${fmtAvg(v)}</title></circle>`).join('')}
      </svg>
      <p class="tr-trend-t ${diff > 0.2 ? 'up' : diff < -0.2 ? 'down' : ''}">${diff > 0.2 ? `↗ wird besser (+${fmtAvg(diff)})` : diff < -0.2 ? `↘ wird schlechter (${fmtAvg(diff)})` : '→ bleibt konstant'}</p>`;
  }

  // ── Bewerten ──────────────────────────────────────────────
  function bindRate() {
    body.querySelectorAll('[data-rate]').forEach(b => b.onclick = e => {
      e.preventDefault();
      const [tid, d] = b.dataset.rate.split('|');
      const t = list.find(x => x.id === tid); if (t) rate(t, d);
    });
  }
  function rate(t, d) {
    const key = `${d}__${me()}`, prev = t.ratings?.[key] || {};
    const val = Object.fromEntries(CATS.map(c => [c.k, prev[c.k] || 0]));
    const form = h(`<div class="tr-rate">
      <p class="muted" style="margin:0 0 14px">${esc(t.char)} · ${esc(dayShort(d))} – 1 = schwach, 3 = passt, 5 = top</p>
      <label class="check-row"><input type="checkbox" data-absent ${prev.absent ? 'checked' : ''}> War an dem Abend nicht dabei</label>
      <div data-scales>${CATS.map(c => `
        <div class="tr-scale"><div><b>${esc(c.label)}</b><small class="muted">${esc(c.hint)}</small></div>
          <div class="tr-scale-btns">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="s${n}" data-k="${c.k}" data-n="${n}">${n}</button>`).join('')}</div></div>`).join('')}</div>
      <div class="field" style="margin-top:12px"><label>Kommentar <span class="muted">(optional)</span></label>
        <textarea class="textarea" data-note rows="2" maxlength="400" placeholder="z. B. P2 zweimal im Soak gestorben, sonst sauber">${esc(prev.note || '')}</textarea></div>
      <div class="field"><label>Log-Link <span class="muted">(optional)</span></label>
        <input class="input" data-log maxlength="300" placeholder="https://www.warcraftlogs.com/reports/…" value="${esc(prev.log || '')}"></div>
    </div>`);
    const paint = () => {
      const abs = form.querySelector('[data-absent]').checked;
      form.querySelector('[data-scales]').classList.toggle('off', abs);
      form.querySelectorAll('[data-k]').forEach(b => b.classList.toggle('on', val[b.dataset.k] === Number(b.dataset.n)));
    };
    form.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { val[b.dataset.k] = Number(b.dataset.n); paint(); });
    form.querySelector('[data-absent]').onchange = paint;
    paint();
    const acts = [{ label: 'Abbrechen' }];
    if (t.ratings?.[key]) acts.unshift({ label: 'Löschen', cls: 'btn-danger', onClick: async () => { await store.setMapField('comps', t.id, 'ratings', key, null); toast('Bewertung entfernt'); } });
    acts.push({ label: 'Speichern', cls: 'btn-primary', onClick: async () => {
      const absent = form.querySelector('[data-absent]').checked;
      if (!absent && CATS.some(c => !val[c.k])) { toast('Bitte alle vier Kategorien bewerten', 'err'); return true; }
      const log = form.querySelector('[data-log]').value.trim();
      if (log && !/^https?:\/\//i.test(log)) { toast('Log-Link muss mit https:// beginnen', 'err'); return true; }
      await store.setMapField('comps', t.id, 'ratings', key, { date: d, uid: me(), by: auth.user?.name || 'Offi', ...(absent ? { m: 0, l: 0, v: 0, a: 0 } : val), absent, note: form.querySelector('[data-note]').value.trim(), log, at: nowIso() });
      toast('Bewertung gespeichert');
    } });
    openModal({ title: 'Raidabend bewerten', body: form, actions: acts });
  }

  // ── Entscheidung ──────────────────────────────────────────
  function decide(t, kind) {
    if (kind === 'verlaengern') {
      const form = h(`<div><div class="field"><label>Um wie viele Raidabende verlängern?</label>
        <div class="tr-ext">${[1, 2, 3, 4].map(n => `<button type="button" class="chip ${n === 2 ? 'active' : ''}" data-n="${n}">+${n}</button>`).join('')}</div></div></div>`);
      let n = 2;
      form.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { n = Number(b.dataset.n); form.querySelectorAll('[data-n]').forEach(x => x.classList.toggle('active', x === b)); });
      return openModal({ title: `Trial von ${t.char} verlängern`, body: form, actions: [{ label: 'Abbrechen' }, { label: 'Verlängern', cls: 'btn-primary', onClick: async () => {
        await store.set('comps', t.id, { raids: (t.raids || 6) + n, extended: (t.extended || 0) + n }); toast(`Um ${n} Raidabend${n === 1 ? '' : 'e'} verlängert`);
      } }] });
    }
    const ok = kind === 'uebernommen';
    const form = h(`<div>
      <p class="muted" style="margin-top:0">Ø ${fmtAvg(totalAvg(t))} aus ${ratingsOf(t).filter(r => !r.absent).length} Bewertungen. Die Begründung bleibt im Archiv nachlesbar.</p>
      <div class="field"><label>Begründung</label><textarea class="textarea" data-text rows="3" maxlength="500" placeholder="${ok ? 'z. B. Mechanisch stark, passt gut rein. Logs konstant über Schnitt.' : 'z. B. Zu viele vermeidbare Tode, keine Verbesserung über drei Wochen.'}"></textarea></div>
      ${ok ? '<label class="check-row"><input type="checkbox" data-roster checked> Gleich ins Roster übernehmen</label>' : ''}
    </div>`);
    openModal({ title: ok ? `${t.char} übernehmen` : `Trial von ${t.char} beenden`, body: form, actions: [{ label: 'Abbrechen' }, { label: ok ? 'Übernehmen' : 'Ablehnen', cls: ok ? 'btn-primary' : 'btn-danger', onClick: async () => {
      const text = form.querySelector('[data-text]').value.trim();
      await store.set('comps', t.id, { status: kind, decision: { result: kind, text, by: auth.user?.name || 'Offi', at: nowIso() } });
      if (t.appId) store.set('applications', t.appId, { status: ok ? 'angenommen' : 'abgelehnt', closedAt: nowIso() }).catch(() => {});
      toast(ok ? `${t.char} übernommen` : 'Trial beendet');
      if (ok && form.querySelector('[data-roster]')?.checked) setTimeout(() => openPlayerForm(null, { name: t.char, charName: '', realm: t.realm || '', klasse: t.klasse, spec: t.spec, rolle: guessRole(t.klasse, t.spec), status: 'Rotation' }), 50);
    } }] });
  }

  // ── Neuer Trial ───────────────────────────────────────────
  function drawNew(appId) {
    actions.innerHTML = '<a class="btn btn-ghost" href="#/trials">Abbrechen</a>';
    const taken = new Set(list.map(t => t.appId).filter(Boolean));
    const cand = apps.filter(a => ['neu', 'pruefung', 'trial'].includes(a.status) && !taken.has(a.id));
    const pre = apps.find(a => a.id === appId) || null;
    if (appId && taken.has(appId)) { const ex = list.find(t => t.appId === appId); location.replace('#/trials/' + ex.id.slice(PREFIX.length)); return; }
    let klasse = pre?.klasse || 'Warrior';
    body.innerHTML = `
      <form class="card card-pad mt-form tr-new" autocomplete="off">
        ${cand.length ? `<div class="field" style="margin-bottom:14px"><label>Aus Bewerbung <span class="muted">(füllt Name, Klasse und Spec aus)</span></label>
          <select class="input" name="app"><option value="">– manuell eintragen –</option>${cand.map(a => `<option value="${esc(a.id)}" ${pre?.id === a.id ? 'selected' : ''}>${esc(a.char)} · ${esc(a.spec)} ${esc(clsName(a.klasse))}</option>`).join('')}</select></div>` : ''}
        <div class="form-grid">
          <div class="field"><label>Charakter</label><input class="input" name="char" maxlength="30" required value="${esc(pre?.char || '')}"></div>
          <div class="field"><label>Realm</label><input class="input" name="realm" maxlength="40" value="${esc(pre?.realm || 'Todeswache')}"></div>
          <div class="field"><label>Klasse</label><select class="input" name="klasse">${Object.entries(CLASSES).map(([k, c]) => `<option value="${k}" ${k === klasse ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
          <div class="field"><label>Spec</label><select class="input" name="spec"></select></div>
          <div class="field"><label>Erster Raidabend</label><input class="input" type="date" name="start" value="${esc(today)}" required></div>
          <div class="field"><label>Dauer</label><select class="input" name="raids">${[4, 6, 8, 10].map(n => `<option value="${n}" ${n === 6 ? 'selected' : ''}>${n} Raidabende${n === 6 ? ' (≈ 3 Wochen)' : ''}</option>`).join('')}</select></div>
          <div class="field full"><label>Mentor <span class="muted">(Offi, der sich um den Trial kümmert und Ansprechpartner ist)</span></label><input class="input" name="mentor" maxlength="30" value="${esc(auth.user?.name || '')}"></div>
        </div>
        <div class="mt-form-foot"><span></span><button class="btn btn-primary">Trial starten</button></div>
      </form>`;
    const form = body.querySelector('form'), f = n => form.querySelector(`[name=${n}]`);
    form.oninput = () => { form.dataset.dirty = '1'; };
    const specs = (sel) => { f('spec').innerHTML = CLASSES[f('klasse').value].specs.map(s => `<option ${s === sel ? 'selected' : ''}>${esc(s)}</option>`).join(''); };
    specs(pre?.spec);
    f('klasse').onchange = () => specs();
    f('app')?.addEventListener('change', () => {
      const a = apps.find(x => x.id === f('app').value); if (!a) return;
      f('char').value = a.char; f('realm').value = a.realm || ''; f('klasse').value = a.klasse; specs(a.spec);
    });
    form.onsubmit = async e => {
      e.preventDefault();
      const app = f('app')?.value || '';
      const data = { kind: 'trial', char: f('char').value.trim(), realm: f('realm').value.trim(), klasse: f('klasse').value, spec: f('spec').value,
        appId: app, start: f('start').value, raids: Number(f('raids').value), mentor: f('mentor').value.trim(), status: 'laeuft', ratings: {}, extended: 0,
        by: auth.user?.name || '', created: nowIso() };
      if (!data.char) return toast('Name fehlt', 'err');
      const docId = PREFIX + newId();
      try {
        await store.set('comps', docId, data);
        if (app) store.set('applications', app, { status: 'trial', closedAt: '' }).catch(() => {});
        toast(`Trial für ${data.char} gestartet`);
        location.hash = '#/trials/' + docId.slice(PREFIX.length);
      } catch (err) { console.error(err); toast('Konnte nicht speichern', 'err'); }
    };
  }

  // während der Eingabe nicht neu zeichnen (sonst gehen Eingaben verloren)
  const redraw = () => { if (body.querySelector('form.tr-new[data-dirty]')) return; draw(); };
  const unsubs = [
    store.watchCol('comps', cs => { list = cs.filter(c => c.id.startsWith(PREFIX)); redraw(); }, () => { body.innerHTML = '<div class="empty">Konnte nicht geladen werden.</div>'; }),
    store.watchCol('applications', as => { apps = as; if (id === 'neu') redraw(); }, () => {}),
    store.watchDoc('settings', 'main', s => { settings = s || {}; redraw(); }),
  ];
  return () => unsubs.forEach(u => u());
}
