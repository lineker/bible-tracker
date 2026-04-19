/* ============================================================
   Plano de Estudo — Bíblia & Espírito de Profecia
   State management with in-memory persistence
   ============================================================ */

const STORAGE_KEY = 'bible_tracker_v1';

// Safe storage wrapper — works even when cookies/storage are blocked
const store = {
  get(k) { try { const s = window['local'+'Storage']; return s ? s.getItem(k) : null; } catch(_) { return null; } },
  set(k,v) { try { const s = window['local'+'Storage']; if (s) s.setItem(k, v); } catch(_) {} },
};

// ─── State ───────────────────────────────────────────────────
let state = {
  checked: {},   // key: "JAN-1-b1" / "JAN-1-b2" / "JAN-1-ep"
  notes:   {},   // key: "JAN-1"
};

let currentMonthIdx = 0; // index into MONTH_KEYS
let selectedDay = null;  // { monthKey, day }
let notesTimer = null;

// ─── Persistence ─────────────────────────────────────────────
function loadState() {
  try { const raw = store.get(STORAGE_KEY); if (raw) state = JSON.parse(raw); } catch(_) {}
}
function saveState() {
  try { store.set(STORAGE_KEY, JSON.stringify(state)); } catch(_) {}
}

// ─── Helpers ─────────────────────────────────────────────────
function dayKey(monthKey, day) { return `${monthKey}-${day}`; }
function readingKey(monthKey, day, type) { return `${monthKey}-${day}-${type}`; }

function isChecked(monthKey, day, type) {
  return !!state.checked[readingKey(monthKey, day, type)];
}

function setChecked(monthKey, day, type, val) {
  const k = readingKey(monthKey, day, type);
  if (val) state.checked[k] = true;
  else delete state.checked[k];
  saveState();
}

function getDayReadings(entry) {
  const readings = [];
  if (entry.b1 && entry.b1.book) readings.push({ type: 'b1', label: 'Bíblia I', ref: formatRef(entry.b1) });
  if (entry.b2 && entry.b2.book) readings.push({ type: 'b2', label: 'Bíblia II', ref: formatRef(entry.b2) });
  if (entry.ep && entry.ep.book) readings.push({ type: 'ep', label: 'Espírito de Profecia', ref: formatEP(entry.ep), sub: entry.ep.title });
  return readings;
}

function formatRef(r) {
  if (!r || !r.book) return '';
  let s = r.book;
  if (r.ch) s += ' ' + r.ch;
  if (r.vs) s += ':' + r.vs;
  return s;
}

function formatEP(r) {
  if (!r || !r.book) return '';
  const bookName = EP_BOOK_NAMES[r.book] || r.book;
  if (!r.ch || r.ch === 'Prefácio' || r.ch === 'Introdução' || isNaN(r.ch)) {
    return `${bookName} — ${r.ch || ''}`;
  }
  return `${bookName}, Cap. ${r.ch}`;
}

function getDayStatus(monthKey, day) {
  const entry = SCHEDULE[monthKey]?.find(e => e.day === day);
  if (!entry) return 'none';
  const readings = getDayReadings(entry);
  if (readings.length === 0) return 'none';
  const doneCount = readings.filter(r => isChecked(monthKey, day, r.type)).length;
  if (doneCount === 0) return 'none';
  if (doneCount === readings.length) return 'done';
  return 'partial';
}

function getTotalDays() {
  return MONTH_KEYS.reduce((acc, mk) => acc + (SCHEDULE[mk]?.length || 0), 0);
}

function getDoneDays() {
  let count = 0;
  for (const mk of MONTH_KEYS) {
    for (const entry of (SCHEDULE[mk] || [])) {
      if (getDayStatus(mk, entry.day) === 'done') count++;
    }
  }
  return count;
}

function getStreak() {
  // Walk backwards from today finding consecutive done days
  const today = new Date();
  let streak = 0;
  for (let i = 0; i < 365; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const mk = MONTH_KEYS[d.getMonth()];
    const day = d.getDate();
    const entries = SCHEDULE[mk] || [];
    const entry = entries.find(e => e.day === day);
    if (!entry) break;
    const readings = getDayReadings(entry);
    if (readings.length === 0) continue; // skip empty days
    if (getDayStatus(mk, day) !== 'done') break;
    streak++;
  }
  return streak;
}

function getToday() {
  const d = new Date();
  return { monthKey: MONTH_KEYS[d.getMonth()], day: d.getDate() };
}

// ─── Render ───────────────────────────────────────────────────
function renderAll() {
  renderStats();
  renderMonthNav();
  renderMonthStrip();
  renderGrid();
  if (selectedDay) renderDetail(selectedDay.monthKey, selectedDay.day);
}

