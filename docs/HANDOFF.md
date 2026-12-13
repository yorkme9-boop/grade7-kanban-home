# HANDOFF V2.4.0
## 已完成
- 离线看板，发CF/GH Pages及APK(vc206)
- 横屏旋转、触摸滚动、三列内滚、翻页键
- 删保底；1-10分自评(5星×2)+卡点统计
- 自由模板/类型/单位、折叠项、记忆、截止日、综合科
- 点亮筛选、PIN分权、周单图导出
- 轻量化云同步（CF Pages Functions `/api/sync` + KV，微信专属链接 `?k=` 自动拉取/防抖备份、冲突合并、空库防覆盖、14天每日快照时光机）
- 构建脚本 `scripts/build.js` 入库（含 JS 语法校验）
## 路径
- `index.src.html` 源码
- `index.html` 构建产物（`node scripts/build.js`）
- `functions/api/sync.js` 云同步后端接口（需绑定 KV：`KANBAN_SYNC`）
- `scripts/build.js` 构建脚本
- `grade7-study-kanban-v2.apk`
- `index-eink.html` V2.0.4
## 待解
- Cloudflare Pages 绑定 KV 命名空间 `KANBAN_SYNC`（创建 KV 后绑定即可生效）
- 横屏触滑缺真机验证
- 墨水屏未同步
