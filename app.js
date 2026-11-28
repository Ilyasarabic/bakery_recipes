(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const STORE = 'gramcalc:v1';
  const state = { qty: {}, active: null };

  // ---------- сохранённое состояние ----------
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (s) { state.qty = s.qty || {}; state.active = s.active || null; }
  } catch (e) {}
  const names = RECIPES.map(r => r.name);
  Object.keys(state.qty).forEach(k => { if (!names.includes(k)) delete state.qty[k]; });
  if (!names.includes(state.active)) state.active = names[0] || null;
  const save = () => {
    try { localStorage.setItem(STORE, JSON.stringify({ qty: state.qty, active: state.active })); } catch (e) {}
  };

  // ---------- числа и единицы ----------
  const nf = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
  const fmt = n => nf.format(Math.round(n * 100) / 100);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function normUnit(u) {
    u = String(u || '').toLowerCase().replace('.', '');
    if (u === 'гр' || u === 'грамм') return 'г';
    return u;
  }
  // всё приводим к граммам / миллилитрам
  function toBase(ing) {
    const u = normUnit(ing.unit);
    if (u === 'кг') return { v: ing.amount * 1000, u: 'г' };
    if (u === 'л')  return { v: ing.amount * 1000, u: 'мл' };
    return { v: ing.amount, u };
  }
  function amountText(v, u) {
    if (u === 'г' && v >= 1000)  return fmt(v / 1000) + ' кг';
    if (u === 'мл' && v >= 1000) return fmt(v / 1000) + ' л';
    return fmt(v) + ' ' + u;
  }
  // масса теста: вода считается как 1 мл = 1 г
  const doughMass = list => list.reduce((s, x) => s + ((x.u === 'г' || x.u === 'мл') ? x.v : 0), 0);
  const recipeBase = r => r.ingredients.map(i => ({ name: i.name, ...toBase(i) }));

  function calc() {
    const map = new Map();
    const items = [];
    RECIPES.forEach(r => {
      const q = state.qty[r.name] || 0;
      if (q <= 0) return;
      items.push({ name: r.name, q });
      recipeBase(r).forEach(i => {
        const k = i.name + '|' + i.u;
        const cur = map.get(k) || { name: i.name, u: i.u, v: 0 };
        cur.v += i.v * q;
        map.set(k, cur);
      });
    });
    return { items, rows: [...map.values()] };
  }

  // ---------- отрисовка ----------
  function renderList() {
    const box = $('#list');
    box.innerHTML = '';
    RECIPES.forEach(r => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'prod' + (r.name === state.active ? ' on' : '');
      const q = state.qty[r.name] || 0;
      b.innerHTML = `<span>${esc(r.name)}</span>` + (q > 0 ? `<span class="pq">${fmt(q)} шт.</span>` : '');
      b.addEventListener('click', () => { state.active = r.name; save(); renderList(); syncBar(true); });
      box.appendChild(b);
    });
  }

  function renderResult() {
    const box = $('#result');
    const { items, rows } = calc();
    if (!items.length) {
      box.innerHTML = '<p class="empty">Выберите продукт в списке и введите количество внизу. Здесь появится сколько чего нужно взять.</p>';
      return;
    }
    const total = doughMass(rows);
    box.innerHTML = `
      <div class="sheet">
        <div class="sheet-head"><h2>Нужно взять</h2><button type="button" class="link" id="reset">Сбросить всё</button></div>
        <div class="chips">${items.map(i =>
          `<button type="button" class="chip" data-name="${esc(i.name)}" aria-label="Убрать ${esc(i.name)}">${esc(i.name)} <b>× ${fmt(i.q)}</b><i>×</i></button>`).join('')}</div>
        <ul class="rows">
          ${rows.map(r => `<li><span class="n">${esc(r.name)}</span><span class="lead"></span><span class="a">${amountText(r.v, r.u)}</span></li>`).join('')}
          <li class="total"><span class="n">Общая масса теста</span><span class="lead"></span><span class="a">${amountText(total, 'г')}</span></li>
        </ul>
        <button type="button" class="copy" id="copy">Скопировать список</button>
      </div>`;
    box.querySelectorAll('.chip').forEach(c => c.addEventListener('click', () => {
      state.qty[c.dataset.name] = 0; save(); renderAll(false);
    }));
    $('#reset').addEventListener('click', () => { state.qty = {}; save(); renderAll(true); });
    $('#copy').addEventListener('click', copyList);
  }

  function renderRecipes() {
    $('#recipes').innerHTML = RECIPES.map(r => {
      const base = recipeBase(r);
      return `<details class="rec">
        <summary><span>${esc(r.name)}</span><small>тесто ≈ ${amountText(doughMass(base), 'г')}</small></summary>
        <ul class="rows">${r.ingredients.map(i =>
          `<li><span class="n">${esc(i.name)}</span><span class="lead"></span><span class="a">${fmt(i.amount)} ${esc(normUnit(i.unit))}</span></li>`).join('')}</ul>
      </details>`;
    }).join('');
  }

  function syncBar(focus) {
    $('#barName').textContent = state.active || 'Выберите продукт';
    const inp = $('#qty');
    inp.value = (state.qty[state.active] || '') + '';
    if (focus) { inp.focus(); inp.select(); }
  }

  function renderAll(focus) { renderList(); renderResult(); syncBar(false); }

  // ---------- ввод количества ----------
  function setQty(n) {
    if (!state.active) return;
    state.qty[state.active] = Math.max(0, Math.min(99999, n || 0));
    save(); renderList(); renderResult();
  }
  $('#qty').addEventListener('input', e => {
    const n = parseInt(e.target.value.replace(/\D/g, ''), 10);
    setQty(isNaN(n) ? 0 : n);
    e.target.value = state.qty[state.active] || '';
  });
  $('#plus').addEventListener('click', () => { setQty((state.qty[state.active] || 0) + 1); syncBar(false); });
  $('#minus').addEventListener('click', () => { setQty((state.qty[state.active] || 0) - 1); syncBar(false); });

  // ---------- копирование ----------
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.id); toast.id = setTimeout(() => t.classList.remove('show'), 1800);
  }
  function copyList() {
    const { items, rows } = calc();
    const text = items.map(i => `${i.name} × ${fmt(i.q)}`).join('\n') + '\n\n' +
      rows.map(r => `${r.name} — ${amountText(r.v, r.u)}`).join('\n') + '\n\n' +
      `Общая масса теста — ${amountText(doughMass(rows), 'г')}`;
    const ok = () => toast('Список скопирован');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(ok, () => toast('Не удалось скопировать'));
    } else {
      const ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); ok(); } catch (e) { toast('Не удалось скопировать'); }
      ta.remove();
    }
  }

  // ---------- вкладки ----------
  function setTab(tab) {
    document.body.className = 'tab-' + tab;
    $('#view-calc').hidden = tab !== 'calc';
    $('#view-rec').hidden = tab !== 'rec';
    $('#tab-calc').setAttribute('aria-selected', tab === 'calc');
    $('#tab-rec').setAttribute('aria-selected', tab === 'rec');
    window.scrollTo(0, 0);
  }
  $('#tab-calc').addEventListener('click', () => setTab('calc'));
  $('#tab-rec').addEventListener('click', () => setTab('rec'));

  // ---------- старт ----------
  renderList(); renderResult(); renderRecipes(); syncBar(false);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
