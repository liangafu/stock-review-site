/* 前端交互：日期复盘、题材卡片、个股标签、情绪词、热度与时间线 */
(function (global) {
  "use strict";

  const $ = selector => document.querySelector(selector);

  const NODES = [
    { value: "退潮", hint: "防守 · 观望为主" },
    { value: "拐点", hint: "转向 · 轻仓试错" },
    { value: "主升", hint: "进攻 · 积极做多" },
    { value: "分歧", hint: "博弈 · 控制仓位" }
  ];
  const VOL_OPTIONS = ["缩量", "放量"];
  const TREND_OPTIONS = ["低开高走", "V型", "高开低走", "冲高回落"];
  const MOOD_LABELS = { positive: "偏多", neutral: "中性", negative: "偏空" };

  const state = {
    date: "",
    day: null,
    keyword: "",
    mood: "",
    tags: (global.SEED_DATA && global.SEED_DATA.tags) || []
  };

  let tempId = -1;

  function esc(value) {
    if (value === null || value === undefined) return "";
    return String(value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function pad(number) { return String(number).padStart(2, "0"); }

  function dateString(date) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function shiftDate(date, days) {
    const next = new Date(date + "T00:00:00");
    next.setDate(next.getDate() + days);
    return dateString(next);
  }

  function showMessage(text, type) {
    const box = $("#msg");
    box.textContent = text;
    box.className = "msg show " + (type || "ok");
    clearTimeout(showMessage.timer);
    showMessage.timer = setTimeout(() => box.classList.remove("show"), 1800);
  }

  function normalizeStock(stock) {
    return {
      id: stock && stock.id ? Number(stock.id) : tempId--,
      name: String((stock && stock.name) || "").trim(),
      code: String((stock && stock.code) || "").trim(),
      tags: Array.isArray(stock && stock.tags) ? stock.tags.map(String) : []
    };
  }

  function normalizeTheme(theme) {
    return {
      id: theme && theme.id ? Number(theme.id) : tempId--,
      name: String((theme && theme.name) || "").trim(),
      stance: String((theme && theme.stance) || "").trim(),
      description: String((theme && theme.description) || "").trim(),
      stocks: Array.isArray(theme && theme.stocks) ? theme.stocks.map(normalizeStock) : []
    };
  }

  function currentDay() {
    return state.day;
  }

  function persistDay() {
    AppDB.saveDay(state.day);
  }

  function matchesKeyword(text) {
    const keyword = state.keyword.trim().toLowerCase();
    return !keyword || String(text || "").toLowerCase().includes(keyword);
  }

  /* ---------- 日期 ---------- */
  function loadDay(date) {
    state.date = date;
    state.day = AppDB.getDay(date);
    $("#dateInput").value = date;
    renderAll();
  }

  function goDay(days) {
    loadDay(shiftDate(state.date, days));
  }

  /* ---------- 周期节点与大盘标签 ---------- */
  function renderNodes() {
    const box = $("#nodeGrid");
    box.innerHTML = "";
    NODES.forEach(node => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "node-btn" + (state.day.node === node.value ? " active" : "");
      button.innerHTML = `<b>${esc(node.value)}</b><small>${esc(node.hint)}</small>`;
      button.addEventListener("click", () => {
        state.day.node = state.day.node === node.value ? "" : node.value;
        persistDay();
        renderNodes();
        renderTimeline();
      });
      box.appendChild(button);
    });
  }

  function renderTagGroup(containerId, options, selected, onToggle) {
    const box = $(containerId);
    box.innerHTML = "";
    options.forEach(option => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "chip" + (selected.includes(option) ? " active" : "");
      chip.textContent = option;
      chip.addEventListener("click", () => {
        const index = selected.indexOf(option);
        if (index >= 0) selected.splice(index, 1);
        else selected.push(option);
        onToggle();
      });
      box.appendChild(chip);
    });
  }

  function renderMarketTags() {
    renderTagGroup("#volTags", VOL_OPTIONS, state.day.vol, () => { persistDay(); renderMarketTags(); });
    renderTagGroup("#trendTags", TREND_OPTIONS, state.day.trend, () => { persistDay(); renderMarketTags(); });
  }

  /* ---------- 标签 ---------- */
  function bindTagBox(box, stock, onChange) {
    box.innerHTML = "";
    stock.tags.forEach(tag => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "tag-chip active";
      chip.textContent = tag + " ×";
      chip.addEventListener("click", () => {
        stock.tags = stock.tags.filter(item => item !== tag);
        onChange();
      });
      box.appendChild(chip);
    });

    const add = document.createElement("button");
    add.type = "button";
    add.className = "tag-chip add";
    add.textContent = "+ 标签";
    add.addEventListener("click", () => {
      const tag = prompt("输入标签名，如：龙头 / 一字 / 2b").trim();
      if (!tag) return;
      if (!state.tags.includes(tag)) state.tags.push(tag);
      if (!stock.tags.includes(tag)) stock.tags.push(tag);
      onChange();
    });
    box.appendChild(add);
  }

  /* ---------- 个股代码候选下拉（本地代码表，无外网依赖） ---------- */
  const STOCK_PART_COUNT = 64;
  let suggestMenu = null;
  let stockList = [];
  let stockListReady = false;

  async function loadStockList() {
    if (stockListReady) return;
    const parts = await Promise.all(
      Array.from({ length: STOCK_PART_COUNT }, async (_, index) => {
        const url = `data/stock-cnp-${String(index + 1).padStart(2, "0")}.json`;
        try {
          const response = await fetch(url);
          if (!response.ok) return [];
          const text = await response.text();
          try {
            return JSON.parse(text);
          } catch (_) {
            // 兼容个别分片末尾括号缺失的情况
            try { return JSON.parse(text + "]"); } catch (_) { return []; }
          }
        } catch (_) {
          return [];
        }
      })
    );
    stockList = parts.flat();
    stockListReady = true;
  }

  function marketFromCode(code) {
    if (/^(6|9)/.test(code)) return "sh";
    if (/^(8|4)/.test(code)) return "bj";
    return "sz";
  }

  function ensureSuggestMenu() {
    if (suggestMenu) return suggestMenu;
    suggestMenu = document.createElement("div");
    suggestMenu.className = "suggest-menu";
    suggestMenu.hidden = true;
    document.body.appendChild(suggestMenu);
    return suggestMenu;
  }

  function hideSuggest() {
    if (suggestMenu) suggestMenu.hidden = true;
  }

  function positionSuggest(input) {
    const rect = input.getBoundingClientRect();
    const menu = ensureSuggestMenu();
    menu.style.left = rect.left + "px";
    menu.style.top = (rect.bottom + 4) + "px";
    menu.style.width = rect.width + "px";
  }

  function queryStocks(q) {
    q = q.trim().toLowerCase();
    if (!q || !stockList.length) return [];
    const hits = [];
    for (const s of stockList) {
      const code = s[0], name = s[1], py = s[2] || "";
      if (name.toLowerCase().includes(q) || code.includes(q) || (py && py.includes(q))) {
        hits.push(s);
        if (hits.length >= 8) break;
      }
    }
    return hits;
  }

  function showSuggest(input, codeInput, stock, persistFn) {
    const hits = queryStocks(input.value);
    const menu = ensureSuggestMenu();
    if (!hits.length) { hideSuggest(); return; }
    menu.innerHTML = "";
    hits.forEach(s => {
      const [code, name, py] = s;
      const mkt = marketFromCode(code);
      const item = document.createElement("button");
      item.type = "button";
      item.className = "suggest-item";
      item.innerHTML = `<span class="sg-name">${esc(name)}</span><span class="sg-code">${esc(code)}</span><span class="sg-mkt">${esc(mkt || "")}</span>`;
      item.addEventListener("mousedown", e => {
        e.preventDefault();
        stock.name = name;
        stock.code = code;
        input.value = name;
        codeInput.value = code;
        hideSuggest();
        persistFn && persistFn();
      });
      menu.appendChild(item);
    });
    positionSuggest(input);
    menu.hidden = false;
  }

  function attachStockSuggest(nameInput, codeInput, stock, persistFn) {
    nameInput.addEventListener("input", () => showSuggest(nameInput, codeInput, stock, persistFn));
    nameInput.addEventListener("focus", () => showSuggest(nameInput, codeInput, stock, persistFn));
    nameInput.addEventListener("blur", () => setTimeout(hideSuggest, 150));
    nameInput.addEventListener("keydown", e => {
      if (e.key === "Escape") hideSuggest();
    });
  }

  window.addEventListener("scroll", hideSuggest, true);

  /* ---------- 观测标的 ---------- */
  function visibleWatchlist() {
    return state.day.watchlist.filter(stock => matchesKeyword(stock.name) || matchesKeyword(stock.code));
  }

  function renderWatchlist() {
    const box = $("#watchList");
    box.innerHTML = "";
    const rows = visibleWatchlist();
    if (!rows.length) {
      box.innerHTML = `<div class="empty">暂无观测标的，点击「+ 添加」录入；代码可留空，待核实后补充。</div>`;
      return;
    }

    rows.forEach(stock => {
      const row = document.createElement("div");
      row.className = "stock-row";

      const nameInput = document.createElement("input");
      nameInput.placeholder = "个股名称";
      nameInput.value = stock.name;
      nameInput.addEventListener("input", () => { stock.name = nameInput.value; });
      nameInput.addEventListener("blur", persistDay);

      const codeInput = document.createElement("input");
      codeInput.className = "code";
      codeInput.placeholder = "代码";
      codeInput.value = stock.code;
      codeInput.addEventListener("input", () => { stock.code = codeInput.value; });
      codeInput.addEventListener("blur", persistDay);
      attachStockSuggest(nameInput, codeInput, stock, persistDay);

      const tagBox = document.createElement("div");
      tagBox.className = "tag-box";
      bindTagBox(tagBox, stock, () => { persistDay(); renderWatchlist(); });

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "row-del";
      remove.textContent = "×";
      remove.addEventListener("click", () => {
        state.day.watchlist = state.day.watchlist.filter(item => item.id !== stock.id);
        persistDay();
        renderWatchlist();
      });

      row.append(nameInput, codeInput, tagBox, remove);
      box.appendChild(row);
    });
  }

  /* ---------- 题材与个股 ---------- */
  function themeVisible(theme) {
    if (matchesKeyword(theme.name)) return true;
    return theme.stocks.some(stock => matchesKeyword(stock.name) || matchesKeyword(stock.code));
  }

  function visibleThemeStocks(theme) {
    return theme.stocks.filter(stock => matchesKeyword(stock.name) || matchesKeyword(stock.code));
  }

  function renderThemes() {
    const box = $("#themeList");
    box.innerHTML = "";
    const themes = state.day.themes.filter(themeVisible);

    if (!themes.length) {
      box.innerHTML = `<div class="empty">没有匹配题材。点击「+ 题材」新建方向，再为它挂载个股。</div>`;
      return;
    }

    themes.forEach(theme => {
      const card = document.createElement("article");
      card.className = "theme-card-item";

      const header = document.createElement("div");
      header.className = "theme-head";
      const nameInput = document.createElement("input");
      nameInput.className = "theme-name";
      nameInput.placeholder = "题材名称";
      nameInput.value = theme.name;
      nameInput.addEventListener("input", () => { theme.name = nameInput.value; });
      nameInput.addEventListener("blur", persistDay);

      const stanceInput = document.createElement("input");
      stanceInput.className = "theme-stance";
      stanceInput.placeholder = "定位，如：主线 / 反弹 / 高位";
      stanceInput.value = theme.stance || "";
      stanceInput.addEventListener("input", () => { theme.stance = stanceInput.value; });
      stanceInput.addEventListener("blur", persistDay);

      const removeTheme = document.createElement("button");
      removeTheme.type = "button";
      removeTheme.className = "row-del";
      removeTheme.textContent = "×";
      removeTheme.addEventListener("click", () => {
        state.day.themes = state.day.themes.filter(item => item.id !== theme.id);
        persistDay();
        renderThemes();
      });
      header.append(nameInput, stanceInput, removeTheme);

      const descInput = document.createElement("textarea");
      descInput.className = "theme-desc";
      descInput.placeholder = "题材说明、入选理由（可选）";
      descInput.value = theme.description || "";
      descInput.addEventListener("input", () => { theme.description = descInput.value; });
      descInput.addEventListener("blur", persistDay);

      const stockBox = document.createElement("div");
      stockBox.className = "theme-stocks";
      visibleThemeStocks(theme).forEach(stock => {
        const row = document.createElement("div");
        row.className = "stock-row";

        const nameInput = document.createElement("input");
        nameInput.placeholder = "个股名称";
        nameInput.value = stock.name;
        nameInput.addEventListener("input", () => { stock.name = nameInput.value; });
        nameInput.addEventListener("blur", persistDay);

        const codeInput = document.createElement("input");
        codeInput.className = "code";
        codeInput.placeholder = "代码";
        codeInput.value = stock.code;
        codeInput.addEventListener("input", () => { stock.code = codeInput.value; });
        codeInput.addEventListener("blur", persistDay);
        attachStockSuggest(nameInput, codeInput, stock, persistDay);

        const tagBox = document.createElement("div");
        tagBox.className = "tag-box";
        bindTagBox(tagBox, stock, () => { persistDay(); renderThemes(); });

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "row-del";
        remove.textContent = "×";
        remove.addEventListener("click", () => {
          theme.stocks = theme.stocks.filter(item => item.id !== stock.id);
          persistDay();
          renderThemes();
        });

        row.append(nameInput, codeInput, tagBox, remove);
        stockBox.appendChild(row);
      });

      const addStock = document.createElement("button");
      addStock.type = "button";
      addStock.className = "mini";
      addStock.textContent = "+ 加标的";
      addStock.addEventListener("click", () => {
        theme.stocks.push(normalizeStock({}));
        persistDay();
        renderThemes();
      });

      card.append(header, descInput, stockBox, addStock);
      box.appendChild(card);
    });
  }

  /* ---------- 情绪词 ---------- */
  function renderSentiment() {
    const box = $("#sentimentList");
    box.innerHTML = "";
    const words = AppDB.listSentiment(state.mood || null);
    if (!words.length) {
      box.innerHTML = `<div class="empty">暂无情绪词。可添加周期、分歧、退潮、龙头等复盘关键词。</div>`;
      return;
    }

    words.forEach(word => {
      const row = document.createElement("div");
      row.className = "sentiment-row";
      row.innerHTML = `
        <div class="sentiment-main">
          <span class="sentiment-word">${esc(word.word)}</span>
          <span class="mood-badge mood-${esc(word.mood)}">${esc(MOOD_LABELS[word.mood] || word.mood)}</span>
        </div>
        <p class="sentiment-context">${esc(word.context || "—")}</p>`;

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "row-del";
      remove.textContent = "×";
      remove.addEventListener("click", () => {
        AppDB.removeSentiment(word.id);
        renderSentiment();
      });
      row.appendChild(remove);
      box.appendChild(row);
    });
  }

  /* ---------- 热度排行 ---------- */
  function renderHeat() {
    const box = $("#heatList");
    const rows = AppDB.heatRank(10);
    if (!rows.length) {
      box.innerHTML = `<div class="empty">保存个股后，这里会自动统计近期出现频次。</div>`;
      return;
    }
    const max = Math.max(...rows.map(row => row.count), 1);
    box.innerHTML = rows.map((row, index) => `
      <div class="heat-row">
        <span class="rank rk${index + 1}">${index + 1}</span>
        <div class="heat-body">
          <div class="heat-title">
            <strong>${esc(row.name)}</strong>
            <span>${esc(row.code || "代码待补")}</span>
          </div>
          <div class="heat-bar"><i style="width:${Math.round(row.count / max * 100)}%"></i></div>
        </div>
        <span class="heat-count">${row.count}</span>
      </div>`).join("");
  }

  /* ---------- 时间线 ---------- */
  function renderTimeline() {
    const box = $("#timeline");
    box.innerHTML = "";
    const saved = {};
    AppDB.listDays().forEach(day => { saved[day.date] = day; });

    const latest = Object.keys(saved).sort().pop() || state.date;
    const end = latest > state.date ? latest : state.date;
    for (let offset = 29; offset >= 0; offset--) {
      const date = shiftDate(end, -offset);
      const day = saved[date];
      const block = document.createElement("button");
      block.type = "button";
      block.className = "timeline-item" + (day ? " has-record" : "") + (day && day.node ? " node-" + esc(day.node) : "");
      block.innerHTML = `<span class="tl-date">${esc(date.slice(5))}</span><span class="tl-node">${esc(day && day.node ? day.node : "未记录")}</span>`;
      block.addEventListener("click", () => loadDay(date));
      box.appendChild(block);
    }
  }

  function renderAll() {
    $("#noteInput").value = state.day.note || "";
    renderNodes();
    renderMarketTags();
    renderWatchlist();
    renderThemes();
    renderSentiment();
    renderHeat();
    renderTimeline();
  }

  /* ---------- 事件绑定 ---------- */
  function bindStaticEvents() {
    $("#prevDay").addEventListener("click", () => goDay(-1));
    $("#nextDay").addEventListener("click", () => goDay(1));
    $("#todayBtn").addEventListener("click", () => loadDay(dateString(new Date())));
    $("#dateInput").addEventListener("change", event => {
      if (event.target.value) loadDay(event.target.value);
    });

    $("#searchInput").addEventListener("input", event => {
      state.keyword = event.target.value;
      renderWatchlist();
      renderThemes();
    });

    $("#moodFilter").addEventListener("change", event => {
      state.mood = event.target.value;
      renderSentiment();
    });

    $("#noteInput").addEventListener("input", event => {
      state.day.note = event.target.value;
    });

    $("#addWatch").addEventListener("click", () => {
      state.day.watchlist.push(normalizeStock({}));
      persistDay();
      renderWatchlist();
    });

    $("#addTheme").addEventListener("click", () => {
      state.day.themes.push(normalizeTheme({}));
      persistDay();
      renderThemes();
    });

    $("#saveBtn").addEventListener("click", () => {
      state.day.watchlist = state.day.watchlist.map(normalizeStock).filter(stock => stock.name);
      state.day.themes = state.day.themes
        .map(normalizeTheme)
        .map(theme => ({ ...theme, stocks: theme.stocks.filter(stock => stock.name) }))
        .filter(theme => theme.name);
      persistDay();
      renderAll();
      showMessage("复盘已保存到浏览器内 SQLite");
    });

    $("#resetBtn").addEventListener("click", () => {
      if (!confirm("确定恢复为种子数据？当前浏览器内的手动录入将被清空。")) return;
      AppDB.resetToSeed();
      loadDay(dateString(new Date()));
      showMessage("已恢复种子数据");
    });

    $("#sentimentForm").addEventListener("submit", event => {
      event.preventDefault();
      const form = new FormData(event.target);
      const mood = form.get("mood");
      AppDB.addSentiment({
        dayDate: state.date,
        word: String(form.get("word") || "").trim(),
        mood,
        moodLabel: MOOD_LABELS[mood] || mood,
        context: String(form.get("context") || "").trim()
      });
      event.target.reset();
      renderSentiment();
    });
  }

  async function main() {
    try {
      await AppDB.init();
    } catch (error) {
      document.body.innerHTML = `<div class="container fallback-error">数据库初始化失败：${esc(error.message)}<br/>请通过 HTTP 服务或 GitHub Pages 访问，避免 file:// 下 WASM 受限。</div>`;
      return;
    }

    state.date = dateString(new Date());
    bindStaticEvents();
    loadDay(state.date);
    loadStockList();
  }

  global.addEventListener("DOMContentLoaded", main);
})(window);
