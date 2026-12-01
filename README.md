# 股票复盘看板（题材 / 个股 / 情绪记录）

一个纯静态的股票复盘单页网站：展示当日复盘总结、题材方向、题材对应个股映射，以及直播复盘里出现的情绪 / 行情状态词语。数据库使用浏览器内运行的 **SQL.js（WASM SQLite）**，无需后端服务。

## 一、部署架构（重要说明）

本站部署在 **GitHub Pages**（纯静态托管），因此：

- **不能**运行后端进程，**不能**读写服务端 SQLite 文件；
- 数据库由 **SQL.js（WASM SQLite）** 在浏览器内初始化并运行；
- 首次打开从 `data/seed.js` 建表并载入种子数据；
- 页面内任何新增 / 修改后，数据库导出为字节数组（base64）存入浏览器 **localStorage**；再次打开优先从 localStorage 恢复，清空浏览器站点数据后会回到种子数据；
- 若后续需要真正的服务端 SQLite（多用户共享数据、服务端持久化），需另选支持后端的托管平台（如 Node.js / Python 后端 + 托管数据库），本静态站点不适用。

## 二、目录结构

```
stock-review-site/
├── index.html            # 单页应用入口
├── css/style.css         # 响应式样式（移动端可读）
├── js/db.js              # SQL.js 数据库层：建表、种子入库、localStorage 持久化
├── js/app.js             # 前端渲染、筛选、表单录入交互
├── data/seed.js          # 种子数据（window.SEED_DATA，来自转写稿提炼）
├── data/evidence.md      # 种子数据提炼规则与来源说明
├── .nojekyll             # 关闭 Jekyll 处理，保证 WASM/JS 原样托管
└── README.md
```

## 三、数据库表结构（SQLite，浏览器内）

| 表名 | 字段 | 说明 |
|---|---|---|
| `themes` | `id` PK, `name`, `description`, `stance`, `source_ref` | 题材方向；`stance` 为直播主讲对该方向的观点定位；`source_ref` 记录转写稿行号 |
| `stocks` | `id` PK AUTOINCREMENT, `name`, `code`, `verified`, `note`, `source_ref` | 个股；`code` 可留空；`verified` 0=未核实 / 1=已核实；不得为占位个股编造代码 |
| `theme_stock` | `theme_id`, `stock_id`，联合主键，外键关联 `themes` / `stocks` | 题材—个股多对多映射 |
| `sentiment_daily` | `id` PK, `word`, `mood`, `mood_label`, `context`, `source_ref` | 情绪 / 周期 / 行情状态词语；`mood` 取值 `positive` / `neutral` / `negative` |
| `daily_review` | `id`（固定 1）, `record_date`, `record_date_note`, `summary`, `market_view`, `source_ref` | 当日复盘概览 |

## 四、种子数据来源与规则

- 来源：`../media-transcriber/output/album_261201_155642_transcript.txt`（约 48.7 分钟中文直播转写，1367 段）。
- 提炼规则详见 [`data/evidence.md`](data/evidence.md)：
  1. 题材只收录转写稿中明确出现的方向名称；
  2. 转写稿未出现明确个股名称与 6 位代码，故 `stocks`、`theme_stock` 初始为空，个股在页面内手动添加；
  3. 情绪词收录直播中出现的情绪、周期、行情状态词语；
  4. `dailyReview` 汇总主讲当日核心观点。
- `source_ref` 为语音转写行号定位，仅供回溯参考。

## 五、本地预览

> 建议通过本地 HTTP 服务访问；直接用 `file://` 打开时，部分浏览器会限制 WASM / 模块加载。

```bash
cd stock-review-site
python3 -m http.server 8080
# 浏览器打开 http://localhost:8080
```

## 六、功能说明

- **概览**：题材 / 个股 / 情绪词数量统计、当日复盘总结、情绪多空分布。
- **题材**：题材列表、观点定位、关联个股数量；点击题材可跳转并筛选对应个股。
- **个股**：按题材筛选个股；空表时显示友好空状态；支持新增个股并选择归属题材。
- **情绪**：按 `positive / neutral / negative` 分类筛选情绪词。
- **录入**：浏览器内新增题材、个股、情绪词；可一键恢复种子数据（清空本地改动）。
- 响应式布局，手机端可读。

## 七、GitHub Pages 发布

源码已推送到公开仓库：https://github.com/liangafu/stock-review-site

Pages 为纯静态托管，站点资源均使用相对路径，可在仓库子路径下正常访问。首次启用 Pages：

1. 打开 https://github.com/liangafu/stock-review-site/settings/pages
2. **Source** 选择 `Deploy from a branch`；**Branch** 选择 `main`，目录 `/ (root)`，点击 **Save**；
3. 等待约 1 分钟，访问：https://liangafu.github.io/stock-review-site/

> 说明：GitHub 连接器接口未提供 Pages 设置开关，上述 Settings 页需在浏览器中点击一次；代码本身已是静态就绪状态。

## 八、免责声明

本站所有题材、个股与情绪记录仅作个人复盘示例，**不构成任何投资建议**；股市有风险，决策需谨慎。
