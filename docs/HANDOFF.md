# HANDOFF V2.5.0
## 已完成
- 离线看板，发 CF Pages (`https://grade7-kanban-home.pages.dev/`) / GH Pages 及 APK(vc206)
- 轻量化云同步：CF Pages Functions (`/api/sync`) + KV (`KANBAN_SYNC` 已绑定生产/预览)，微信收藏专属链接 `?k=` 自动拉取与 1.5s 防抖备份、版本号乐观锁 + 按 `task.id + checkin.date` 冲突合并、空库防覆盖、14 天每日快照时光机
- 顶栏降噪：常驻「横屏 / 本周计划表 / 新建任务 / 更多」，次级与家长管理项收入「更多工具」弹窗
- 全站控件尺度统一：所有卡片内按钮统一 `34px`（对称排版）、顶栏与 Tab 统一 `36px`、弹窗底栏与输入框统一 `38px`
- 「本周计划表」重命名与直观视图重构：打开即看周一～周日总表、高亮今天列、每日计划负荷汇总行、超 9 项自动分页生成多张 A4 高清图
- 打卡完成后隐藏卡片正面「撤销重填」按钮（收进 `⋯` 展开托盘，待验收卡片同步隐藏）
- 学科战役全景「学科点亮 ↔ 维度点亮」双向联动交叉筛选（再点取消、无交集自动重置另一侧）
- 专注计时器本地持久化（`localStorage` 防切屏/刷新清零）
- 横屏旋转、触摸滚动、三列内滚、翻页键；删保底；1-10 分自评 + 卡点统计；自由模板/类型/单位、折叠项、记忆、截止日、综合科、PIN 分权
- 构建脚本 `scripts/build.js`（含 JS 语法校验）与 CF 直传部署脚本 `scripts/deploy-cf.js` 入库；Git 回滚点 `v2.5.0-backup`
## 路径
- `index.src.html` 源码
- `index.html` 构建产物（`node scripts/build.js`）
- `functions/api/sync.js` 云同步后端接口（KV 绑定：`KANBAN_SYNC`）
- `scripts/build.js` 构建脚本；`scripts/deploy-cf.js` CF Pages 一键部署脚本
- `grade7-study-kanban-v2.apk`
- `index-eink.html` V2.0.4
## 待解
- 横屏触滑缺真机验证
- 墨水屏未同步（可考虑合并为 `?eink=1` 模式复用同一源码）
