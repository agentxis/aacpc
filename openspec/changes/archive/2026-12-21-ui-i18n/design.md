## Context

AACPC 前端由 `@aacpc/web`（路由、设置、侧边栏）与公开发布的 `@aacpc/components`（ACP 组合件）组成；组件包也被下游面板复用。现有 UI 文案全部硬编码为中文。官网采用零依赖内联词典，应用端需要等价的轻量方案，同时兼容未接入 Provider 的下游。

## Goals / Non-Goals

**Goals:**
- 中英文完整覆盖 AACPC 自有界面文案，无第三方 i18n 依赖。
- 语言偏好持久化到 `AppConfig.language`，支持 `auto` 跟随浏览器，并在切换后即时更新。
- 共享组件 `@aacpc/components` 提供 `I18nProvider` / `useI18n`，无 Provider 时保持现有中文默认行为。
- 相对时间与日期按当前语言格式化；同步 `<html lang>`。

**Non-Goals:**
- 不翻译 agent 或 ACP SDK 提供的内容（会话标题、工具名、权限选项名、agent 回复、registry 描述等）。
- 不引入新的语言（仅 `zh` 与 `en`）。
- 不改变 CLI 参数、服务端路由与会话数据结构；CLI 输出与日志不在本次范围内。

## Decisions

- **共享 i18n 放在 `@aacpc/components`**：新增 `src/i18n`，导出 `Locale`、`resolveLocale`、`I18nProvider`、`useI18n` 与供非 React 模块使用的 `translate` / `currentLocale`。词典为扁平 key → 字符串，支持 `{name}` 插值。
- **词典分层**：组件包内置 ACP 组合件词典（`acp.*` / `common.*`）；Web 通过 `I18nProvider messages={webMessages}` 叠加 `shell.*`、`chat.*` 等业务词典，查找顺序为当前语言叠加词典 → 中文叠加词典 → key。
- **默认语言**：Provider 缺省与未接入 Provider 的组件使用中文，保持下游兼容与既有组件测试稳定；Web 始终传入解析后的 `Locale`。
- **语言解析**：`AppConfig.language` 缺省 `auto`；显式 `zh`/`en` 直接生效；`auto` 读取 `navigator.languages` 首选语言，`zh*` → `zh`，其余 → `en`，无可用信息时回退 `zh`。
- **即时切换**：`WebI18nProvider` 位于 Router 外层，读取 `/api/bootstrap` 的配置；设置页保存 `language` 后使 bootstrap 查询失效，Provider 随配置更新重新解析语言并同步 `<html lang>`。
- **非 React 模块**：`api.ts`、`timeline.ts`、`use-session-stream.ts`、`format.ts` 通过全局 `translate` / `currentLocale` 获取当前语言；Provider 渲染时同步更新全局词典。相对时间使用 `Intl.RelativeTimeFormat`。
- **设置界面**：在「外观」卡片中新增语言选择（跟随浏览器 / 简体中文 / English），随「保存设置」与其它配置一起提交。

## Risks / Trade-offs

- bootstrap 数据返回前，`auto` 会先按浏览器语言渲染，已显式设置语言时可能有一次短暂切换。可接受，后续如需消除可在本地存储缓存上次语言。
- 服务端 API 错误消息、CLI 帮助与日志仍为既有中文/英文混杂输出；本次不翻译，后续如需完整 i18n 可按同一词典模式扩展。
- 组件包新增导出属于向后兼容的小版本能力。
