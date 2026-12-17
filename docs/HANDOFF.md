# HANDOFF V2.5.1
## 已完成
- 双端同源看板：CF Pages (`https://grade7-kanban-home.pages.dev/`) + GH Pages + APK(vc206)
- 全入口云同步：`functions/api/sync.js` + KV `KANBAN_SYNC`（支持 CORS），`?k=` 专属链接 1.5s 防抖同步、`task.id+checkin.date` 冲突合并、空库防覆盖、14 天快照时光机；GH Pages 与 APK 自动跨域回退至 CF 接口
- 顶栏降噪与统一控件尺度（34/36/38px）、本周计划表（高亮今列、负荷汇总、超 9 项多页 A4 高清图且 1642px 列宽对齐）
- 体验与边界加固：学科↔维度双向联动筛选、打卡后收起撤销重填、专注计时器持久化、待验收可编辑回退、验收禁 0 分、备份导入 PIN 闭环、跨零点刷新、全局调序保留
- 横屏旋转、触滑防抢占(`touch-action:none`+死区+横滚)、三列翻页、打印多页防裁剪
- 防分叉工程守卫：`build.js`/`build.py` 同源构建+防降级断言、`deploy-cf.js` 强制 `origin/main` 对齐守卫、`check-sync.js` 预检工具
## 关键路径
- `index.src.html` 前端唯一可编辑源码 → `node scripts/build.js` 生成 `index.html`
- `functions/api/sync.js` 云同步后端函数（KV 绑定：`KANBAN_SYNC`）
- `scripts/check-sync.js` 开工/发版一致性预检；`scripts/deploy-cf.js` CF 生产部署（需先合入 `origin/main`）
- `GEMINI.md` / `.antigravityignore` / `.gitignore` 跨端防分叉规则与忽略配置
## 待解问题
- 横屏触滑加固后待真机复测确认
- 墨水屏版未同步（后续可合并为 `?eink=1` 模式复用同一套云同步源码）
