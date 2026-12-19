# HANDOFF V2.6.0
## 已完成
- 双端同源看板：CF Pages (`https://grade7-kanban-home.pages.dev/`) + GH Pages + APK(vc206)
- 全入口云同步：`functions/api/sync.js` + KV `KANBAN_SYNC`（CORS），`?k=` 1.5s 防抖同步、冲突合并、空库防覆盖、14 天快照时光机
- 本周计划表移入主导航第 3 页签（「学科战役全景」后，顶栏更简洁），页面/打印/导图统一按学科归类排序（语→数→英→道→历→地→生→综），超 9 项多页 A4（1642px 列宽对齐）
- 全站统一 1~10 分自评：隐藏打卡方式与数量单位栏，重构任务表单（单次用时与目标次数提至主面板，更多设置仅留达标线/标准/备注/类型），历史百分比记录自动平滑迁移折算
- 起止日期联动：新增任务 `startDate`（新建默认当天、老数据自动回溯创建/最早打卡日）与 `due` 校验，未开始/已超期任务在周表置灰、不计入未开始负荷，今日作战台单列「待开启排期」提示
- 保留既有体验加固：双向联动筛选、专注计时器持久化、待验收可编辑回退、验收禁 0 分、备份 PIN 闭环、跨零点刷新、横屏触滑防抢占与防分叉构建/部署守卫
## 关键路径
- `index.src.html` 前端唯一可编辑源码 → `node scripts/build.js` 生成 `index.html`
- `functions/api/sync.js` 云同步后端函数（KV 绑定：`KANBAN_SYNC`）
- `scripts/check-sync.js` 开工/发版一致性预检；`scripts/deploy-cf.js` CF 生产部署（需先合入 `origin/main`）
- `GEMINI.md` / `.antigravityignore` / `.gitignore` 跨端防分叉规则与忽略配置
## 待解问题
- 横屏触滑加固后待真机复测确认
- 墨水屏版未同步（后续可合并为 `?eink=1` 模式复用同一套云同步源码）
