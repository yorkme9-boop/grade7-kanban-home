# HANDOFF V2.7.1
## 已完成
- 双端同源看板：CF Pages (`https://grade7-kanban-home.pages.dev/`) + GH Pages + APK（发版后同步构建 vc271）
- 全入口云同步：`functions/api/sync.js` + KV `KANBAN_SYNC`（CORS），`?k=` 1.5s 防抖同步、冲突合并、空库防覆盖、14 天快照时光机
- 周计划表历史/未来视图：`wkMon` 固定周一防跨零点跳周；`settings.weeklyGoals` + `weeklyGoalMon` 一次性迁移 + 空串删除标记；`#pr-goal` 防失焦与 IME 保护（新增 `data-acc` 跨账号隔离）；多页 A4 打印与高清导图导出所选周
- 多账号管理（V2.7.1 加固切换与同步）：
  - `switchAcc()` 切入云同步账号时改为 `await sySync(true)`，强制 `cache:'no-store'` 与 12s 超时兜底，非 `dirty` 切入/手动同步/启动时即使 `rev` 相同也自动用云端数据自愈本地缓存，失败明确弹窗提示
  - `setSyK()` 增加 `syGen++` / 清 `syT` / 复位 `syBusy`，`oBk()` 换绑走 `cleanPull` + `dropProf` 并等待拉取后再刷新弹窗（换绑失败自动回滚旧口令防串库）
  - 区分云端默认占位与真实资料（`!isDefProf`），绑定手填资料（`profDirty=1`）自动补推云端；编辑非当前账号改为 `profDirty=2`（不再置整库 `dirty`），切入时先干净拉取再覆盖资料推送，避免 `mergeSt` 复活旧缓存
  - `parseSyK()` 兼容带中文前后缀微信链接；`idbOp()` 等 `tx.oncomplete` + 关闭连接 + 4s 超时防死锁；`readStoredAcc()` 对比 IDB 与 localStorage 更新时间取最新；`pushDetached()` 校验快照时间防误清 `dirty`
- 保留 5 条不变量：1~10 分制迁移与 `scoreRaw`、H2 超期口径、`sySync` 干净拉取、`#pr-goal` 防失焦、`AndroidBridge` 契约
## 关键路径
- `index.src.html` 前端唯一可编辑源码 → `node scripts/build.js`（及 `python3 scripts/build.py --check`）生成与校验 `index.html`
- `functions/api/sync.js` 云同步后端函数（KV 绑定：`KANBAN_SYNC`）
- `scripts/build-apk.js` 离线打包华为 MatePad APK（不入库；`deploy-cf.js` 自动托管 `/grade7-study-kanban-v<ver>.apk` 与 `/grade7-study-kanban.apk`）
- `scripts/check-sync.js` 开工/发版一致性预检；`scripts/deploy-cf.js` CF 生产部署（需先合入 `origin/main`）
- `GEMINI.md` / `.antigravityignore` / `.gitignore` 跨端防分叉规则与忽略配置
## 待解问题
- 旧版 V2.6.0 / APK(vc260) 不识别 `profile`/`weeklyGoals`/`childPerms.switchAcc`，同步时会剥离这些字段（V2.7.0+ 已在干净拉取与合并中做本地保留兜底，需全设备升级后彻底互通）
- 旧版 V2.5.1 / APK(vc206) 同步仍剥离 `startDate`；升级新版 APK 若签名不同需先确认云端已同步再卸载旧版安装
- V2.6.0+ 全站折算 1~10 分不可逆（不可直接回滚 V2.5.1）；平板端 V2.7.1 待发版后实测确认
