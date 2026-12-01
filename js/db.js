/*
 * 数据库层：SQL.js（WASM SQLite，浏览器内运行）+ localStorage 持久化。
 * GitHub Pages 是纯静态托管，不能运行后端进程；本模块在浏览器内初始化 SQLite，
 * 首次启动载入 data/seed.js，改动后导出数据库字节并保存到 localStorage。
 */
(function (global) {
  "use strict";

  const STORAGE_KEY = "stock_review_db_v2";
  const SQLJS_VERSION = "1.10.2";
  const SQLJS_CDN = "https://cdnjs.cloudflare.com/ajax/libs/sql.js/" + SQLJS_VERSION;

  let db = null;
  let SQL = null;

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      const existing = document.querySelector('script[src="' + src + '"]');
      if (existing && existing.dataset.loaded === "1") { resolve(); return; }
      const script = document.createElement("script");
      script.src = src;
      script.onload = function () { script.dataset.loaded = "1"; resolve(); };
      script.onerror = function () { reject(new Error("脚本加载失败：" + src)); };
      document.head.appendChild(script);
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
    localStorage.setItem(STORAGE_KEY, uint8ArrayToBase64(db.export()));
  }

  function jsonText(value) {
    return JSON.stringify(Array.isArray(value) ? value : []);
  }

  function parseTags(text) {
    try {
      const value = JSON.parse(text || "[]");
      return Array.isArray(value) ? value.map(String) : [];
    } catch (_) {
      return [];
    }
  }

  function createSchema() {
    db.run("PRAGMA foreign_keys = ON;");

    db.run(`CREATE TABLE IF NOT EXISTS review_days (
      date TEXT PRIMARY KEY,
      node TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      vol_tags TEXT NOT NULL DEFAULT '[]',
      trend_tags TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL DEFAULT ''
    );`);

    db.run(`CREATE TABLE IF NOT EXISTS themes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      stance TEXT NOT NULL DEFAULT '',
      source_ref TEXT NOT NULL DEFAULT ''
    );`);

    db.run(`CREATE TABLE IF NOT EXISTS watchlist (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      day_date TEXT NOT NULL,
      stock_name TEXT NOT NULL,
      stock_code TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '[]',
      sort_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (day_date) REFERENCES review_days(date) ON DELETE CASCADE
    );`);

    db.run(`CREATE TABLE IF NOT EXISTS day_themes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      day_date TEXT NOT NULL,
      theme_id INTEGER,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      stance TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (day_date) REFERENCES review_days(date) ON DELETE CASCADE,
      FOREIGN KEY (theme_id) REFERENCES themes(id) ON DELETE SET NULL
    );`);

    db.run(`CREATE TABLE IF NOT EXISTS theme_stocks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      day_theme_id INTEGER NOT NULL,
      stock_name TEXT NOT NULL,
      stock_code TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '[]',
      sort_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (day_theme_id) REFERENCES day_themes(id) ON DELETE CASCADE
    );`);

    db.run(`CREATE TABLE IF NOT EXISTS sentiment_words (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      day_date TEXT NOT NULL DEFAULT '',
      word TEXT NOT NULL,
      mood TEXT NOT NULL,
      mood_label TEXT NOT NULL DEFAULT '',
      context TEXT NOT NULL DEFAULT '',
      source_ref TEXT NOT NULL DEFAULT ''
    );`);
  }

  function upsertTheme(name, description, stance, sourceRef) {
    const existing = queryOne("SELECT id FROM themes WHERE name = ?;", [name]);
    if (existing) return existing.id;
    db.run(
      "INSERT INTO themes (name, description, stance, source_ref) VALUES (?, ?, ?, ?);",
      [name, description || "", stance || "", sourceRef || ""]
    );
    return queryOne("SELECT last_insert_rowid() AS id;").id;
  }

  function seedDatabase() {
    const seed = global.SEED_DATA;
    if (!seed) throw new Error("种子数据未加载（data/seed.js）");

    Object.entries(seed.days || {}).forEach(function ([date, day]) {
      db.run(
        `INSERT OR REPLACE INTO review_days (date, node, note, vol_tags, trend_tags, updated_at)
         VALUES (?, ?, ?, ?, ?, ?);`,
        [date, day.node || "", day.note || "", jsonText(day.vol), jsonText(day.trend), new Date().toISOString()]
      );

      (day.watchlist || []).forEach(function (stock, index) {
        db.run(
          `INSERT INTO watchlist (day_date, stock_name, stock_code, tags, sort_order)
           VALUES (?, ?, ?, ?, ?);`,
          [date, stock.name, stock.code || "", jsonText(stock.tags), index]
        );
      });

      (day.themes || []).forEach(function (theme, themeIndex) {
        const themeId = upsertTheme(theme.name, theme.description, theme.stance, theme.sourceRef || "线上历史记录");
        db.run(
          `INSERT INTO day_themes (day_date, theme_id, name, description, stance, sort_order)
           VALUES (?, ?, ?, ?, ?, ?);`,
          [date, themeId, theme.name, theme.description || "", theme.stance || "", themeIndex]
        );
        const dayThemeId = queryOne("SELECT last_insert_rowid() AS id;").id;
        (theme.stocks || []).forEach(function (stock, stockIndex) {
          db.run(
            `INSERT INTO theme_stocks (day_theme_id, stock_name, stock_code, tags, sort_order)
             VALUES (?, ?, ?, ?, ?);`,
            [dayThemeId, stock.name, stock.code || "", jsonText(stock.tags), stockIndex]
          );
        });
      });
    });

    (seed.sentiment || []).forEach(function (word) {
      db.run(
        `INSERT INTO sentiment_words (day_date, word, mood, mood_label, context, source_ref)
         VALUES (?, ?, ?, ?, ?, ?);`,
        [seed.recordDate || "", word.word, word.mood, word.moodLabel || "", word.context || "", word.sourceRef || ""]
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

  function cleanStock(stock, fallbackName) {
    const name = String((stock && stock.name) || fallbackName || "").trim();
    return {
      id: stock && stock.id ? Number(stock.id) : null,
      name,
      code: String((stock && stock.code) || "").trim(),
      tags: Array.isArray(stock && stock.tags) ? stock.tags.map(String) : []
    };
  }

  const DB = {
    async init() {
      await loadScript(SQLJS_CDN + "/sql-wasm.js");
      SQL = await initSqlJs({ locateFile: file => SQLJS_CDN + "/" + file });

      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        try {
          db = new SQL.Database(base64ToUint8Array(saved));
          const check = queryOne("SELECT name FROM sqlite_master WHERE type='table' AND name='review_days';");
          if (!check) {
            db = new SQL.Database();
            createSchema();
            seedDatabase();
            saveToLocal();
          }
          return;
        } catch (error) {
          console.warn("本地数据库恢复失败，重新初始化：", error);
          localStorage.removeItem(STORAGE_KEY);
        }
      }

      db = new SQL.Database();
      createSchema();
      seedDatabase();
      saveToLocal();
    },

    listDays() {
      return queryAll("SELECT date, node, note, vol_tags, trend_tags, updated_at FROM review_days ORDER BY date DESC;")
        .map(row => ({
          date: row.date,
          node: row.node,
          note: row.note,
          vol: parseTags(row.vol_tags),
          trend: parseTags(row.trend_tags),
          themeCount: queryOne("SELECT COUNT(*) AS n FROM day_themes WHERE day_date = ?;", [row.date]).n,
          stockCount: queryOne(
            `SELECT COUNT(*) AS n FROM theme_stocks ts
             JOIN day_themes dt ON ts.day_theme_id = dt.id
             WHERE dt.day_date = ?;`,
            [row.date]
          ).n
        }));
    },

    getDay(date) {
      const row = queryOne("SELECT * FROM review_days WHERE date = ?;", [date]);
      if (!row) {
        return { date, node: "", note: "", vol: [], trend: [], watchlist: [], themes: [] };
      }

      const watchlist = queryAll("SELECT * FROM watchlist WHERE day_date = ? ORDER BY sort_order, id;", [date])
        .map(stock => ({ id: stock.id, name: stock.stock_name, code: stock.stock_code, tags: parseTags(stock.tags) }));

      const themes = queryAll("SELECT * FROM day_themes WHERE day_date = ? ORDER BY sort_order, id;", [date])
        .map(theme => {
          const stocks = queryAll("SELECT * FROM theme_stocks WHERE day_theme_id = ? ORDER BY sort_order, id;", [theme.id])
            .map(stock => ({ id: stock.id, name: stock.stock_name, code: stock.stock_code, tags: parseTags(stock.tags) }));
          return {
            id: theme.id,
            name: theme.name,
            description: theme.description,
            stance: theme.stance,
            stocks
          };
        });

      return {
        date: row.date,
        node: row.node,
        note: row.note,
        vol: parseTags(row.vol_tags),
        trend: parseTags(row.trend_tags),
        watchlist,
        themes
      };
    },

    saveDay(day) {
      const date = day.date;
      db.run(
        `INSERT OR REPLACE INTO review_days (date, node, note, vol_tags, trend_tags, updated_at)
         VALUES (?, ?, ?, ?, ?, ?);`,
        [date, day.node || "", day.note || "", jsonText(day.vol), jsonText(day.trend), new Date().toISOString()]
      );

      db.run("DELETE FROM watchlist WHERE day_date = ?;", [date]);
      (day.watchlist || []).forEach(function (stock, index) {
        const clean = cleanStock(stock);
        if (!clean.name) return;
        db.run(
          `INSERT INTO watchlist (day_date, stock_name, stock_code, tags, sort_order)
           VALUES (?, ?, ?, ?, ?);`,
          [date, clean.name, clean.code, jsonText(clean.tags), index]
        );
      });

      const oldThemeIds = queryAll("SELECT id FROM day_themes WHERE day_date = ?;", [date]).map(row => row.id);
      oldThemeIds.forEach(id => db.run("DELETE FROM theme_stocks WHERE day_theme_id = ?;", [id]));
      db.run("DELETE FROM day_themes WHERE day_date = ?;", [date]);

      (day.themes || []).forEach(function (theme, themeIndex) {
        const name = String(theme.name || "").trim();
        if (!name) return;
        const themeId = upsertTheme(name, theme.description || "", theme.stance || "", "页面录入");
        db.run(
          `INSERT INTO day_themes (day_date, theme_id, name, description, stance, sort_order)
           VALUES (?, ?, ?, ?, ?, ?);`,
          [date, themeId, name, theme.description || "", theme.stance || "", themeIndex]
        );
        const dayThemeId = queryOne("SELECT last_insert_rowid() AS id;").id;
        (theme.stocks || []).forEach(function (stock, stockIndex) {
          const clean = cleanStock(stock);
          if (!clean.name) return;
          db.run(
            `INSERT INTO theme_stocks (day_theme_id, stock_name, stock_code, tags, sort_order)
             VALUES (?, ?, ?, ?, ?);`,
            [dayThemeId, clean.name, clean.code, jsonText(clean.tags), stockIndex]
          );
        });
      });

      saveToLocal();
    },

    listSentiment(mood) {
      if (mood) return queryAll("SELECT * FROM sentiment_words WHERE mood = ? ORDER BY id;", [mood]);
      return queryAll("SELECT * FROM sentiment_words ORDER BY id;");
    },

    addSentiment(data) {
      db.run(
        `INSERT INTO sentiment_words (day_date, word, mood, mood_label, context, source_ref)
         VALUES (?, ?, ?, ?, ?, ?);`,
        [data.dayDate || "", data.word, data.mood, data.moodLabel || "", data.context || "", "页面录入"]
      );
      saveToLocal();
      return queryOne("SELECT last_insert_rowid() AS id;").id;
    },

    removeSentiment(id) {
      db.run("DELETE FROM sentiment_words WHERE id = ?;", [id]);
      saveToLocal();
    },

    heatRank(limit) {
      const rows = queryAll(
        `SELECT name, code, COUNT(*) AS count FROM (
           SELECT stock_name AS name, stock_code AS code FROM watchlist
           UNION ALL
           SELECT ts.stock_name AS name, ts.stock_code AS code
           FROM theme_stocks ts JOIN day_themes dt ON ts.day_theme_id = dt.id
         ) GROUP BY name, code ORDER BY count DESC, name ASC;`
      );
      return rows.slice(0, limit || 10);
    },

    resetToSeed() {
      db = new SQL.Database();
      createSchema();
      seedDatabase();
      saveToLocal();
    },

    exportDb() {
      return db ? db.export() : null;
    }
  };

  global.AppDB = DB;
})(window);
