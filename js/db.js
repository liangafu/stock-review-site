/*
 * 数据库层：SQL.js（WASM SQLite，浏览器内运行）+ localStorage 持久化
 * 架构说明：GitHub Pages 为纯静态托管，无法运行后端进程或读写服务端 SQLite 文件。
 * 本模块在浏览器内初始化 SQLite 数据库，首次启动从 data/seed.js 载入种子数据；
 * 任何增删改后将数据库导出为字节数组（base64）存入 localStorage，再次打开优先恢复。
 */
(function (global) {
  "use strict";

  const STORAGE_KEY = "stock_review_db_v1";
  const SQLJS_VERSION = "1.10.2";
  const SQLJS_CDN = "https://cdnjs.cloudflare.com/ajax/libs/sql.js/" + SQLJS_VERSION;

  let db = null;
  let SQL = null;

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      const existing = document.querySelector('script[src="' + src + '"]');
      if (existing && existing.dataset.loaded === "1") { resolve(); return; }
      const s = document.createElement("script");
      s.src = src;
      s.onload = function () { s.dataset.loaded = "1"; resolve(); };
      s.onerror = function () { reject(new Error("脚本加载失败: " + src)); };
      document.head.appendChild(s);
    });
  }

  function base64ToUint8Array(b64) {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function uint8ArrayToBase64(bytes) {
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function saveToLocal() {
    if (!db) return;
    const bytes = db.export();
    localStorage.setItem(STORAGE_KEY, uint8ArrayToBase64(bytes));
  }

  function createSchema() {
    db.run("PRAGMA foreign_keys = ON;");

    db.run(`CREATE TABLE IF NOT EXISTS themes (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      stance TEXT,
      source_ref TEXT
    );`);

    db.run(`CREATE TABLE IF NOT EXISTS stocks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      code TEXT,
      verified INTEGER NOT NULL DEFAULT 0,
      note TEXT,
      source_ref TEXT
    );`);

    db.run(`CREATE TABLE IF NOT EXISTS theme_stock (
      theme_id INTEGER NOT NULL,
      stock_id INTEGER NOT NULL,
      PRIMARY KEY (theme_id, stock_id),
      FOREIGN KEY (theme_id) REFERENCES themes(id) ON DELETE CASCADE,
      FOREIGN KEY (stock_id) REFERENCES stocks(id) ON DELETE CASCADE
    );`);

    db.run(`CREATE TABLE IF NOT EXISTS sentiment_daily (
      id INTEGER PRIMARY KEY,
      word TEXT NOT NULL,
      mood TEXT NOT NULL,
      mood_label TEXT,
      context TEXT,
      source_ref TEXT
    );`);

    db.run(`CREATE TABLE IF NOT EXISTS daily_review (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      record_date TEXT,
      record_date_note TEXT,
      summary TEXT,
      market_view TEXT,
      source_ref TEXT
    );`);
  }

  function seedDatabase() {
    const seed = global.SEED_DATA;
    if (!seed) throw new Error("种子数据未加载（data/seed.js）");

    const review = seed.dailyReview || {};
    db.run(
      "INSERT OR REPLACE INTO daily_review (id, record_date, record_date_note, summary, market_view, source_ref) VALUES (1, ?, ?, ?, ?, ?);",
      [seed.recordDate || "", seed.recordDateNote || "", review.summary || "", review.marketView || "", review.sourceRef || ""]
    );

    (seed.themes || []).forEach(function (t) {
      db.run(
        "INSERT OR REPLACE INTO themes (id, name, description, stance, source_ref) VALUES (?, ?, ?, ?, ?);",
        [t.id, t.name, t.description || "", t.stance || "", t.sourceRef || ""]
      );
    });

    (seed.stocks || []).forEach(function (s) {
      db.run(
        "INSERT INTO stocks (id, name, code, verified, note, source_ref) VALUES (?, ?, ?, ?, ?, ?);",
        [s.id, s.name, s.code || "", s.verified ? 1 : 0, s.note || "", s.sourceRef || ""]
      );
    });

    (seed.themeStock || []).forEach(function (rel) {
      db.run(
        "INSERT OR IGNORE INTO theme_stock (theme_id, stock_id) VALUES (?, ?);",
        [rel.themeId, rel.stockId]
      );
    });

    (seed.sentiment || []).forEach(function (w) {
      db.run(
        "INSERT OR REPLACE INTO sentiment_daily (id, word, mood, mood_label, context, source_ref) VALUES (?, ?, ?, ?, ?, ?);",
        [w.id, w.word, w.mood, w.moodLabel || "", w.context || "", w.sourceRef || ""]
      );
    });
  }

  function queryAll(sql, params) {
    const stmt = db.prepare(sql);
    if (params) stmt.bind(params);
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    stmt.free();
    return rows;
  }

  function queryOne(sql, params) {
    const rows = queryAll(sql, params);
    return rows.length ? rows[0] : null;
  }

  const DB = {
    async init() {
      await loadScript(SQLJS_CDN + "/sql-wasm.js");
      SQL = await initSqlJs({ locateFile: function (file) { return SQLJS_CDN + "/" + file; } });

      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        try {
          db = new SQL.Database(base64ToUint8Array(saved));
          const check = queryOne("SELECT name FROM sqlite_master WHERE type='table' AND name='themes';");
          if (!check) { db = new SQL.Database(); createSchema(); seedDatabase(); saveToLocal(); }
          return;
        } catch (e) {
          console.warn("本地数据库恢复失败，重新初始化：", e);
          localStorage.removeItem(STORAGE_KEY);
        }
      }

      db = new SQL.Database();
      createSchema();
      seedDatabase();
      saveToLocal();
    },

    getReview() { return queryOne("SELECT * FROM daily_review WHERE id = 1;"); },

    listThemes() { return queryAll("SELECT * FROM themes ORDER BY id;"); },

    listStocks(themeId) {
      if (themeId) {
        return queryAll(
          `SELECT s.* FROM stocks s
           JOIN theme_stock ts ON s.id = ts.stock_id
           WHERE ts.theme_id = ? ORDER BY s.id;`,
          [themeId]
        );
      }
      return queryAll("SELECT * FROM stocks ORDER BY id;");
    },

    listSentiment(mood) {
      if (mood) return queryAll("SELECT * FROM sentiment_daily WHERE mood = ? ORDER BY id;", [mood]);
      return queryAll("SELECT * FROM sentiment_daily ORDER BY id;");
    },

    themeStockCount(themeId) {
      const row = queryOne("SELECT COUNT(*) AS n FROM theme_stock WHERE theme_id = ?;", [themeId]);
      return row ? row.n : 0;
    },

    addTheme(data) {
      const max = queryOne("SELECT COALESCE(MAX(id), 0) AS m FROM themes;");
      const id = max.m + 1;
      db.run(
        "INSERT INTO themes (id, name, description, stance, source_ref) VALUES (?, ?, ?, ?, ?);",
        [id, data.name, data.description || "", data.stance || "", data.sourceRef || "手动录入"]
      );
      saveToLocal();
      return id;
    },

    addStock(data) {
      db.run(
        "INSERT INTO stocks (name, code, verified, note, source_ref) VALUES (?, ?, ?, ?, ?);",
        [data.name, data.code || "", data.verified ? 1 : 0, data.note || "", data.sourceRef || "手动录入"]
      );
      const id = queryOne("SELECT last_insert_rowid() AS id;").id;
      if (data.themeId) {
        db.run("INSERT OR IGNORE INTO theme_stock (theme_id, stock_id) VALUES (?, ?);", [data.themeId, id]);
      }
      saveToLocal();
      return id;
    },

    addSentiment(data) {
      const max = queryOne("SELECT COALESCE(MAX(id), 0) AS m FROM sentiment_daily;");
      const id = max.m + 1;
      db.run(
        "INSERT INTO sentiment_daily (id, word, mood, mood_label, context, source_ref) VALUES (?, ?, ?, ?, ?, ?);",
        [id, data.word, data.mood, data.moodLabel || "", data.context || "", data.sourceRef || "手动录入"]
      );
      saveToLocal();
      return id;
    },

    _queryOne(sql, params) { return queryOne(sql, params); },

    resetToSeed() {
      db = new SQL.Database();
      createSchema();
      seedDatabase();
      saveToLocal();
    },

    exportDb() { return db ? db.export() : null; }
  };

  global.AppDB = DB;
})(window);
