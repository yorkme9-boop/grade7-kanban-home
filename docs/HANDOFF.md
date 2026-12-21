# HANDOFF V2.7.0
## 已完成
- 双端同源看板：CF Pages (`https://grade7-kanban-home.pages.dev/`) + GH Pages + APK(待发版重建 vc270)
- 全入口云同步：`functions/api/sync.js` + KV `KANBAN_SYNC`（CORS），`?k=` 1.5s 防抖同步、冲突合并、空库防覆盖、14 天快照时光机（修复快照「恢复此日」按钮属性漏参 Bug）
- 周计划表升级支持历史周与未来周：新增「‹ 上一周 / 下一周 › / 回到本周 / 按日期跳转」（采用 `wkMon` 固定周一日期防跨零点跳周）；按周独立保存小目标（`settings.weeklyGoals` + `weeklyGoalMon` 一次性迁移防跨周串用，清空写空串删除标记防 `mergeSt` 复活，保留 `#pr-goal` 防失焦与 IME 保护）；历史周回显含已攻克任务的真实记录与实练用时；未来周按起止日期预览（已超期延续 H2 标红，未超期到期不重复排期）；打印与多页 A4 高清导图同步导出所选周
- 完善多账号管理（同 8 科，按昵称/年级/区分色标识）：每账号独立云同步口令 `?k=` 与独立本机存储槽（旧 `LS_K`/`DB_K`/`SY_K_LS`/`SY_M_LS` 仅默认账号镜像，移除默认账号时同步彻底清理）；顶栏彩色孩子徽标支持一键切换与增删改/绑定已有链接；`switchAcc` 纳入免密权限，复制链接/编辑/移除其他孩子账号校验目标账号自有 PIN；仅本机或有未同步改动账号移除前强警告并支持一键导出 JSON；切换采用 `swBusy` 锁 + `syGen` 守卫 + `pushDetached` 防阻塞
- 保留既有不变量与体验：1~10 分制迁移与 `scoreRaw`、H2 超期口径、`sySync` 干净拉取（禁改 `mergeSt`，兼容旧版保留 `startDate`/`profile`/`weeklyGoals`/`switchAcc`）、`AndroidBridge` 契约、横屏触滑与防分叉守卫
## 关键路径
- `index.src.html` 前端唯一可编辑源码 → `node scripts/build.js`（及 `python3 scripts/build.py --check`）生成与校验 `index.html`
- `functions/api/sync.js` 云同步后端函数（KV 绑定：`KANBAN_SYNC`）
- `scripts/build-apk.js` 离线打包华为 MatePad APK（不入库；`deploy-cf.js` 自动发布直链 `/grade7-study-kanban-v<ver>.apk` 与 `/grade7-study-kanban.apk`）
- `scripts/check-sync.js` 开工/发版一致性预检；`scripts/deploy-cf.js` CF 生产部署（需先合入 `origin/main`）
- `GEMINI.md` / `.antigravityignore` / `.gitignore` 跨端防分叉规则与忽略配置
## 待解问题
- 旧版 V2.6.0 / APK(vc260) 不识别 `profile`/`weeklyGoals`/`childPerms.switchAcc`，同步时会剥离这些字段（V2.7.0 已在干净拉取与合并中做本地保留兜底，但需所有设备均升级 V2.7.0 后分周小目标、账号档案与 `switchAcc` 才能跨端稳定互通）
- 旧版 V2.5.1 / APK(vc206) 同步仍剥离 `startDate`；升级新版 APK 若签名不同需先确认云端已同步再卸载旧版安装
- V2.6.0+ 全站折算 1~10 分不可逆（不可直接回滚 V2.5.1）
- 横屏触滑加固后待真机复测确认；墨水屏版后续可合并为 `?eink=1` 模式复用源码
