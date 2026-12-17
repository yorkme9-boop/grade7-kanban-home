# HANDOFF V2.3.1
## 已完成
- 离线看板，发CF/GH Pages及APK(vc206)
- 横屏旋转、触滑防抢占(`touch-action:none`+死区+横滚)、三列翻页、打印防裁剪
- 删保底；1-10分自评(5星×2，验收禁0分)+卡点统计
- 自由模板/自定义类型标题回退、记忆、截止日校验、待验收可编辑回退、综合科
- 点亮筛选、PIN分权、备份导入PIN闭环、跨零点自动刷新、全局排序保留
- 周单图导出(1642px列宽对齐+超9条动态高度)及 `build.py` CSS安全压缩
## 关键路径
- `index.src.html` 源码（唯一可编辑）
- `index.html` 发布版（由 `python3 scripts/build.py` 生成）
- `scripts/build.py` 构建与语法校验脚本
- `GEMINI.md` / `.antigravityignore` / `.gitignore` 跨端规则与忽略配置
- 仓库外产物：`grade7-study-kanban-v2.apk`、`index-eink.html`（不在本分支）
## 待解问题
- 横屏触滑加固后待真机复测确认
- 墨水屏未同步；无云同步
