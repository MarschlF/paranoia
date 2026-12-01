// ─────────────────────────────────────────────────────────────
//  Besprechungen (Offi): Archiv mit Teilnehmern, Notizen, Beschlüssen und Aufgaben
//  Gespeichert in der Offi-Collection comps (keine neue Firestore-Regel nötig):
//  comps/meeting__<id> { kind:'meeting', date, title, who:[], notes, decisions:[],
//                        todos:{ <tid>: { text, who, due, done, doneBy, doneAt, o } }, by, created, updated, updatedBy }
//  Bleiben dauerhaft gespeichert (Archiv), bis ein Offi sie löscht – keine automatische Löschung.
//  #/besprechungen · #/besprechungen/neu · #/besprechungen/<id> · #/besprechungen/<id>/bearbeiten
// ─────────────────────────────────────────────────────────────
import { store, auth } from '../store.js';
import { esc, h, md, toast, confirmModal, fmtDate, todayIso, parseIso, WD, MONTHS, fold } from '../ui.js';

const PREFIX = 'meeting__';
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const todoList = m => Object.entries(m.todos || {}).map(([tid, t]) => ({ tid, ...t })).sort((a, b) => (a.o ?? 0) - (b.o ?? 0));
const nowIso = () => new Date().toISOString();
const fmtDay = iso => { const d = parseIso(iso); return `${WD[d.getDay()]}, ${fmtDate(iso)}`; };
const overdue = t => !t.done && t.due && t.due < todayIso();

