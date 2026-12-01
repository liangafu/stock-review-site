# 种子数据提炼说明（供 README 引用）

## 数据来源
- 转写稿：`../media-transcriber/output/album_261201_155642_transcript.txt`（1367 段，约 48.7 分钟中文直播转写）
- 提炼产物：`data/seed.js`（`window.SEED_DATA`）
- `sourceRef` 字段记录转写稿行号，便于回溯原文；行号为语音转写定位，仅供参考。

## 提炼规则
1. **题材（themes）**：只收录转写稿中明确出现的方向名称；`stance` 为直播主讲对该方向的观点定位。
2. **个股（stocks / theme_stock）**：通读全稿，未出现任何明确个股名称，也未出现 6 位股票代码，因此两张表初始为空。网站页面内可自行添加个股；代码字段允许为空，未经核实的个股 `verified = 0`，不得为占位个股编造代码。
3. **情绪词（sentiment_daily）**：收录直播中出现的情绪、周期、行情状态词语；`mood` 取值 `positive / neutral / negative`，`moodLabel` 为中文标签，`context` 为上下文含义。
4. **复盘概览（dailyReview）**：汇总主讲当日核心观点，`marketView` 为一句话市场状态概括。

## 免责声明
本站所有题材、个股与情绪记录仅作个人复盘示例，**不构成任何投资建议**；股市有风险，决策需谨慎。
