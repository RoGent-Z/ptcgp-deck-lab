# Pocket Lab · Pokémon TCG Pocket 繁中组牌与对战模拟站

> 仓库目标：`https://github.com/RoGent-Z/ptcgp-deck-lab`（GitHub Pages 静态托管，无构建步骤）。

## 用途

面向 Pokémon TCG Pocket 玩家的繁中查卡、本地组牌与环境对抗实验工具：

1. **繁中卡牌图鉴与组牌**：保留 52Poké 繁中卡名、招式与效果，支持简体中文（OpenCC 折叠）实时搜索，校验 20 张 / 同名跨异画上限 2 张 / 基础宝可梦 / 能量区（1–3 种）合法性。
2. **本地牌组存储**：基于浏览器 IndexedDB（`ptcgp-deck-lab-v1`）保存草稿、多套牌组、收藏持卡量与对战批次元数据，支持标准 JSON 导入与导出。
3. **实时赛事环境排行**：采集 Limitless 公开 Standard 单牌组赛事，支持按使用率、赛事胜率、冠军次数、八强次数切换排行，展示代表 20 张牌表及赛事出处并可一键克隆。
4. **对战胜率估计**：选择参战牌组，对阵赛事环境中的热门牌组，查看综合、环境加权与先攻／后攻胜率，并打开具体对局回放。
5. **玩家模拟对战测试**：选择玩家牌组和先后攻，默认与当前赛事使用率前十随机对战，也可以指定其中一套对手。

### 随机对战

在「實戰試玩 (VS AI)」选择「環境前十 · 隨機對戰」。首次使用时，系统针对玩家牌组逐一训练十个对手，全部就绪后等概率抽取一套。点击「隨機再戰」会重新抽取，可能再次遇到同一对手。「互換先後攻再戰」保留当前对手。

本机保存最近 30 组已完成的配对，取消或刷新后可继续训练。牌表、能量或对手编号变化会重新训练受影响的配对。前十名单不完整或有牌组无法对战时，可以手选可用对手。

点击网页右上角的四角图标可切换整站全屏。对战中，手机从左下角菜单切换，电脑在右侧操作区切换。浏览器需支持全屏，Android 安装版可直接隐藏系统栏。

### 实战场地

实战的 3D 模式提供 23 种场景，含 4 种经典场地、15 种竞技场卡场景和 4 种可手选的主题场地。电脑点击顶部的「更多場地」或当前场地名称，手机打开左下角菜单中的「場地」。选择「跟隨競技場卡」会根据双方打出的竞技场卡自动换场，场上无卡时显示瑞士球场。手动选择会保存到当前设备。

## 目录结构

```text
Project_03_ptcgp-deck-lab/
├─ docs/                    # 计划书、修订规划、前端艺术设计规范、接手指南与接手日志
├─ public/                  # GitHub Pages 静态站根目录
│  ├─ index.html            # 页面入口（桌面顶栏 + 移动端底部导航）
│  ├─ app/                  # 原生 ES Module 前端（夜间牌桌设计系统、CardFace、对战点阵、IndexedDB）
│  ├─ assets/               # 封面图 tabletop.webp、商标 mark.svg、Barlow 字体、OpenCC 简繁字典
│  ├─ data/                 # 赛事快照 meta.json / meta.top.json 与繁中全卡库 cards.json / catalog.json
│  └─ battle/               # 规则引擎 WASM 与 AI 权重（M3/M5 构建产物目录）
├─ engine/                  # Rust/WASM 桥接源码 pocket_lab.rs 与 AGPL-3.0 源码归档
├─ tools/                   # 赛事同步 tools/meta/、繁中卡库采集 tools/cards/、简繁字典工具
├─ .github/workflows/       # 自动化测试门禁 (test.yml) 与定时同步/Pages 部署 (deploy.yml)
├─ tests/                   # Node 原生单元测试
└─ data/                    # 采集缓存（已在 .gitignore 排除，不入 Git 历史）
```

## 常用入口

- **线上体验**：`https://rogent-z.github.io/ptcgp-deck-lab/`
- **Android APK** 在 [GitHub 最新 Release](https://github.com/RoGent-Z/ptcgp-deck-lab/releases/latest) 下载安装包和 SHA-256 校验文件。
- **接手与架构文档**：[docs/00_接手指南.md](docs/00_接手指南.md)
- **前端设计规范**：[docs/03_前端艺术设计规范.md](docs/03_前端艺术设计规范.md)
- **本地预览**：运行 `node tmp/serve.mjs` 后浏览器打开 `http://127.0.0.1:4157/`（完整 4,723 张繁中卡牌与赛事环境已可正常交互；若要预览 M3 完成前的 500 格演示点阵可访问 `?fixture=1#battle`）。
- **测试命令**：`npm test`（或 `node --test tests/*.test.mjs`）

## 当前状态

- **已完成（M0 + M1 + M2 + M4 + 赛事管线）**：
  - `tools/meta/*` 已抓取 C1「Dual Fusion」赛季真实快照（61 场赛事 / 7,099 人次 / 19,412 场对局 / 537 原型，含 `meta.top.json`）；
  - `tools/cards/*` 已生成**4,723 张**繁中卡牌 `cards.json` 与 28 系列 `catalog.json`，包含「銀海傳說」132 张及 P-C 系列特典 27 张；
  - 前端 6 大页面、数据卡面组件与 50 格点阵界面已完成真卡库实机验收，14 项单元测试全部通过；
  - `.github/workflows/test.yml` 与 `deploy.yml` 已按分层定时和 Pages Artifact 发布就位。
- **对战版本** [v0.1.0](https://github.com/RoGent-Z/ptcgp-deck-lab/releases/tag/v0.1.0) 加入胜率估计，[v0.2.0](https://github.com/RoGent-Z/ptcgp-deck-lab/releases/tag/v0.2.0) 加入玩家模拟对战测试。每版的对应关系见 [版本沿革](docs/release-versions.md)。

## 本地对战策略训练

本地训练沿用固定 C1 赛事快照与 DeckGym 规则引擎。第 11–26 名用于训练，第 27–30 名用于选模和复选，原始前十用于最终对战评估。V1 的脚本与权重已归档，V2 从 V1 权重启动并保存独立断点。两版的可复算记录见 [V1 报告](reports/battle-ml-c1/report.md) 和 [V2 报告](reports/battle-ml-c1-v2/report.md)。

2026-11-21 续训 73,728 局后，V2 对 V1 的独立 5,760 局得分率为 49.84%，95% 区间为 48.52%–51.15%。模型选型保留 V1，V2 权重及对局保留为实验记录。

```powershell
node tools/battle/build.mjs
node tools/battle/trainer-v2.mjs reports/battle-ml-c1-v2 6
node tools/battle/compare-policies.mjs reports/battle-ml-c1-v2
node tools/battle/verify-report.mjs reports/battle-ml-c1-v2
node tools/battle/verify-replay.mjs reports/battle-ml-c1-v2
```

V2 的晋级结果保存在 `promotion.json`。对照训练产物时，优先检查二进制、训练脚本、牌表与父模型散列，以及 `challenge.jsonl` 的四向交叉赛果。若重建出的引擎二进制散列不同，原 V2 断点会拒绝混用。原始 V1 运行入口为 `tools/battle/trainer-v1.mjs`。

## 后续维护

- 修改视觉令牌或布局组件时，先同步更新 `docs/03_前端艺术设计规范.md` 再改 `public/app/site.css`。
- 禁止将 `data/meta/cache-v1/` 原始赛事缓存提交进 Git 仓库。
