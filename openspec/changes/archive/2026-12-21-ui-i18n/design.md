## Context

AACPC 前端由 `@aacpc/web`（路由、设置、侧边栏）与公开发布的 `@aacpc/components`（ACP 组合件）组成，组件包也被下游面板复用。需求是在应用内完整支持联合国六种官方语言（阿拉伯语、中文、英语、法语、俄语、西班牙语），并保证阿拉伯语 RTL 体验。

## Goals / Non-Goals

**Goals:**
- 六种语言完整覆盖 AACPC 自有界面文案，零第三方 i18n 依赖。
- 语言偏好持久化到 `AppConfig.language`（`auto` + 六种语言），`auto` 按浏览器语言匹配，无法匹配时回退英文。
- 阿拉伯语界面使用 RTL；布局与交互按逻辑方向适配。
- 共享组件 `@aacpc/components` 提供 `I18nProvider` / `useI18n` 与语言元数据（原生名称、`Intl` locale、方向）。
- 相对时间与日期按当前语言格式化；同步 `<html lang>` 与 `<html dir>`。

**Non-Goals:**
- 不翻译 agent 或 ACP SDK 提供的内容（会话标题、工具名、权限选项名、agent 回复、registry 描述等）。
- 不改变 CLI 参数、服务端路由与会话数据结构；CLI 输出与日志、服务端 API 错误文本不在本次范围内。
- 不新增六种联合国官方语言之外的语言；官网 `site/` 仍独立维护其 zh/en 文案。

## Decisions

- **共享 i18n 放在 `@aacpc/components`**：`src/i18n/locales.ts` 定义 `Locale`、`SUPPORTED_LOCALES`、`LOCALE_META`（原生名称、`intlLocale`、`direction`）与 `resolveLocale`；`messages.ts` 保存六种语言内建词典（类型约束 key 集合一致）；`index.tsx` 提供 `I18nProvider`、`useI18n`、`translate`。
- **词典分层**：组件包内置 ACP 组合件词典（`acp.*` / `common.*`）；Web 通过 `I18nProvider messages={webMessages}` 叠加 `shell.*`、`chat.*` 等业务词典，查找顺序为当前语言叠加词典 → 中文叠加词典 → key。
- **语言解析**：`AppConfig.language` 缺省 `auto`；显式语言直接生效；`auto` 依次检查浏览器 `navigator.languages`，按语言主标签匹配 `ar/zh/en/fr/ru/es`，无匹配时回退 `en`。未接入 Provider 的共享组件默认中文以保持兼容。
- **RTL 适配**：`I18nProvider` 在上下文中暴露 `direction`；Web Provider 同步 `document.documentElement.lang` 与 `dir`。布局使用 Tailwind 逻辑工具类（`ms-*` / `me-*` / `ps-*` / `start-*` / `end-*`），侧边栏抽屉在 RTL 时从右侧打开，方向性图标通过 `rtl:rotate-180` 翻转，字体栈补充阿拉伯语回退字体。
- **即时切换**：`WebI18nProvider` 位于 Router 外层，读取 `/api/bootstrap` 的配置；设置页保存 `language` 后使 bootstrap 查询失效，Provider 随配置更新重新解析语言并更新 `<html>` 属性。
- **非 React 模块**：`api.ts`、`timeline.ts`、`use-session-stream.ts`、`format.ts` 通过全局 `translate` / `currentLocale` / `intlLocaleFor` 获取当前语言。相对时间使用 `Intl.RelativeTimeFormat`。
- **设置界面**：在「外观」卡片中新增语言选择（跟随浏览器 + 六种语言的原生名称），随「保存设置」与其它配置一起提交。

## Risks / Trade-offs

- bootstrap 数据返回前，`auto` 会先按浏览器语言渲染，已显式设置语言时可能有一次短暂切换。可接受，后续如需消除可在本地存储缓存上次语言。
- 组件包中由 shadcn CLI 生成的 `ui/` 基础件仍包含少量物理方向工具类（如弹层关闭按钮位置）；本次不手改生成件，核心布局与业务组件已按逻辑方向适配。
- 服务端 API 错误消息、CLI 帮助与日志仍为既有中文/英文混杂输出；本次不翻译，后续如需完整 i18n 可按同一词典模式扩展。
- 六种语言词典由同一组 key 类型约束，新增文案时类型检查会要求补齐所有语言。