export function render(root, { params = [] } = {}) {
  const el = h(`
    <div class="container page">
      <div class="page-head">
        <div>
          <div class="eyebrow">Offi</div>
          <h2 class="page-title">Besprechungen</h2>
          <p class="page-sub">Unsere Offi-Runden zum Nachlesen: wer dabei war, was besprochen und beschlossen wurde, wer was erledigt.</p>
        </div>
        <div class="page-actions" data-actions></div>
      </div>
      <div data-body><div class="loading"></div></div>
    </div>`);
  root.appendChild(el);
  const body = el.querySelector('[data-body]'), actions = el.querySelector('[data-actions]');

  let list = null, query = '';
  const [id, mode] = params;
  const draw = () => {
    if (!list) return;
    if (id === 'neu') return drawEdit(null);
    if (id) {
      const m = list.find(x => x.id === PREFIX + id);
      if (!m) { actions.innerHTML = ''; body.innerHTML = '<div class="empty">Besprechung nicht gefunden. <a href="#/besprechungen">Zur Übersicht</a></div>'; return; }
      return mode === 'bearbeiten' ? drawEdit(m) : drawDetail(m);
    }
    drawList();
  };

  // ── Übersicht: offene Aufgaben + alle Besprechungen ─────────
  function drawList() {
    actions.innerHTML = '<a class="btn btn-primary" href="#/besprechungen/neu">+ Neue Besprechung</a>';
    const meetings = [...list].sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const open = meetings.flatMap(m => todoList(m).filter(t => !t.done).map(t => ({ ...t, m })))
      .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
    if (!meetings.length) {
      body.innerHTML = `<div class="empty"><div class="big">📝</div>Noch keine Besprechung eingetragen.<br><span class="muted">Oben rechts „+ Neue Besprechung“.</span></div>`;
      return;
    }
    body.innerHTML = `
      <section class="card card-pad mt-open">
        <div class="mt-sec-head"><h3>Offene Aufgaben</h3><span class="muted">${open.length ? `${open.length} offen` : 'alles erledigt'}</span></div>
        ${open.length ? `<div class="mt-todos">${open.map(t => todoRow(t, t.m)).join('')}</div>` : '<p class="muted" style="margin:0">Keine offenen Aufgaben – stark.</p>'}
      </section>
      <div class="mt-arch-head"><h3>Archiv <span class="muted">${meetings.length}</span></h3><input class="input" data-q placeholder="Suchen: Thema, Beschluss, Name …" value="${esc(query)}"></div>
      <section class="mt-list" data-arch></section>`;
    const drawArch = () => {
      const q = fold(query);
      const hit = m => !q || fold([m.title, m.notes, ...(m.who || []), ...(m.decisions || []), ...todoList(m).map(t => `${t.text} ${t.who}`)].join(' ')).includes(q);
      const shown = meetings.filter(hit);
      let month = '';
      body.querySelector('[data-arch]').innerHTML = shown.map(m => {
        const d = parseIso(m.date), mk = `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
        const head = mk !== month ? `<div class="mt-month">${esc(mk)}</div>` : '';
        month = mk;
        return head + cardHtml(m);
      }).join('') || '<div class="empty">Nichts gefunden.</div>';
    };
    const qi = body.querySelector('[data-q]');
    qi.oninput = () => { query = qi.value; drawArch(); };
    drawArch();
    bindTodos();
  }

  function cardHtml(m) {
    const td = todoList(m), done = td.filter(t => t.done).length;
    return `<a class="card mt-card" href="#/besprechungen/${esc(m.id.slice(PREFIX.length))}">
      <div class="mt-date"><b>${esc(fmtDate(m.date).slice(0, 5))}</b><span>${esc(WD[parseIso(m.date).getDay()])}</span></div>
      <div class="mt-main">
        <div class="mt-title">${esc(m.title || 'Besprechung')}</div>
        <div class="mt-meta">${(m.who || []).length ? esc(m.who.join(', ')) : '<span class="muted">Teilnehmer nicht eingetragen</span>'}</div>
        ${(m.decisions || []).length ? `<div class="mt-dec">✓ ${esc(m.decisions[0])}${m.decisions.length > 1 ? ` <span class="muted">+${m.decisions.length - 1} weitere</span>` : ''}</div>` : ''}
      </div>
      <div class="mt-pills">
        ${(m.decisions || []).length ? `<span class="mt-pill">${m.decisions.length} Beschl${m.decisions.length === 1 ? 'uss' : 'üsse'}</span>` : ''}
        ${td.length ? `<span class="mt-pill ${done === td.length ? 'ok' : ''}">${done}/${td.length} Aufgaben</span>` : ''}
      </div>
    </a>`;
  }

  function todoRow(t, m, showFrom = true) {
    const mid = m.id;
    return `<label class="mt-todo ${t.done ? 'done' : ''} ${overdue(t) ? 'late' : ''}">
      <input type="checkbox" data-todo="${esc(mid)}|${esc(t.tid)}" ${t.done ? 'checked' : ''}>
      <span class="mt-todo-txt"><span class="t">${esc(t.text)}</span>${showFrom ? ` <a class="muted mt-from" href="#/besprechungen/${esc(mid.slice(PREFIX.length))}">· ${esc(m.title || 'Besprechung')} (${esc(fmtDate(m.date).slice(0, 5))})</a>` : ''}${t.done && t.doneBy ? ` <span class="muted">· erledigt von ${esc(t.doneBy)}</span>` : ''}</span>
      ${t.who ? `<span class="mt-who">${esc(t.who)}</span>` : ''}
      ${t.due ? `<span class="mt-due">${overdue(t) ? 'überfällig · ' : 'bis '}${esc(fmtDate(t.due).slice(0, 5))}</span>` : ''}
    </label>`;
  }

  function bindTodos() {
    body.querySelectorAll('[data-todo]').forEach(cb => cb.onchange = async () => {
      const [mid, tid] = cb.dataset.todo.split('|');
      const m = list.find(x => x.id === mid), t = m?.todos?.[tid]; if (!t) return;
      const val = cb.checked ? { ...t, done: true, doneBy: auth.user?.name || '', doneAt: nowIso() } : { ...t, done: false, doneBy: '', doneAt: '' };
      try { await store.setMapField('comps', mid, 'todos', tid, val); if (cb.checked) toast('Erledigt ✓'); }
      catch (e) { console.error(e); toast('Konnte nicht speichern', 'err'); cb.checked = !cb.checked; }
    });
  }

  // ── Detail ────────────────────────────────────────────────
  function drawDetail(m) {
    const short = m.id.slice(PREFIX.length);
    actions.innerHTML = `<a class="btn btn-ghost" href="#/besprechungen">← Übersicht</a><a class="btn btn-primary" href="#/besprechungen/${esc(short)}/bearbeiten">Bearbeiten</a>`;
    const td = todoList(m);
    body.innerHTML = `
      <article class="mt-detail">
        <header class="card card-pad mt-head">
          <div class="mt-date big"><b>${esc(fmtDate(m.date).slice(0, 5))}</b><span>${esc(String(m.date).slice(0, 4))}</span></div>
          <div>
            <h3 class="mt-h">${esc(m.title || 'Besprechung')}</h3>
            <div class="muted">${esc(fmtDay(m.date))}${m.by ? ` · geschrieben von ${esc(m.by)}` : ''}${m.updatedBy && m.updatedBy !== m.by ? ` · zuletzt bearbeitet von ${esc(m.updatedBy)}` : ''}</div>
            <div class="mt-people">${(m.who || []).map(n => `<span class="mt-person">${esc(n)}</span>`).join('') || '<span class="muted">Teilnehmer nicht eingetragen</span>'}</div>
          </div>
        </header>
        <div class="mt-cols">
          <section class="card card-pad">
            <div class="mt-sec-head"><h3>Besprochen</h3></div>
            ${m.notes ? `<div class="prose">${md(m.notes)}</div>` : '<p class="muted" style="margin:0">Keine Notizen.</p>'}
          </section>
          <div class="mt-side">
            <section class="card card-pad">
              <div class="mt-sec-head"><h3>Beschlüsse</h3><span class="muted">${(m.decisions || []).length || ''}</span></div>
              ${(m.decisions || []).length ? `<ul class="mt-decisions">${m.decisions.map(d => `<li>${esc(d)}</li>`).join('')}</ul>` : '<p class="muted" style="margin:0">Keine.</p>'}
            </section>
            <section class="card card-pad">
              <div class="mt-sec-head"><h3>Aufgaben</h3><span class="muted">${td.length ? `${td.filter(t => t.done).length}/${td.length} erledigt` : ''}</span></div>
              ${td.length ? `<div class="mt-todos">${td.map(t => todoRow(t, m, false)).join('')}</div>` : '<p class="muted" style="margin:0">Keine.</p>'}
            </section>
          </div>
        </div>
      </article>`;
    bindTodos();
  }

  // ── Anlegen / Bearbeiten ─────────────────────────────────
  function drawEdit(m) {
    const short = m ? m.id.slice(PREFIX.length) : '';
    actions.innerHTML = `<a class="btn btn-ghost" href="#/besprechungen${m ? '/' + esc(short) : ''}">Abbrechen</a>`;
    const known = [...new Set(list.flatMap(x => x.who || []))].sort((a, b) => a.localeCompare(b));
    const me = auth.user?.name || '';
    const last = [...list].sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
    let who = new Set(m ? (m.who || []) : (last?.who || (me ? [me] : [])));
    let todos = m ? todoList(m) : [];
    if (!todos.length) todos.push({ tid: newId(), text: '', who: '', due: '' });

    body.innerHTML = `
      <form class="card card-pad mt-form" autocomplete="off">
        <div class="form-grid">
          <div class="field"><label>Datum</label><input class="input" type="date" name="date" value="${esc(m?.date || todayIso())}" required></div>
          <div class="field"><label>Titel</label><input class="input" name="title" maxlength="80" value="${esc(m?.title || '')}" placeholder="z. B. Offi-Runde vor Season 3"></div>
          <div class="field full"><label>Teilnehmer <span class="muted">(anklicken zum An-/Abwählen)</span></label>
            <div class="mt-who-pick" data-who></div>
            <div class="mt-add-who"><input class="input" data-newwho maxlength="30" placeholder="Name hinzufügen …"><button type="button" class="btn btn-ghost btn-sm" data-addwho>+ Hinzufügen</button></div>
          </div>
          <div class="field full"><label>Besprochen <span class="muted">(Notizen · ### Überschrift, - Aufzählung, **fett**)</span></label>
            <textarea class="textarea" name="notes" rows="10" placeholder="### Roster&#10;- Trial für Heiler läuft bis Ende Dezember&#10;### Raidzeiten&#10;- Donnerstag ab Season 3 eine halbe Stunde länger?">${esc(m?.notes || '')}</textarea></div>
          <div class="field full"><label>Beschlüsse <span class="muted">(einer pro Zeile)</span></label>
            <textarea class="textarea mt-dec-in" name="decisions" rows="4" placeholder="Season-3-Start mit 2 Tanks / 4 Heilern&#10;Lootregel bleibt Council">${esc((m?.decisions || []).join('\n'))}</textarea></div>
          <div class="field full"><label>Aufgaben</label>
            <div class="mt-todo-edit" data-todos></div>
            <div><button type="button" class="btn btn-ghost btn-sm" data-addtodo>+ Aufgabe</button></div>
          </div>
        </div>
        <div class="mt-form-foot">
          ${m ? '<button type="button" class="btn btn-danger" data-del>Löschen</button>' : '<span></span>'}
          <button type="submit" class="btn btn-primary">Speichern</button>
        </div>
      </form>`;
    const form = body.querySelector('form');

    const drawWho = () => {
      const names = [...new Set([...known, ...who])].sort((a, b) => a.localeCompare(b));
      form.querySelector('[data-who]').innerHTML = names.length
        ? names.map(n => `<button type="button" class="chip ${who.has(n) ? 'active' : ''}" data-n="${esc(n)}">${esc(n)}</button>`).join('')
        : '<span class="muted">Noch keine Namen – unten hinzufügen.</span>';
      form.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { who.has(b.dataset.n) ? who.delete(b.dataset.n) : who.add(b.dataset.n); drawWho(); });
    };
    const addWho = () => { const i = form.querySelector('[data-newwho]'); const n = i.value.trim(); if (n) { who.add(n); i.value = ''; drawWho(); } i.focus(); };
    form.querySelector('[data-addwho]').onclick = addWho;
    form.querySelector('[data-newwho]').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); addWho(); } };

    const readTodos = () => { form.querySelectorAll('[data-tid]').forEach(r => {
      const t = todos.find(x => x.tid === r.dataset.tid); if (!t) return;
      t.text = r.querySelector('[data-f=text]').value; t.who = r.querySelector('[data-f=who]').value; t.due = r.querySelector('[data-f=due]').value;
    }); };
    const whoOpts = () => [...new Set([...known, ...who])].sort((a, b) => a.localeCompare(b)).map(n => `<option value="${esc(n)}">`).join('');
    const drawTodos = () => {
      form.querySelector('[data-todos]').innerHTML = `<datalist id="mt-names">${whoOpts()}</datalist>` + todos.map(t => `
        <div class="mt-todo-row" data-tid="${esc(t.tid)}">
          <input class="input" data-f="text" maxlength="200" value="${esc(t.text)}" placeholder="Was ist zu tun?">
          <input class="input" data-f="who" maxlength="30" list="mt-names" value="${esc(t.who)}" placeholder="Wer?">
          <input class="input" data-f="due" type="date" value="${esc(t.due)}" title="Bis wann?">
          <button type="button" class="icon-btn" data-rm title="Aufgabe entfernen">✕</button>
        </div>`).join('');
      form.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { readTodos(); todos = todos.filter(t => t.tid !== b.closest('[data-tid]').dataset.tid); drawTodos(); });
    };
    form.querySelector('[data-addtodo]').onclick = () => { readTodos(); todos.push({ tid: newId(), text: '', who: '', due: '' }); drawTodos(); form.querySelector('[data-tid]:last-child [data-f=text]').focus(); };
    drawWho(); drawTodos();

    form.querySelector('[data-del]')?.addEventListener('click', async () => {
      if (!(await confirmModal('Besprechung löschen?', `„${m.title || 'Besprechung'}“ vom ${fmtDate(m.date)} wird mit allen Aufgaben entfernt.`))) return;
      await store.remove('comps', m.id); toast('Gelöscht'); location.hash = '#/besprechungen';
    });

    form.onsubmit = async e => {
      e.preventDefault(); readTodos();
      const v = n => form.querySelector(`[name=${n}]`).value.trim();
      if (!v('date')) return toast('Datum fehlt', 'err');
      const keep = todos.filter(t => t.text.trim());
      const prev = m?.todos || {};
      const todoMap = Object.fromEntries(keep.map((t, i) => [t.tid, {
        text: t.text.trim(), who: t.who.trim(), due: t.due || '', o: i,
        done: !!prev[t.tid]?.done, doneBy: prev[t.tid]?.doneBy || '', doneAt: prev[t.tid]?.doneAt || '',
      }]));
      const data = {
        kind: 'meeting', date: v('date'), title: v('title') || 'Besprechung', who: [...who], notes: v('notes'),
        decisions: v('decisions').split('\n').map(s => s.trim().replace(/^[-•]\s*/, '')).filter(Boolean),
        todos: todoMap, updated: nowIso(), updatedBy: auth.user?.name || '',
      };
      const docId = m ? m.id : PREFIX + newId();
      if (!m) Object.assign(data, { by: auth.user?.name || '', created: nowIso() });
      try {
        await store.set('comps', docId, data);
        // Firestore führt Maps beim Speichern zusammen – entfernte Aufgaben ausdrücklich löschen
        await Promise.all(Object.keys(prev).filter(tid => !todoMap[tid]).map(tid => store.setMapField('comps', docId, 'todos', tid, null)));
        toast('Gespeichert');
        location.hash = '#/besprechungen/' + docId.slice(PREFIX.length);
      } catch (err) { console.error(err); toast('Konnte nicht speichern', 'err'); }
    };
  }

  return store.watchCol('comps', cs => {
    list = cs.filter(c => c.id.startsWith(PREFIX));
    // während des Bearbeitens nicht neu zeichnen (sonst gehen Eingaben verloren)
    if (body.querySelector('form.mt-form')) return;
    draw();
  }, () => { body.innerHTML = '<div class="empty">Konnte nicht geladen werden.</div>'; });
}
