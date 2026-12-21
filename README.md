# 好奇心日历 · 给儿子的每日 10 分钟

面向上海 10 岁小学男生的每日全学科通识与故事手机阅读站（零外部依赖、免 VPN、支持 iOS 添加到主屏幕）。

- **在线阅读**：https://zaoyuan-ai.github.io/curiosity-calendar/
- **每日更新**：北京时间每天 06:30 自动生成新一期内容并同步发布。
- **结构特点**：置顶【每日两言】 + 4 大星群（看世界 / 探自然 / 读人文 / 懂社会）共 12 维度故事菜单，每日轮换 1 篇「今日头牌深读」。

## 仓库结构

- `index.html` / `styles.css` / `app.js` / `manifest.json`：纯静态手机端 PWA 阅读器（零外链、秒开、支持 3 套护眼主题、字号字体切换、星群筛选、已聊打卡与往期搜索）。
- `days/YYYY-MM-DD.md`：每日原始 Markdown 存档。
- `data/index.json` 与 `data/days/YYYY-MM-DD.json`：由 `scripts/build_index.py` 生成的同源静态 JSON 数据。
- `ledger.md`：自动生成的历史台账（供每日定时任务快速查重与顺延期号）。
- `scripts/build_index.py`：零第三方依赖的 Python 构建脚本。

## 新增一期发布流程

```bash
# 1. 写入 days/YYYY-MM-DD.md
# 2. 生成静态 JSON 与更新 ledger.md
python3 scripts/build_index.py
# 3. 提交并推送至 main，GitHub Pages 自动生效
```
