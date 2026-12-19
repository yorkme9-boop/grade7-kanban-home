# HANDOFF V2.6.0
## 已完成
- 双端同源看板：CF Pages (`https://grade7-kanban-home.pages.dev/`) + GH Pages + APK(vc260)
- 全入口云同步：`functions/api/sync.js` + KV `KANBAN_SYNC`（CORS），`?k=` 1.5s 防抖同步、冲突合并、空库防覆盖、14 天快照时光机
- 本周计划表移入主导航第 3 页签（「学科战役全景」后，顶栏更简洁），页面/打印/导图统一按学科归类排序（语→数→英→道→历→地→生→综），超 9 项多页 A4（1642px 列宽对齐）
- 全站统一 1~10 分自评：隐藏打卡方式与数量单位栏，重构任务表单（单次用时与目标次数提至主面板，更多设置仅留达标线/标准/备注/类型），历史百分比记录自动平滑迁移折算
- 起止日期联动：新增任务 `startDate`（新建默认当天、老数据自动回溯创建/最早打卡日并夹紧 `<=due`）与 `due` 校验（新建禁选过去日期、编辑超期给黄字提示），未开始任务周表置灰不计负荷，已超期任务保持排期/负荷并在周表与卡片标红提示，周表过滤下周以后才开始的任务
- 保留既有体验加固：双向联动筛选、专注计时器持久化、待验收可编辑回退、验收禁 0 分、备份 PIN 闭环、跨零点刷新、横屏触滑防抢占与防分叉构建/部署守卫
## 关键路径
- `index.src.html` 前端唯一可编辑源码 → `node scripts/build.js` 生成 `index.html`
- `functions/api/sync.js` 云同步后端函数（KV 绑定：`KANBAN_SYNC`）
- `scripts/build-apk.js` 离线打包华为 MatePad APK（`grade7-study-kanban-v2.6.0.apk`，不入库；`deploy-cf.js` 自动发布直链 `/grade7-study-kanban-v2.6.0.apk` 与 `/grade7-study-kanban.apk`）
- `scripts/check-sync.js` 开工/发版一致性预检；`scripts/deploy-cf.js` CF 生产部署（需先合入 `origin/main`）
- `GEMINI.md` / `.antigravityignore` / `.gitignore` 跨端防分叉规则与忽略配置
## 待解问题
- 旧版 V2.5.1 / APK(vc206) 未升级前同步会剥离云端 `startDate`（V2.6.0 已做合并与拉取保留兜底，升级 `vc260` 若签名不同需先确认云端已同步再卸载旧版安装）
- V2.6.0 全站折算 1~10 分不可逆（不可直接回滚 V2.5.1，发版合并前先导出 JSON 备份或确认云端快照）
- 横屏触滑加固后待真机复测确认
- 墨水屏版未同步（后续可合并为 `?eink=1` 模式复用同一套云同步源码）
