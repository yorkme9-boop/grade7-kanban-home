# grade7-kanban-home 项目规则

## 1. 源码与产物隔离（省 Token 铁律）
- **唯一可编辑源码**：`index.src.html`
- **严禁读取或直接修改**：`index.html`（压缩发布版）以及任何 `.apk` 文件。
- 修改 `index.src.html` 后，必须通过 `python3 scripts/build.py` 生成 `index.html`，禁止手改压缩产物。

## 2. 编辑与沟通规范
- `index.src.html` 为单文件 HTML/CSS/JS（约 600 行），优先按行号局部查看与局部替换，**不要整文件重写**。
- 保持离线优先、零外部运行时依赖（直接部署到 Cloudflare Pages / GitHub Pages 及 WebView APK）。
- 回答简洁直接，给出结论与验证结果，不复述无关代码。

## 3. 交接与云端交卷铁律
- 每次完成功能改动或 Bug 修复后，同步更新 `docs/HANDOFF.md`（保持精简，不超过 30 行：已完成 / 关键路径 / 待解问题）。
- **云端会话结束前必须交卷**：云端环境用完即弃，任何代码或 `docs/HANDOFF.md` 改动必须 `git commit` 并 `git push` 到 GitHub（或创建 PR），不可仅停留在本地提交。
