/* App UI and interaction layer. */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const STORAGE_KEY = 'stock_review_db_v2';
  const state = {
    db: null,
    date: todayString(),
    keyword: '',
    themeKeyword: '',
    moodFilter: '',
    editingThemeId: null
  };

  const NODE_OPTIONS = [
    { key: 'period', label: '周期节点' },
    { key: 'start', label: '启动' },
    { key: 'growth', label: '发酵' },
    { key: 'climax', label: '高潮' },
    { key: 'divergence', label: '分歧' },
    { key: 'retreat', label: '退潮' }
  ];

  const VOLUME_TAGS = ['缩量', '放量', '平量', '地量', '爆量'];
  const TREND_TAGS = ['上行', '下行', '震荡', '高开', '低开', '冲高回落', '探底回升'];

  function todayString() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function esc(text) {
    return String(text == null ? '' : text)
      .replace(/[&<>'"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[ch]));
  }

  function escapeAttr(text) {
    return esc(text);
  }

  function normalizeStock(stock) {
    return {
      name: trim(stock && stock.name),
      code: trim(stock && stock.code),
      tags: Array.isArray(stock && stock.tags) ? stock.tags.map(trim).filter(Boolean) : []
    };
  }

  function trim(value) { return String(value == null ? '' : value).trim(); }

  function matchesKeyword(...fields) {
    const q = state.keyword.toLowerCase();
    return !q || fields.some((field) => trim(field).toLowerCase().includes(q));
  }

  function visibleWatchlist() {
    const rows = state.db.data.watchlist || [];
    return rows.map(normalizeStock).filter((stock) => matchesKeyword(stock.name, stock.code, stock.tags.join(' ')));
  }

  function themeVisible(theme) {
    return matchesKeyword(theme.name, theme.note, (theme.stocks || []).map((s) => `${s.name} ${s.code}`).join(' '));
  }

  function visibleThemeStocks(theme) {
    const q = state.keyword.toLowerCase();
    return (theme.stocks || []).map(normalizeStock).filter((stock) => !q || [stock.name, stock.code, stock.tags.join(' ')].some((v) => trim(v).toLowerCase().includes(q)));
  }

  function readDb() {
    state.db = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') || null;
  }

  function writeDb() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.db));
  }

  function saveCurrent() {
    const current = currentRecord();
    const existing = state.db.records.find((row) => row.date === state.date);
    if (existing) Object.assign(existing, current);
    else state.db.records.push(current);
    writeDb();
    renderAll();
    notify('复盘已保存到当前浏览器本地存储。');
  }

  function currentRecord() {
    const moodText = $('noteInput').value.trim();
    return {
      date: state.date,
      node: selectedNode(),
      volumeTags: readChips('volTags'),
      trendTags: readChips('trendTags'),
      note: moodText,
      watchlist: readWatchlist(),
      themes: readThemes(),
      moods: readMoods(),
      heats: readHeats(),
      timeline: readTimeline()
    };
  }

  function selectedNode() {
    const checked = document.querySelector('input[name="moodNode"]:checked');
    return checked ? checked.value : state.db.settings.defaultNode;
  }

  function readChips(id) {
    return [...document.querySelectorAll(`#${id} .chip.on`)].map((el) => el.dataset.tag);
  }

  function readWatchlist() {
    return [...document.querySelectorAll('#watchList .stock-row')].map((row) => ({n: row.querySelector('.stock-name').value, c: row.querySelector('.stock-code').value, t: readRowTags(row)}));
  }

  function readRowTags(row) {
    return [...row.querySelectorAll('.tag-chip')].map((chip) => chip.dataset.tag);
  }

  function readThemes() {
    return [...document.querySelectorAll('#themeList .theme-card-item')].map((card) => {
      const stocks = [...card.querySelectorAll('.theme-stock-row')].map((row) => ({n: row.querySelector('.theme-stock-name').value, c: row.querySelector('.theme-stock-code').value, t: readRowTags(row)}));
      const tagInputs = [...card.querySelectorAll('.theme-tags input')];
      const tags = tagInputs.flatMap((input) => input.value.split(',').map((v) => v.trim()).filter(Boolean));
      return { name: card.querySelector('.theme-name').value, note: card.querySelector('.theme-note').value, stocks, tags };
    });
  }

  function readMoods() {
    return [...document.querySelectorAll('#moodList .mood-item')].map((row) => ({ text: row.querySelector('.mood-text').value, type: row.querySelector('.mood-type').value }));
  }

  function readHeats() {
    return [...document.querySelectorAll('#heatList .heat-item')].map((row) => ({ label: row.querySelector('.heat-label').value, value: Number(row.querySelector('.heat-value').value || 0), note: row.querySelector('.heat-note').value }));
  }

  function readTimeline() {
    return [...document.querySelectorAll('#timelineList .timeline-item')].map((row) => ({ time: row.querySelector('.timeline-time').value, note: row.querySelector('.timeline-note').value }));
  }

  function renderAll() {
    renderNode();
    renderChips('volTags', VOLUME_TAGS);
    renderChips('trendTags', TREND_TAGS);
    renderWatchlist();
    renderThemes();
    renderMoods();
    renderHeats();
    renderTimeline();
  }

  function renderNode() {
    const selected = selectedNodeValue();
    $('nodeGrid').innerHTML = NODE_OPTIONS.map((option) => `<div class="node ${option.key === selected ? 'active' : ''}" data-key="${option.key}"><strong>${esc(option.label)}</strong><small>${esc(option.key)}</small></div>`).join('');
    [...$('nodeGrid').querySelectorAll('.node')].forEach((node) => node.addEventListener('click', () => { state.db.settings.defaultNode = node.dataset.key; renderNode(); }));
  }

  function selectedNodeValue() {
    const current = currentRecordSafe();
    return current ? current.node : state.db.settings.defaultNode;
  }

  function currentRecordSafe() {
    return state.db.records.find((row) => row.date === state.date) || null;
  }

  function renderChips(id, tags) {
    const active = new Set(readChips(id));
    $(id).innerHTML = tags.map((tag) => `<span class="chip ${active.has(tag) ? 'on' : ''}" data-tag="${escapeAttr(tag)}">${esc(tag)}</span>`).join('');
    [...$(id).querySelectorAll('.chip')].forEach((chip) => chip.addEventListener('click', () => chip.classList.toggle('on')));
  }

  function stockInputs(row) {
    return {
      name: row.querySelector('.stock-name'),
      code: row.querySelector('.stock-code')
    };
  }

  function renderWatchlist() {
    const stocks = visibleWatchlist();
    $('watchList').innerHTML = stocks.map((stock, index) => watchRow(stock, index)).join('');
    bindStockRows($('watchList'));
  }

  function watchRow(stock, index) {
    return `
      <div class="stock-row">
        <div class="suggest-wrap">${stockFieldHtml('stock-name', stock.name, `观测标的名称 ${index + 1}`)}</div>
        <input class="stock-code" value="${escapeAttr(stock.code)}" placeholder="代码" />
        <div class="stock-tags">${tagEditorHtml(stock.tags)}</div>
        <button class="del" type="button" aria-label="删除标的">×</button>
      </div>`;
  }

  function stockFieldHtml(cls, value, placeholder) {
    return `<input class="${cls}" value="${escapeAttr(value)}" placeholder="${escapeAttr(placeholder)}" data-suggest="1" />`;
  }

  function bindStockRows(container) {
    [...container.querySelectorAll('.stock-row, .theme-stock-row')].forEach((row) => {
      row.querySelector('.del').addEventListener('click', () => row.remove());
      [...row.querySelectorAll('.tag-chip')].forEach((chip) => chip.addEventListener('click', () => chip.remove()));
      [...row.querySelectorAll('.tag-add')].forEach((btn) => btn.addEventListener('click', () => {
        const input = row.querySelector('.tag-input');
        const value = input.value.trim();
        if (!value) return;
        row.insertBefore(tagChipHtml(value), input);
        input.value = '';
      }));
    });
    bindSuggest(container);
  }

  function tagChipHtml(tag) {
    return `<span class="tag-chip chip" data-tag="${escapeAttr(tag)}">${esc(tag)}</span>`;
  }

  function tagEditorHtml(tags) {
    return `
      <div class="tag-editor">
        ${tags.map(tagChipHtml).join('')}
        <input class="tag-input" placeholder="标签，逗号分隔" />
        <button class="tag-add mini" type="button">加标签</button>
      </div>`;
  }

  function renderThemes() {
    const themes = (state.db.themes || []).filter(themeVisible).map((theme) => ({
      ...theme,
      stocks: visibleThemeStocks(theme)
    }));
    $('themeList').innerHTML = themes.map((theme, index) => themeCard(theme, index)).join('');
    bindStockRows($('themeList'));
  }

  function themeCard(theme, index) {
    const stockRows = (theme.stocks || []).map((stock, stockIndex) => themeStockRow(stock, stockIndex)).join('');
    return `
      <article class="theme-card-item">
        <div class="theme-head">
          <div class="theme-name-wrap">
            <input class="theme-name" value="${escapeAttr(theme.name || '')}" placeholder="题材名称" />
            <input class="theme-note" value="${escapeAttr(theme.note || '')}" placeholder="题材定位 / 催化 / 反馈" />
          </div>
          <button class="del" type="button" aria-label="删除题材">×</button>
        </div>
        <div class="theme-stocks">${stockRows}</div>
        <div class="theme-tags">${(theme.tags || []).map((tag) => `<span class="chip">${esc(tag)}</span>`).join('')}</div>
        <button class="mini add-stock" type="button">+ 加标的</button>
      </article>`;
  }

  function themeStockRow(stock) {
    return `
      <div class="theme-stock-row">
        <div class="suggest-wrap">${stockFieldHtml('theme-stock-name', stock.name, '个股名称')}</div>
        <input class="theme-stock-code" value="${escapeAttr(stock.code)}" placeholder="代码" />
        <div class="stock-tags">${tagEditorHtml(stock.tags)}</div>
        <button class="del" type="button" aria-label="删除个股">×</button>
      </div>`;
  }

  function renderMoods() {
    const moods = (state.db.moods || []).filter((mood) => !state.moodFilter || mood.type === state.moodFilter);
    $('moodList').innerHTML = moods.map((mood, index) => `
      <div class="mood-item">
        <input class="mood-text" value="${escapeAttr(mood.text)}" placeholder="情绪词" />
        <select class="mood-type"><option value="positive" ${mood.type === 'positive' ? 'selected' : ''}>偏多</option><option value="neutral" ${mood.type === 'neutral' ? 'selected' : ''}>中性</option><option value="negative" ${mood.type === 'negative' ? 'selected' : ''}>偏空</option></select>
        <button class="del" type="button" aria-label="删除情绪词">×</button>
      </div>`).join('');
  }

  function renderHeats() {
    const heats = state.db.heats || [];
    $('heatList').innerHTML = heats.map((heat, index) => `
      <div class="heat-item">
        <span>${index + 1}</span>
        <input class="heat-label" value="${escapeAttr(heat.label)}" placeholder="题材 / 个股" />
        <input class="heat-note" value="${escapeAttr(heat.note || '')}" placeholder="反馈备注" />
        <input class="heat-value" type="number" min="0" max="100" value="${heat.value}" />
        <button class="del" type="button" aria-label="删除热度">×</button>
      </div>`).join('');
  }

  function renderTimeline() {
    const rows = state.db.timeline || [];
    $('timelineList').innerHTML = rows.map((row, index) => `
      <div class="timeline-item">
        <input class="timeline-time" value="${escapeAttr(row.time)}" placeholder="时间" />
        <input class="timeline-note" value="${escapeAttr(row.note)}" placeholder="事件 / 题材反馈" />
        <button class="del" type="button" aria-label="删除时间线节点">×</button>
      </div>`).join('');
  }

  function notify(message) {
    const box = document.createElement('div');
    box.className = 'hint';
    box.textContent = message;
    document.querySelector('.top-actions').after(box);
  }

  function bindEvents() {
    $('prevDay').addEventListener('click', () => shiftDate(-1));
    $('nextDay').addEventListener('click', () => shiftDate(1));
    $('todayBtn').addEventListener('click', () => { state.date = todayString(); $('dateInput').value = state.date; renderAll(); });
    $('dateInput').addEventListener('change', () => { state.date = $('dateInput').value || state.date; renderAll(); });
    $('searchInput').addEventListener('input', () => { state.keyword = $('searchInput').value; renderWatchlist(); renderThemes(); });
    $('moodFilter').addEventListener('change', () => { state.moodFilter = $('moodFilter').value; renderMoods(); });
    $('saveBtn').addEventListener('click', saveCurrent);
    $('resetBtn').addEventListener('click', resetSeed);
    $('addWatch').addEventListener('click', () => { state.db.watchlist.push(normalizeStock({})); renderWatchlist(); });
    $('addTheme').addEventListener('click', () => { state.db.themes.push({ name: '', note: '', stocks: [], tags: [] }); renderThemes(); });
    $('moodForm').addEventListener('submit', (event) => { event.preventDefault(); const input = $('moodText'); if (!input.value.trim()) return; state.db.moods.push({ text: input.value.trim(), type: $('moodType').value }); input.value = ''; renderMoods(); });

    [...document.querySelectorAll('.add-stock')].forEach((btn) => btn.addEventListener('click', () => { const card = btn.closest('.theme-card-item'); const stock = normalizeStock({}); card.querySelector('.theme-stocks').appendChild(themeStockRow(stock)); bindStockRows(card); }));
  }

  function resetSeed() {
    if (!confirm('确认恢复内置示例复盘数据？当前浏览器已修改内容会被清除。')) return;
    localStorage.removeItem(STORAGE_KEY);
    readDb();
    renderAll();
  }

  function shiftDate(offset) {
    const d = new Date(`${state.date}T00:00:00`);
    d.setDate(d.getDate() + offset);
    state.date = d.toISOString().slice(0, 10);
    $('dateInput').value = state.date;
    renderAll();
  }

  /* Local A-share suggestion list. */
  const stockIndex = (window.STOCK_LIST || []).map(([code, name, market, pinyin]) => ({ code, name, market, pinyin }));

  function bindSuggest(container) {
    [...container.querySelectorAll('input[data-suggest="1"]')].forEach((input) => {
      if (input.dataset.suggestBound === '1') return;
      input.dataset.suggestBound = '1';
      const list = document.createElement('div');
      list.className = 'suggest-list';
      input.after(list);
      input.addEventListener('input', () => renderSuggest(input, list));
      input.addEventListener('focus', () => renderSuggest(input, list));
      input.addEventListener('keydown', (event) => handleSuggestKey(event, input, list));
      list.addEventListener('mousedown', (event) => {
        const item = event.target.closest('.suggest-item');
        if (!item) return;
        chooseSuggest(input, list, item);
      });
    });
  }

  function renderSuggest(input, list) {
    const q = input.value.trim().toLowerCase();
    const matches = q ? stockIndex.filter((stock) => matchesStock(stock, q)).slice(0, 8) : [];
    list.innerHTML = matches.map((stock, index) => `
      <div class="suggest-item ${index === 0 ? 'active' : ''}" data-code="${escapeAttr(stock.code)}" data-name="${escapeAttr(stock.name)}">
        <span class="suggest-name">${esc(stock.name)}</span>
        <span class="suggest-code">${esc(stock.code)}</span>
        <span class="suggest-market">${esc(stock.market)}</span>
      </div>`).join('');
    list.classList.toggle('show', matches.length > 0);
  }

  function matchesStock(stock, q) {
    return [stock.code, stock.name, stock.pinyin, stock.market].some((field) => String(field || '').toLowerCase().includes(q));
  }

  function handleSuggestKey(event, input, list) {
    const items = [...list.querySelectorAll('.suggest-item')];
    if (!items.length) return;
    const active = list.querySelector('.suggest-item.active');
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveSuggest(items, active, 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveSuggest(items, active, -1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (active) chooseSuggest(input, list, active);
    } else if (event.key === 'Escape') {
      list.classList.remove('show');
    }
  }

  function moveSuggest(items, active, step) {
    const current = active ? items.indexOf(active) : -1;
    const next = Math.max(0, Math.min(items.length - 1, current + step));
    items.forEach((item) => item.classList.remove('active'));
    items[next].classList.add('active');
  }

  function chooseSuggest(input, list, item) {
    const code = item.dataset.code;
    const name = item.dataset.name;
    const codeInput = input.closest('.stock-row, .theme-stock-row').querySelector('.stock-code, .theme-stock-code');
    input.value = name;
    if (codeInput) codeInput.value = code;
    list.classList.remove('show');
    input.blur();
  }

  function init() {
    readDb();
    if (!state.db) {
      state.db = window.SEED_DB || { records: [], settings: {} };
      writeDb();
    }
    $('dateInput').value = state.date;
    bindEvents();
    renderAll();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
