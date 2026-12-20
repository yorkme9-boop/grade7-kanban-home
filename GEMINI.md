# grade7-kanban-home 项目规则

## 0. 防分叉预检与双端同源发布铁律（最高优先级）
- **开工必查未合并分支/PR**：新会话启动后，修改任何代码前**必须先执行 `node scripts/check-sync.js`**（或 `gh pr list --state open` 与 `git fetch origin`）。若存在未合并的 PR 或远端功能分支，必须先向用户汇报并基于最新分支工作，**严禁在落后的旧 `main` 上直接开工**。
- **双端同源部署架构**：
  1. **Cloudflare Pages（主入口，含 `/api/sync` + KV `KANBAN_SYNC` 云同步）**：`https://grade7-kanban-home.pages.dev/`
  2. **GitHub Pages（静态镜像，跨域连接上述 CF 云同步接口）**：`https://yorkme9-boop.github.io/grade7-kanban-home/`
- **禁止单边发布 / 禁止悬空 PR**：改动完结并经用户确认发布时，必须 **先将 PR 合并进 `origin/main`（触发 GitHub Pages 更新），再在 `main` 上执行 `node scripts/deploy-cf.js` 同步部署 Cloudflare Pages**。`deploy-cf.js` 内置防分叉守卫，未合入 `origin/main` 的代码禁止覆盖生产环境。

## 1. 源码与产物隔离（省 Token 铁律）
- **唯一可编辑前端源码**：`index.src.html`（云同步后端为 `functions/api/sync.js`）。
- **严禁读取或直接修改**：`index.html`（压缩发布版）以及任何 `.apk` 文件。
- 修改 `index.src.html` 后，必须通过 `node scripts/build.js`（或等价入口 `python3 scripts/build.py`）生成 `index.html`，禁止手改压缩产物；每次发版同步递增 `<title>` 中的版本号以便双端一致性核验。

## 2. 编辑与沟通规范
- `index.src.html` 为单文件 HTML/CSS/JS（约 1360 行），优先按行号局部查看与局部替换，**不要整文件重写**。
- 保持离线优先、零外部第三方运行时依赖（断网本地可用，联网多入口自动同步至 Cloudflare KV）。
- 回答简洁直接，给出结论与验证结果，不复述无关代码。

## 3. 交接与云端交卷铁律
- 每次完成功能改动或 Bug 修复后，同步更新 `docs/HANDOFF.md`（保持精简，不超过 30 行：已完成 / 关键路径 / 待解问题）。
- **云端会话结束前必须交卷**：任何代码或 `docs/HANDOFF.md` 改动必须提交并推至 GitHub `main` 且完成双端对齐（外部推送与部署前按全局规则向用户确认）。
