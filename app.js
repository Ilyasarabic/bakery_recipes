(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const STORE = 'gramcalc:v1';          // выбранный продукт и количества
  const STORE_R = 'gramcalc:recipes:v1'; // рецептуры, изменённые в редакторе
  const UNITS = ['г', 'кг', 'мл', 'л', 'шт'];
  const state = { qty: {}, active: null };

  const clone = x => JSON.parse(JSON.stringify(x));
  const uid = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function normUnit(u) {
    u = String(u || '').toLowerCase().replace('.', '');
    if (u === 'гр' || u === 'грамм') return 'г';
    return u;
  }

  // ---------- рецептуры: файл recipes.js + правки из редактора ----------
  function normalize(list) {
    return list.map(r => ({
      id: r.id || r.name,
      name: String(r.name || ''),
      ingredients: (r.ingredients || []).map(i => ({
        name: String(i.name || ''),
        amount: Number(i.amount) || 0,
        unit: UNITS.includes(normUnit(i.unit)) ? normUnit(i.unit) : 'г',
      })),
    }));
  }
  const ORIGINAL = normalize(clone(RECIPES));
  (function loadRecipes() {
    let list = ORIGINAL;
    try {
      const j = JSON.parse(localStorage.getItem(STORE_R) || 'null');
      if (Array.isArray(j)) list = normalize(j);
    } catch (e) {}
    RECIPES.splice(0, RECIPES.length, ...clone(list));
  })();
  const saveRecipes = () => { try { localStorage.setItem(STORE_R, JSON.stringify(RECIPES)); } catch (e) {} };

  // ---------- сохранённое состояние ----------
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (s) { state.qty = s.qty || {}; state.active = s.active || null; }
  } catch (e) {}
  function fixState() {
    const ids = RECIPES.map(r => r.id);
    Object.keys(state.qty).forEach(k => { if (!ids.includes(k)) delete state.qty[k]; });
    if (!ids.includes(state.active)) state.active = ids[0] || null;
  }
  fixState();
  const save = () => {
    try { localStorage.setItem(STORE, JSON.stringify({ qty: state.qty, active: state.active })); } catch (e) {}
  };

  // ---------- числа и единицы ----------
  const nf = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 });
  const fmt = n => nf.format(Math.round(n * 1000) / 1000);

  function toBase(ing) {
    const u = normUnit(ing.unit);
    if (u === 'кг') return { v: ing.amount * 1000, u: 'г' };
    if (u === 'л')  return { v: ing.amount * 1000, u: 'мл' };
    return { v: ing.amount, u };
  }
  function amountText(v, u) {
    // всё сыпучее показываем в граммах, жидкости в литрах
    if (u === 'мл') return fmt(v / 1000) + ' л';
    return fmt(v) + ' ' + u;
  }
  const doughMass = list => list.reduce((s, x) => s + ((x.u === 'г' || x.u === 'мл') ? x.v : 0), 0);
  const recipeBase = r => r.ingredients.map(i => ({ name: i.name, ...toBase(i) }));
  const activeRecipe = () => RECIPES.find(r => r.id === state.active);

  function calc() {
    const map = new Map();
    const items = [];
    RECIPES.forEach(r => {
      if (r.id !== state.active) return;
      const q = state.qty[r.id] || 0;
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
    $('#product').innerHTML = RECIPES.map(r =>
      `<option value="${esc(r.id)}"${r.id === state.active ? ' selected' : ''}>${esc(r.name)}</option>`).join('');
  }
  $('#product').addEventListener('change', e => {
    state.active = e.target.value; save(); renderResult(); syncBar(true);
  });

  function renderResult() {
    const box = $('#result');
    if (!RECIPES.length) {
      box.innerHTML = '<p class="empty">Ассортимент пуст. Добавьте продукты в редакторе (едва заметная кнопка «⋯» в правом верхнем углу).</p>';
      return;
    }
    const { items, rows } = calc();
    if (!items.length) {
      box.innerHTML = '<p class="empty">Выберите продукт в списке и введите количество внизу. Здесь появится, сколько чего нужно взять для этого продукта.</p>';
      return;
    }
    const total = doughMass(rows);
    box.innerHTML = `
      <div class="sheet">
        <div class="sheet-head"><h2>${esc(items[0].name)} × ${fmt(items[0].q)} шт.</h2><button type="button" class="link" id="reset">Сбросить</button></div>
        <ul class="rows">
          ${rows.map(r => `<li><span class="n">${esc(r.name)}</span><span class="lead"></span><span class="a">${amountText(r.v, r.u)}</span></li>`).join('')}
          <li class="total"><span class="n">Общая масса теста</span><span class="lead"></span><span class="a">${amountText(total, 'г')}</span></li>
        </ul>
        <button type="button" class="copy" id="copy">Скопировать список</button>
      </div>`;
    $('#reset').addEventListener('click', () => { state.qty[state.active] = 0; save(); renderResult(); syncBar(false); });
    $('#copy').addEventListener('click', copyList);
  }

  function renderRecipes() {
    $('#recipes').innerHTML = RECIPES.map(r => {
      const base = recipeBase(r);
      return `<details class="rec">
        <summary><span>${esc(r.name)}</span><small>тесто ≈ ${amountText(doughMass(base), 'г')}</small></summary>
        <ul class="rows">${r.ingredients.map(i =>
          `<li><span class="n">${esc(i.name)}</span><span class="lead"></span><span class="a">${fmt(i.amount)} ${esc(i.unit)}</span></li>`).join('')}</ul>
      </details>`;
    }).join('') || '<p class="empty">Рецептур пока нет.</p>';
  }

  function syncBar(focus) {
    const r = activeRecipe();
    $('#barName').textContent = r ? r.name : 'Нет продуктов. Добавьте их в редакторе («⋯»)';
    const inp = $('#qty');
    inp.value = r ? ((state.qty[r.id] || '') + '') : '';
    inp.disabled = !r;
    if (focus && r) { inp.focus(); inp.select(); }
  }

  function renderAll() { renderList(); renderResult(); renderRecipes(); syncBar(false); }

  // ---------- ввод количества ----------
  function setQty(n) {
    if (!state.active) return;
    state.qty[state.active] = Math.max(0, Math.min(99999, n || 0));
    save(); renderResult();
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
  function copyText(text, okMsg) {
    const ok = () => toast(okMsg);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(ok, () => toast('Не удалось скопировать'));
    } else {
      const ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); ok(); } catch (e) { toast('Не удалось скопировать'); }
      ta.remove();
    }
  }
  function copyList() {
    const { items, rows } = calc();
    const text = items.map(i => `${i.name} × ${fmt(i.q)}`).join('\n') + '\n\n' +
      rows.map(r => `${r.name} — ${amountText(r.v, r.u)}`).join('\n') + '\n\n' +
      `Общая масса теста — ${amountText(doughMass(rows), 'г')}`;
    copyText(text, 'Список скопирован');
  }

  // ---------- вкладки ----------
  function setTab(tab) {
    document.body.classList.remove('tab-calc', 'tab-rec');
    document.body.classList.add('tab-' + tab);
    $('#view-calc').hidden = tab !== 'calc';
    $('#view-rec').hidden = tab !== 'rec';
    $('#tab-calc').setAttribute('aria-selected', tab === 'calc');
    $('#tab-rec').setAttribute('aria-selected', tab === 'rec');
    window.scrollTo(0, 0);
  }
  $('#tab-calc').addEventListener('click', () => setTab('calc'));
  $('#tab-rec').addEventListener('click', () => setTab('rec'));

  // ============================================================
  //  РЕДАКТОР (скрытая кнопка «⋯» в правом верхнем углу)
  // ============================================================
  function renderEditor() {
    $('#editBody').innerHTML = RECIPES.map((r, pi) => `
      <section class="ed-card" data-p="${pi}">
        <div class="ed-head">
          <input class="ed-name" data-f="pname" value="${esc(r.name)}" placeholder="Название продукта" aria-label="Название продукта">
          <button type="button" class="ed-del" data-act="delp">Удалить</button>
        </div>
        <p class="ed-sub">Ингредиенты на 1 штуку</p>
        ${r.ingredients.map((i, ii) => `
          <div class="ed-ing" data-i="${ii}">
            <input class="ed-iname" data-f="iname" value="${esc(i.name)}" placeholder="Название ингредиента" aria-label="Ингредиент">
            <button type="button" class="ed-x" data-act="deli" aria-label="Удалить ингредиент">×</button>
            <input class="ed-iamt" data-f="iamount" inputmode="decimal" value="${esc(String(i.amount).replace('.', ','))}" placeholder="0" aria-label="Количество">
            <select class="ed-iunit" data-f="iunit" aria-label="Единица">${UNITS.map(u => `<option${u === i.unit ? ' selected' : ''}>${u}</option>`).join('')}</select>
          </div>`).join('')}
        <button type="button" class="ed-add" data-act="addi">+ Ингредиент</button>
      </section>`).join('') || '<p class="empty">Продуктов пока нет. Нажмите «Новый продукт».</p>';
  }

  function onEdit(e) {
    const f = e.target.dataset.f;
    if (!f) return;
    const r = RECIPES[+e.target.closest('.ed-card').dataset.p];
    if (f === 'pname') { r.name = e.target.value; }
    else {
      const ing = r.ingredients[+e.target.closest('.ed-ing').dataset.i];
      if (f === 'iname') ing.name = e.target.value;
      else if (f === 'iunit') ing.unit = e.target.value;
      else if (f === 'iamount') {
        const n = parseFloat(e.target.value.replace(',', '.'));
        ing.amount = isNaN(n) ? 0 : Math.max(0, n);
      }
    }
    saveRecipes();
  }
  $('#editBody').addEventListener('input', onEdit);
  $('#editBody').addEventListener('change', onEdit);

  $('#editBody').addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const pi = +b.closest('.ed-card').dataset.p;
    const r = RECIPES[pi];
    if (b.dataset.act === 'delp') {
      if (confirm(`Удалить продукт «${r.name || 'без названия'}» вместе с рецептурой?`)) {
        RECIPES.splice(pi, 1); saveRecipes(); renderEditor();
      }
    } else if (b.dataset.act === 'deli') {
      r.ingredients.splice(+b.closest('.ed-ing').dataset.i, 1); saveRecipes(); renderEditor();
    } else if (b.dataset.act === 'addi') {
      r.ingredients.push({ name: '', amount: 0, unit: 'г' }); saveRecipes(); renderEditor();
      const names = $('#editBody').querySelectorAll('.ed-card')[pi].querySelectorAll('.ed-iname');
      names[names.length - 1].focus();
    }
  });

  $('#edAdd').addEventListener('click', () => {
    RECIPES.push({ id: uid(), name: '', ingredients: [{ name: '', amount: 0, unit: 'г' }] });
    saveRecipes(); renderEditor();
    const cards = $('#editBody').querySelectorAll('.ed-card');
    const last = cards[cards.length - 1];
    last.scrollIntoView({ block: 'start' });
    last.querySelector('.ed-name').focus();
  });

  function openEditor() {
    renderEditor();
    $('#editor').hidden = false;
    document.body.classList.add('editing');
    $('#editor').scrollTop = 0;
  }
  function closeEditor() {
    // пустые «случайные» продукты убираем сами
    for (let i = RECIPES.length - 1; i >= 0; i--) {
      const r = RECIPES[i];
      if (!r.name.trim() && !r.ingredients.some(x => x.name.trim())) RECIPES.splice(i, 1);
    }
    RECIPES.forEach(r => { r.name = r.name.trim(); r.ingredients.forEach(i => { i.name = i.name.trim(); }); });
    if (RECIPES.some(r => !r.name)) { alert('У каждого продукта должно быть название.'); renderEditor(); return; }
    const low = RECIPES.map(r => r.name.toLowerCase());
    const dup = low.find((n, i) => low.indexOf(n) !== i);
    if (dup) { alert('Названия продуктов должны быть разными. Повторяется: «' + dup + '».'); renderEditor(); return; }
    RECIPES.forEach(r => { r.ingredients = r.ingredients.filter(i => i.name); });
    saveRecipes(); fixState(); save();
    $('#editor').hidden = true;
    document.body.classList.remove('editing');
    renderAll();
  }
  $('#openEdit').addEventListener('click', openEditor);
  $('#edDone').addEventListener('click', closeEditor);

  // копия данных / загрузка / сброс
  $('#edCopy').addEventListener('click', () => {
    const out = RECIPES.map(r => ({
      name: r.name.trim(),
      ingredients: r.ingredients.filter(i => i.name.trim()).map(i => ({ name: i.name.trim(), amount: i.amount, unit: i.unit })),
    }));
    copyText('const RECIPES = ' + JSON.stringify(out, null, 2) + ';\n', 'Данные скопированы');
  });
  $('#edPaste').addEventListener('click', () => {
    const t = prompt('Вставьте ранее скопированные данные:');
    if (!t) return;
    try {
      const arr = JSON.parse(t.slice(t.indexOf('['), t.lastIndexOf(']') + 1));
      if (!Array.isArray(arr) || arr.some(x => !x || typeof x.name !== 'string' || !Array.isArray(x.ingredients))) throw 0;
      RECIPES.splice(0, RECIPES.length, ...normalize(arr));
      saveRecipes(); renderEditor(); toast('Данные загружены');
    } catch (err) {
      alert('Не получилось прочитать данные. Вставьте весь текст целиком, как он был скопирован кнопкой «Скопировать все данные».');
    }
  });
  $('#edReset').addEventListener('click', () => {
    if (!confirm('Вернуть рецептуры из файла recipes.js? Все изменения, сделанные в редакторе на этом телефоне, пропадут.')) return;
    try { localStorage.removeItem(STORE_R); } catch (e) {}
    RECIPES.splice(0, RECIPES.length, ...clone(ORIGINAL));
    renderEditor(); toast('Рецептуры возвращены');
  });

  // ---------- старт ----------
  renderAll();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
