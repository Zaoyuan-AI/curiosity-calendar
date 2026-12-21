# AGENTS.md — 好奇心日历每日发布规范

## 每日 Markdown 文件格式（`days/YYYY-MM-DD.md`）

严格采用以下结构，确保 `python3 scripts/build_index.py` 100% 正确解析：

```markdown
---
date: 2026-12-22
weekday: 星期二
subtitle: 每日好奇心菜单
series: 探索与勇气系列
day_num: 23
featured_index: 3
---

## 【每日两言 · 探索与勇气系列 · 第 23 天】

- **第一言（东方智慧）：**「名句原文。」—— 朝代 · 作者《出处》
  > 点拨：30–50 字大白话点拨。
- **第二言（探索斗志）：**「中文译文。」（Original English quote.）—— 国籍身份 姓名
  > 点拨：30–50 字大白话点拨。

## 1. 【国内新局 · 解题视角】标题

150–200 字黄金三拍故事正文（带 [来源链接](https://...)）。

> 小问题：1 句开放式互动小问题？

## 3. 【物理与宇宙】今日头牌标题 {#featured}

300–380 字今日头牌深读正文（可分 2–3 短段）。

> 小问题：1 句开放式互动小问题？

## 8. 【古文与语文密码】《出处》标题

**原文：**30–60 字短小有趣古文原文。
**生僻字注音：**字（pīn yīn，释义）、字（pīn yīn，释义）
**趣味译解与文化彩蛋：**80–120 字趣味白话译解与文化彩蛋。

> 小问题：1 句开放式互动小问题？
```

## 构建与同步命令

1. 先拉取最新代码：`gh auth status && git pull --rebase origin main`
2. 读取 `ledger.md` 检查今日日期是否已生成、确认期号顺延、检查前 14 期内容与昨日头牌学科（绝不重复）
3. 写入 `days/YYYY-MM-DD.md`
4. 运行 `python3 scripts/build_index.py` 并核验输出无警告
5. 提交变更并同步至 `origin/main`：
   - 先尝试 `git push origin main`
   - 若无人值守策略返回 `HTTP 403`，则推送临时分支 `day-YYYY-MM-DD`，用 `gh pr create` 创建 PR 并执行 `gh pr merge --merge --delete-branch` 合入 `main`，再 `git pull --rebase origin main`
