/* 前端交互层：渲染概览、题材、个股、情绪，处理筛选与表单录入交互 */
(function (global) {
  "use strict";

  const $ = function (sel) { return document.querySelector(sel); };

  const state = {
    themeFilter: "",
    stockThemeFilter: "",
    moodFilter: ""
  };

  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function moodBadge(mood, label) {
    return `<span class="mood-badge mood-${esc(mood)}">${esc(label || mood)}</span>`;
  }

  function renderOverview() {
    const review = AppDB.getReview();
    const themes = AppDB.listThemes();
    const stocks = AppDB.listStocks();
    const sentiments = AppDB.listSentiment();

    const counts = { positive: 0, neutral: 0, negative: 0 };
    sentiments.forEach(function (s) { counts[s.mood] = (counts[s.mood] || 0) + 1; });

    $("#statsGrid").innerHTML = `
      <div class="stat"><div class="num">${themes.length}</div><div class="label">题材方向</div></div>
      <div class="stat"><div class="num">${stocks.length}</div><div class="label">记录个股</div></div>
      <div class="stat"><div class="num">${sentiments.length}</div><div class="label">情绪词语</div></div>
      <div class="stat"><div class="num">${counts.positive} / ${counts.negative}</div><div class="label">偏多 / 偏空</div></div>
    `;

    if (review) {
      $("#reviewBox").innerHTML = `
        <div class="market-view">${esc(review.market_view || "当日市场状态")}</div>
        <p class="review-summary">${esc(review.summary || "")}</p>
        <p class="meta-note">复盘日期：${esc(review.record_date || "-")}${review.record_date_note ? "（" + esc(review.record_date_note) + "）" : ""}</p>
        <p class="meta-note">原文定位：${esc(review.source_ref || "-")}</p>
      `;
    } else {
      $("#reviewBox").innerHTML = `<div class="empty-state">暂无当日复盘记录。</div>`;
    }

    $("#sentimentOverview").innerHTML = `
      <div class="theme-list">
        <div class="sentiment-item">${moodBadge("positive", "偏多")} <strong>${counts.positive}</strong> 个情绪词</div>
        <div class="sentiment-item">${moodBadge("neutral", "中性")} <strong>${counts.neutral}</strong> 个情绪词</div>
        <div class="sentiment-item">${moodBadge("negative", "偏空")} <strong>${counts.negative}</strong> 个情绪词</div>
      </div>
    `;
  }

  function renderThemes() {
    const themes = AppDB.listThemes();
    const filtered = state.themeFilter
      ? themes.filter(function (t) { return String(t.id) === state.themeFilter; })
      : themes;

    const list = $("#themeList");
    if (!filtered.length) {
      list.innerHTML = `<div class="empty-state">暂无题材记录，可在「录入」页新增题材。</div>`;
      return;
    }

    list.innerHTML = filtered.map(function (t) {
      const stockCount = AppDB.themeStockCount(t.id);
      return `
        <div class="theme-item" data-theme-id="${t.id}">
          <div>
            <span class="theme-name">${esc(t.name)}</span>
            <span class="stance">${esc(t.stance || "未标注")}</span>
          </div>
          <p class="desc">${esc(t.description || "暂无说明")}</p>
          <div class="foot">
            <span>关联个股：${stockCount} 只</span>
            <span>${esc(t.source_ref || "")}</span>
          </div>
        </div>`;
    }).join("");

    list.querySelectorAll(".theme-item").forEach(function (el) {
      el.addEventListener("click", function () {
        state.stockThemeFilter = el.dataset.themeId;
        $("#stockThemeFilter").value = el.dataset.themeId;
        switchView("stocks");
      });
    });
  }

  function fillThemeSelects() {
    const themes = AppDB.listThemes();
    const options = themes.map(function (t) {
      return `<option value="${t.id}">${esc(t.name)}</option>`;
    }).join("");
    $("#themeFilter").innerHTML = `<option value="">全部题材</option>` + options;
    $("#stockThemeFilter").innerHTML = `<option value="">全部题材</option>` + options;
    $("#stockThemeSelect").innerHTML = `<option value="">（不归属题材）</option>` + options;
    $("#themeFilter").value = state.themeFilter;
    $("#stockThemeFilter").value = state.stockThemeFilter;
  }

  function renderStocks() {
    const stocks = AppDB.listStocks(state.stockThemeFilter || null);
    const box = $("#stockBox");

    if (!stocks.length) {
      box.innerHTML = `<div class="empty-state">暂无个股记录。转写稿中未出现明确个股名称与代码，可在「录入」页手动添加；未核实个股请留空代码并标记未核实。</div>`;
      return;
    }

    const themeNameById = {};
    AppDB.listThemes().forEach(function (t) { themeNameById[t.id] = t.name; });

    box.innerHTML = `
      <table class="stock-table">
        <thead>
          <tr><th>名称</th><th>代码</th><th>归属题材</th><th>核实状态</th><th>备注</th></tr>
        </thead>
        <tbody>
          ${stocks.map(function (s) {
            return `<tr>
              <td><strong>${esc(s.name)}</strong></td>
              <td>${esc(s.code || "—")}</td>
              <td>${esc(themeNameById[themeIdOfStock(s.id)] || "—")}</td>
              <td><span class="verified-tag">${s.verified ? "已核实" : "未核实"}</span></td>
              <td>${esc(s.note || "—")}</td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>`;
  }

  function themeIdOfStock(stockId) {
    const row = AppDB._queryOne(
      "SELECT theme_id FROM theme_stock WHERE stock_id = ? LIMIT 1;", [stockId]
    );
    return row ? row.theme_id : null;
  }

  function renderSentiment() {
    const items = AppDB.listSentiment(state.moodFilter || null);
    const list = $("#sentimentList");
    if (!items.length) {
      list.innerHTML = `<div class="empty-state">暂无该分类下的情绪词。</div>`;
      return;
    }
    list.innerHTML = items.map(function (w) {
      return `
        <div class="sentiment-item">
          <div><span class="word">${esc(w.word)}</span> ${moodBadge(w.mood, w.mood_label)}</div>
          <p class="context">${esc(w.context || "")}</p>
          <p class="meta-note">原文定位：${esc(w.source_ref || "")}</p>
        </div>`;
    }).join("");
  }

  function switchView(name) {
    document.querySelectorAll("nav.tabs button").forEach(function (b) {
      b.classList.toggle("active", b.dataset.view === name);
    });
    document.querySelectorAll("section.view").forEach(function (v) {
      v.classList.toggle("active", v.id === "view-" + name);
    });
    renderAll();
  }

  function renderAll() {
    fillThemeSelects();
    renderOverview();
    renderThemes();
    renderStocks();
    renderSentiment();
  }

  function bindForms() {
    $("#themeForm").addEventListener("submit", function (e) {
      e.preventDefault();
      const fd = new FormData(e.target);
      AppDB.addTheme({
        name: fd.get("name"), stance: fd.get("stance"), description: fd.get("description")
      });
      e.target.reset();
      renderAll();
      alert("题材已保存（仅存入浏览器本地数据库）。");
    });

    $("#stockForm").addEventListener("submit", function (e) {
      e.preventDefault();
      const fd = new FormData(e.target);
      AppDB.addStock({
        name: fd.get("name"),
        code: fd.get("code"),
        themeId: fd.get("themeId") || null,
        verified: fd.get("verified") === "1",
        note: fd.get("note")
      });
      e.target.reset();
      renderAll();
      alert("个股已保存（仅存入浏览器本地数据库）。");
    });

    $("#sentimentForm").addEventListener("submit", function (e) {
      e.preventDefault();
      const fd = new FormData(e.target);
      const mood = fd.get("mood");
      const labelMap = { positive: "偏多", neutral: "中性", negative: "偏空" };
      AppDB.addSentiment({
        word: fd.get("word"), mood: mood, moodLabel: labelMap[mood] || mood, context: fd.get("context")
      });
      e.target.reset();
      renderAll();
      alert("情绪词已保存（仅存入浏览器本地数据库）。");
    });

    $("#resetBtn").addEventListener("click", function () {
      if (confirm("确定恢复为种子数据？当前浏览器内的手动录入将被清空。")) {
        AppDB.resetToSeed();
        renderAll();
        alert("已恢复种子数据。");
      }
    });
  }

  function bindFilters() {
    $("#themeFilter").addEventListener("change", function () {
      state.themeFilter = this.value; renderThemes();
    });
    $("#stockThemeFilter").addEventListener("change", function () {
      state.stockThemeFilter = this.value; renderStocks();
    });
    $("#moodFilter").addEventListener("change", function () {
      state.moodFilter = this.value; renderSentiment();
    });
  }

  function bindTabs() {
    document.querySelectorAll("nav.tabs button").forEach(function (b) {
      b.addEventListener("click", function () { switchView(b.dataset.view); });
    });
  }

  async function main() {
    try {
      await AppDB.init();
    } catch (err) {
      document.body.innerHTML = `<div class="container" style="padding:40px;color:#d1495b;">数据库初始化失败：${esc(err.message)}<br/>请通过本地 HTTP 服务或 GitHub Pages 访问，避免 file:// 下 WASM 受限。</div>`;
      return;
    }
    bindTabs();
    bindFilters();
    bindForms();
    renderAll();
  }

  global.addEventListener("DOMContentLoaded", main);
})(window);
