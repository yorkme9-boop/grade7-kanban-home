# HANDOFF V2.7.0
## 已完成
- 双端同源看板：CF Pages (`https://grade7-kanban-home.pages.dev/`) + GH Pages + APK(待发版重建 vc270)
- 全入口云同步：`functions/api/sync.js` + KV `KANBAN_SYNC`（CORS），`?k=` 1.5s 防抖同步、冲突合并、空库防覆盖、14 天快照时光机（顺手修复快照「恢复此日」按钮属性漏参 Bug）
- 周计划表升级支持历史周与未来周：新增「‹ 上一周 / 下一周 › / 回到本周 / 按日期跳转」；按周独立保存小目标（`settings.weeklyGoals` 兼容旧 `weeklyGoal`，保留 `#pr-goal` 防失焦与 IME 保护）；历史周回显含已攻克任务的真实打卡/顺延/未打与实练用时；未来周按起止日期预览（已超期任务延续 H2 标红，未超期且截止早于未来周的任务不重复排期）；打印与多页 A4 高清图同步导出所选周
- 完善多账号管理（同 8 科，按昵称/年级/区分色标识）：每账号独立云同步口令 `?k=` 与独立本机存储槽（不改 KV/备份结构），顶栏彩色孩子徽标支持一键切换与增删改/绑定已有链接；`switchAcc` 纳入家长免密权限可控 PIN 锁；切换采用 `swBusy` 锁 + 同步世代 `syGen` 防串库 + 后台静默推送防网络阻塞
- 保留既有不变量与体验：1~10 分制迁移与 `scoreRaw`、H2 超期口径、`sySync` 干净拉取（禁改 `mergeSt`）、`AndroidBridge` 契约、横屏触滑与防分叉守卫
## 关键路径
- `index.src.html` 前端唯一可编辑源码 → `node scripts/build.js`（及 `python3 scripts/build.py --check`）生成与校验 `index.html`
- `functions/api/sync.js` 云同步后端函数（KV 绑定：`KANBAN_SYNC`）
- `scripts/build-apk.js` 离线打包华为 MatePad APK（不入库；`deploy-cf.js` 自动发布直链 `/grade7-study-kanban-v<ver>.apk` 与 `/grade7-study-kanban.apk`）
- `scripts/check-sync.js` 开工/发版一致性预检；`scripts/deploy-cf.js` CF 生产部署（需先合入 `origin/main`）
- `GEMINI.md` / `.antigravityignore` / `.gitignore` 跨端防分叉规则与忽略配置
## 待解问题
- 旧版 V2.5.1 / APK(vc206) 同步兜底保留；升级新版 APK 若签名不同需先确认云端已同步再卸载旧版安装
- V2.6.0+ 全站折算 1~10 分不可逆（不可直接回滚 V2.5.1）
- 横屏触滑加固后待真机复测确认；墨水屏版后续可合并为 `?eink=1` 模式复用源码
