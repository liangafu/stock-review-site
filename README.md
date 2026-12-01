# 股票复盘看板（题材 / 个股 / 情绪周期）

一个纯静态股票复盘单页：按日期记录情绪周期节点，为题材卡片挂载个股与标签，并展示情绪关键词、个股热度和近 30 天时间线。数据库使用浏览器内运行的 **SQL.js（WASM SQLite）**，无需后端服务。

## 一、部署架构（重要说明）

本站托管在 **GitHub Pages**，因此：

- 不能运行后端进程，也不能读写服务端 SQLite 文件；
- SQLite 数据库由 SQL.js 在浏览器内初始化并运行；
- 首次打开从 `data/seed.js` 建表并载入种子数据；
- 页面新增、修改后，数据库导出为字节数组（base64）存入浏览器 **localStorage**；再次打开优先从 localStorage 恢复；清空浏览器站点数据后会回到种子数据；
- 若后续需要多用户共享、服务端持久化，需另选支持后端和数据库的托管平台。

## 二、目录结构

```
stock-review-site/
├── index.html            # 单页应用入口
├── css/style.css         # 响应式样式
├── js/db.js              # SQL.js 数据库层：建表、种子入库、持久化
├── js/app.js             # 前端渲染、筛选、录入与交互
├── data/seed.js          # 种子数据：转写稿提炼 + 线上历史记录快照
├── data/evidence.md      # 种子数据来源与提炼规则
└── README.md
```

## 三、数据库表结构（浏览器内 SQLite）

| 表名 | 主要字段 | 说明 |
|---|---|---|
| `review_days` | `date` PK, `node`, `note`, `vol_tags`, `trend_tags` | 每日复盘：周期节点、备注、量能与走势标签 |
| `watchlist` | `id`, `day_date`, `stock_name`, `stock_code`, `tags`, `sort_order` | 当日观测标的 |
| `themes` | `id`, `name`, `description`, `stance`, `source_ref` | 题材主表，按名称去重 |
| `day_themes` | `id`, `day_date`, `theme_id`, `name`, `stance`, `sort_order` | 当日题材卡片 |
| `theme_stocks` | `id`, `day_theme_id`, `stock_name`, `stock_code`, `tags`, `sort_order` | 题材下挂载的个股 |
| `sentiment_words` | `id`, `day_date`, `word`, `mood`, `mood_label`, `context` | 情绪 / 周期 / 行情关键词 |

标签以 JSON 数组字符串存入 `tags` 字段；`mood` 取值为 `positive`（偏多）、`neutral`（中性）、`negative`（偏空）。

## 四、种子数据来源

- 直播录屏转写稿提炼出题材方向和情绪关键词，行号定位见 `data/evidence.md`；
- `seed.js` 同时包含线上历史复盘记录快照，仅作界面和数据结构示例；
- 所有个股、题材和情绪词仅用于复盘演示，不代表推荐标的。

## 五、功能说明

- **日期复盘**：前后日切换、日期选择、回到今天；历史日期可从时间线进入。
- **情绪周期**：退潮、拐点、主升、分歧四个节点单选；量能和走势标签多选。
- **观测标的**：录入个股名称、代码和标签；代码可留空，待核实后补充。
- **题材卡片**：新建题材、填写定位和说明，为题材挂载个股；支持标签增删。
- **搜索筛选**：按题材名称、个股名称或代码过滤。
- **情绪关键词**：按偏多 / 中性 / 偏空筛选，支持新增和删除。
- **热度排行**：汇总观测标的和题材个股在已保存日期中的出现频次。
- **时间线**：近 30 天色块展示节点状态，点击色块切换日期。
- **一键重置**：恢复为种子数据，清空当前浏览器内的手动改动。

## 六、本地预览

建议通过本地 HTTP 服务访问；直接用 `file://` 打开时，部分浏览器会限制 WASM / 模块加载。

```bash
cd stock-review-site
python3 -m http.server 8080
# 浏览器打开 http://localhost:8080
```

## 七、GitHub Pages 发布

仓库地址：https://github.com/liangafu/stock-review-site

Pages 为纯静态托管，页面资源均使用相对路径，可在仓库子路径下正常访问。首次启用 Pages：

1. 打开 https://github.com/liangafu/stock-review-site/settings/pages
2. **Source** 选择 `Deploy from a branch`；分支选择仓库当前分支，目录 `/ (root)`，点击 **Save**；
3. 等待约 1 分钟，访问 `https://liangafu.github.io/stock-review-site/`。

## 八、免责声明

本站所有题材、个股与情绪记录仅作个人复盘示例，**不构成任何投资建议**；股市有风险，决策需谨慎。