function renderStats() {
  const total = getTotalDays();
  const done  = getDoneDays();
  const pct   = total ? Math.round((done / total) * 100) : 0;
  const streak = getStreak();
  const today  = getToday();

  document.getElementById('stat-done').textContent    = done;
  document.getElementById('stat-total').textContent   = total;
  document.getElementById('stat-pct').textContent     = pct + '%';
  document.getElementById('progress-bar').style.width = pct + '%';
  document.getElementById('stat-streak').textContent  = streak;

  // Today info
  const todayEntry = SCHEDULE[today.monthKey]?.find(e => e.day === today.day);
  const todayReadings = todayEntry ? getDayReadings(todayEntry) : [];
  const todayDone = todayReadings.filter(r => isChecked(today.monthKey, today.day, r.type)).length;

  const monthName = MONTH_NAMES[today.monthKey];
  document.getElementById('today-date').textContent     = `${today.day} de ${monthName}`;
  document.getElementById('today-subtitle').textContent =
    todayReadings.length === 0 ? 'Sem leitura' :
    todayDone === todayReadings.length ? '✓ Concluído' :
    `${todayDone}/${todayReadings.length} leituras feitas`;
}

function renderMonthStrip() {
  const strip = document.getElementById('month-strip');
  if (!strip) return;
  strip.innerHTML = '';
  MONTH_KEYS.forEach((mk, i) => {
    const days = SCHEDULE[mk] || [];
    const doneCount    = days.filter(e => getDayStatus(mk, e.day) === 'done').length;
    const partialCount = days.filter(e => getDayStatus(mk, e.day) === 'partial').length;

    const btn = document.createElement('button');
    btn.className = 'strip-pill' + (i === currentMonthIdx ? ' active' : '');
    btn.setAttribute('aria-current', i === currentMonthIdx ? 'true' : 'false');

    btn.innerHTML = `
      <span>${MONTH_NAMES[mk].slice(0,3)}</span>
      <span class="strip-pill-dots">
        <span class="month-dot ${doneCount > 0 ? 'done' : ''}"></span>
        <span class="month-dot ${partialCount > 0 ? 'partial' : ''}"></span>
      </span>
    `;
    btn.addEventListener('click', () => {
      currentMonthIdx = i;
      selectedDay = null;
      renderAll();
    });
    strip.appendChild(btn);
  });

  // Scroll active pill into view
  const activePill = strip.querySelector('.active');
  if (activePill) {
    activePill.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }
}

function renderMonthNav() {
  const nav = document.getElementById('month-nav');
  nav.innerHTML = '';
  MONTH_KEYS.forEach((mk, i) => {
    const days = SCHEDULE[mk] || [];
    const doneCount    = days.filter(e => getDayStatus(mk, e.day) === 'done').length;
    const partialCount = days.filter(e => getDayStatus(mk, e.day) === 'partial').length;
    const total = days.length;

    const btn = document.createElement('button');
    btn.className = 'month-btn' + (i === currentMonthIdx ? ' active' : '');
    btn.setAttribute('aria-current', i === currentMonthIdx ? 'true' : 'false');

    // Dots
    const dotHtml = `<span class="month-dots">
      <span class="month-dot ${doneCount > 0 ? 'done' : ''}"></span>
      <span class="month-dot ${partialCount > 0 ? 'partial' : ''}"></span>
    </span>`;

    btn.innerHTML = `<span>${MONTH_NAMES[mk].slice(0,3)}</span>${dotHtml}`;
    btn.addEventListener('click', () => {
      currentMonthIdx = i;
      selectedDay = null;
      renderAll();
    });
    nav.appendChild(btn);
  });
}

