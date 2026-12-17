## 1. 初始化 OpenSpec

- [x] 1.1 在仓库根执行 `openspec init --tools agents`，确认生成 `openspec/config.yaml`、`openspec/specs/.gitkeep`、`openspec/changes/archive/.gitkeep` 与 `.agents/skills/openspec-*`
- [x] 1.2 在 `openspec/config.yaml` 写入项目上下文，并用 `openspec doctor` 验证 OpenSpec root 可解析

## 2. 基线规格

- [x] 2.1 创建 `adopt-openspec` change 并编写 `proposal.md`
- [x] 2.2 编写 `specs/acp-runtime/spec.md`，覆盖初始化、会话生命周期、恢复、权限/Elicitation、文件/终端与更新归一化
- [x] 2.3 编写 `specs/agent-registry/spec.md`，覆盖预设、种子、配置与启动/认证
- [x] 2.4 编写 `specs/local-data/spec.md`，覆盖数据目录、配置、会话事件与工作区
- [x] 2.5 编写 `specs/local-server/spec.md`，覆盖 CLI、认证、REST/WS 与静态资源回退
- [x] 2.6 编写 `specs/web-client/spec.md`，覆盖 token、时间线、会话/工作区、权限/Elicitation 与 agent/设置界面
- [x] 2.7 编写 `design.md` 与 `tasks.md`

## 3. 验证与归档

- [x] 3.1 `openspec validate adopt-openspec --strict` 与 `openspec validate --specs --strict` 通过
- [x] 3.2 执行 `openspec archive adopt-openspec -y`，确认 `openspec/specs/` 出现 5 个主规格且 `openspec list` 无活动 change
- [x] 3.3 确认本次无运行时改动，`scripts/ci.sh` 与构建结果为原样