function renderGrid() {
  const mk = MONTH_KEYS[currentMonthIdx];
  document.getElementById('month-title').textContent = MONTH_NAMES[mk];

  const grid = document.getElementById('days-grid');
  grid.innerHTML = '';

  const entries = SCHEDULE[mk] || [];
  const today = getToday();

  entries.forEach(entry => {
    const status = getDayStatus(mk, entry.day);
    const isToday = mk === today.monthKey && entry.day === today.day;
    const isSelected = selectedDay && selectedDay.monthKey === mk && selectedDay.day === entry.day;

    const card = document.createElement('div');
    card.className = [
      'day-card',
      status === 'done' ? 'done-all' : '',
      status === 'partial' ? 'done-partial' : '',
      isToday ? 'today' : '',
      isSelected ? 'selected' : '',
    ].filter(Boolean).join(' ');
    card.setAttribute('role', 'listitem');
    card.setAttribute('aria-label', `Dia ${entry.day}, ${status === 'done' ? 'lido' : status === 'partial' ? 'parcialmente lido' : 'não lido'}`);

    const readings = getDayReadings(entry);
    const doneCount = readings.filter(r => isChecked(mk, entry.day, r.type)).length;

    card.innerHTML = `
      <span class="day-num">${entry.day}</span>
      <span class="day-icons">
        ${readings.map(r => `<span class="day-icon">${isChecked(mk, entry.day, r.type) ? '●' : '○'}</span>`).join('')}
      </span>
    `;

    card.addEventListener('click', () => {
      selectedDay = { monthKey: mk, day: entry.day };
      renderGrid();
      renderDetail(mk, entry.day);
      // On mobile, scroll the detail panel into view
      const detail = document.getElementById('day-detail');
      if (detail && window.innerWidth <= 768) {
        setTimeout(() => detail.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
      }
    });

    grid.appendChild(card);
  });
}

function renderDetail(monthKey, day) {
  const entry = SCHEDULE[monthKey]?.find(e => e.day === day);
  if (!entry) return;

  document.getElementById('detail-placeholder').hidden = true;
  document.getElementById('detail-content').hidden = false;

  // Date label
  const dayDate = `${day} de ${MONTH_NAMES[monthKey]}`;
  document.getElementById('detail-date-label').textContent = dayDate;

  // Topic (EP title)
  const topicEl = document.getElementById('detail-topic');
  topicEl.textContent = entry.ep?.title && entry.ep.title !== '' ? `"${entry.ep.title}"` : '';

  // Readings
  const readings = getDayReadings(entry);
  const list = document.getElementById('readings-list');
  list.innerHTML = '';

  readings.forEach(r => {
    const checked = isChecked(monthKey, day, r.type);
    const item = document.createElement('div');
    item.className = 'reading-item' + (checked ? ' checked' : '');
    item.setAttribute('role', 'button');
    item.setAttribute('aria-pressed', String(checked));
    item.setAttribute('tabindex', '0');

    item.innerHTML = `
      <div class="reading-check">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="20 6 9 17 4 12"/>
        </svg>
      </div>
      <div class="reading-body">
        <div class="reading-type ${r.type === 'ep' ? 'type-ep' : ''}">${r.label}</div>
        <div class="reading-text">${r.ref}</div>
        ${r.sub ? `<div class="reading-sub">${r.sub}</div>` : ''}
      </div>
    `;

    const toggle = () => {
      const newVal = !isChecked(monthKey, day, r.type);
      setChecked(monthKey, day, r.type, newVal);
      renderDetail(monthKey, day);
      renderGrid();
      renderStats();
      renderMonthNav();
      updateMarkAllBtn(monthKey, day, readings);
      showToast(newVal ? '✓ Marcado como lido' : 'Desmarcado');
    };

    item.addEventListener('click', toggle);
    item.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    list.appendChild(item);
  });

  // Mark all button
  updateMarkAllBtn(monthKey, day, readings);

  // Notes
  const notesInput = document.getElementById('notes-input');
  notesInput.value = state.notes[dayKey(monthKey, day)] || '';
  notesInput.oninput = () => {
    clearTimeout(notesTimer);
    notesTimer = setTimeout(() => {
      state.notes[dayKey(monthKey, day)] = notesInput.value;
      saveState();
    }, 500);
  };
}

function updateMarkAllBtn(monthKey, day, readings) {
  const btn = document.getElementById('btn-mark-all');
  if (!btn) return;
  const allDone = readings.every(r => isChecked(monthKey, day, r.type));
  btn.textContent = allDone ? '✓ Todos lidos' : 'Marcar todos';
  btn.className = 'btn-mark' + (allDone ? ' all-done' : '');

  btn.onclick = () => {
    const newVal = !allDone;
    readings.forEach(r => setChecked(monthKey, day, r.type, newVal));
    renderDetail(monthKey, day);
    renderGrid();
    renderStats();
    renderMonthNav();
    showToast(newVal ? '✓ Todos marcados como lidos' : 'Todos desmarcados');
  };
}

// ─── Toast ────────────────────────────────────────────────────
let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2000);
}

// ─── Dark mode toggle ─────────────────────────────────────────
(function() {
  const t = document.querySelector('[data-theme-toggle]');
  const r = document.documentElement;
  let d = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  r.setAttribute('data-theme', d);
  updateToggleIcon(t, d);
  t && t.addEventListener('click', () => {
    d = d === 'dark' ? 'light' : 'dark';
    r.setAttribute('data-theme', d);
    updateToggleIcon(t, d);
  });
  function updateToggleIcon(btn, theme) {
    if (!btn) return;
    btn.innerHTML = theme === 'dark'
      ? `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>`
      : `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
  }
})();

// ─── Month navigation buttons ─────────────────────────────────
document.getElementById('btn-prev').addEventListener('click', () => {
  if (currentMonthIdx > 0) { currentMonthIdx--; selectedDay = null; renderAll(); }
});
document.getElementById('btn-next').addEventListener('click', () => {
  if (currentMonthIdx < MONTH_KEYS.length - 1) { currentMonthIdx++; selectedDay = null; renderAll(); }
});

// ─── Init ─────────────────────────────────────────────────────
loadState();

// Start on today's month
const today = getToday();
currentMonthIdx = MONTH_KEYS.indexOf(today.monthKey);
if (currentMonthIdx < 0) currentMonthIdx = 0;

// Auto-select today
selectedDay = { monthKey: today.monthKey, day: today.day };

renderAll();

// Render detail for today
renderDetail(today.monthKey, today.day);

// ─── Service Worker registration ──────────────────────────────
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js')
      .catch(err => console.warn('SW registration failed:', err));
  });
}
