# dsh-active-workspace-first

**主页**：https://github.com/yuwang/dsh-active-workspace-first

[![test](https://github.com/yuwang/dsh-active-workspace-first/actions/workflows/test.yml/badge.svg)](https://github.com/yuwang/dsh-active-workspace-first/actions/workflows/test.yml)
[![npm version](https://img.shields.io/npm/v/dsh-active-workspace-first)](https://www.npmjs.com/package/dsh-active-workspace-first)
[![downloads](https://img.shields.io/npm/dt/dsh-active-workspace-first)](https://www.npmjs.com/package/dsh-active-workspace-first)
[![GitHub issues](https://img.shields.io/github/issues/yuwang/dsh-active-workspace-first)](https://github.com/yuwang/dsh-active-workspace-first/issues)
[![license](https://img.shields.io/github/license/yuwang/dsh-active-workspace-first)](https://github.com/yuwang/dsh-active-workspace-first/blob/main/LICENSE)

**活跃工作区置顶**：在任一工作区新建会话、发送消息，或收到自动化任务投递后，自动把该工作区移到 Workspace 列表第一位。

**Active workspace first**: brings the workspace with a newly created conversation, a newly sent user message, or an automation-task delivery to the top of the DSH workspace list.

如果它帮到你，欢迎到 [GitHub](https://github.com/yuwang/dsh-active-workspace-first) 点个 Star、到 [Issues](https://github.com/yuwang/dsh-active-workspace-first/issues/new) 提问题，也欢迎直接提交 PR。

---

## 它提供什么

一个 Host 插件，监听三类动作，把对应工作区移到 DSH 持久化工作区顺序的第一位：

| 动作 | 结果 |
| --- | --- |
| 新建普通会话（New Session） | 工作区移到第一位 |
| 在已有普通会话里发送一条用户消息 | 工作区移到第一位 |
| 自动化任务（任务调度）向普通会话投递任务 | 工作区移到第一位 |

自动化任务覆盖“投递到已有会话”“首次创建并复用”和“每次新建”三种目标；任务变更通知不算投递。

顺序由 DSH 自己的工作区注册表保存，重启后仍然有效，并通过现有工作区状态流同步到所有已连接的客户端。插件不新增页面、按钮或配置项。

点击 **New Session** 时，即使 DSH 复用已有的空白会话，也会立即调整顺序：插件观察 Host 的 `session.create` 成功结果，不依赖新建 Agent 事件或 cwd 字符串比较。

## 安装

从 npm 装（发布后推荐，预构建，装得快）：

```bash
dsh plugin add dsh-active-workspace-first
```

从 GitHub 装（拿到的是仓库最新代码）：

```bash
dsh plugin add git+https://github.com/yuwang/dsh-active-workspace-first
```

也可以在 DSH 的 Plugins 页面里装：

- **插件 → 添加插件 → 输入准确包名** `dsh-active-workspace-first` → 安装
- **插件 → 添加插件 → 选择插件目录** → 本地安装
- 插件市场上架后，可在**插件 → 发现 → 搜索** `dsh-active-workspace-first` 安装

命令行 / agent 也可以直接：

```
install_bundle  dsh-active-workspace-first@latest
```

本地开发时用目录安装：

```bash
dsh plugin --profile desktop add /path/to/dsh-active-workspace-first
```

装好并启用即可，不需要配置。

## 用起来是什么样

| 你的操作 | 工作区顺序 |
| --- | --- |
| 在工作区 B 点击 New Session（新建或复用已有空白会话） | B 移到第一位 |
| 在 B 已有的普通会话里发送用户消息 | B 移到第一位 |
| 自动化任务向 B 的普通会话投递任务（定时触发或 Run now） | B 移到第一位 |
| 打开、切换或恢复已有对话 | 不变 |
| 模型、工具、系统或其他后台流程写入的非用户消息（不含自动化任务投递） | 不变 |
| 自动化任务的创建、修改、暂停或删除通知 | 不变 |
| 后台、定时或工具流程新建普通会话 | 按“新建普通会话”处理，移到第一位 |
| 子代理会话、旁支会话、已归档会话 | 不变 |
| 手动拖拽工作区排序 | 手动排序仍有效，之后新的活动会再次把对应工作区置顶 |

比如 A 排第一、B 排第二：在 B 新建会话后 B 到第一；随后切回 A 的旧对话看历史不会改变顺序；只有在 A 的旧对话里发送一条用户消息，或自动化任务投递到 A 的会话里，A 才会回到第一。

### 不会触发的情况

- 打开、切换、恢复或加载已有对话；
- 归档、重命名、置顶或仅选中工作区；
- 已有会话里由模型、工具、系统或其他后台流程写入的非用户消息和事件（自动化任务投递除外）；
- 自动化任务的变更通知（创建、修改、暂停或删除任务时的注入消息）；
- 子代理会话、旁支会话，以及已归档会话。

只处理已在 DSH 注册的工作区；会话所在目录没有注册为工作区时，不会改变顺序。

## 已知限制

- **只调整工作区顺序**：不改变会话在组内的顺序，也不改写会话内容、日志或工作区目录。
- **Workspace Tree 视图**：插件调整的是 DSH 的持久化工作区顺序；在 Workspace Tree 分组模式下，子工作区仍然显示在父工作区之下，视觉上不一定出现在全局第一。
- **不能锁定顺序**：没有“暂停自动调整”的配置开关；停用或卸载插件只停止之后的调整，已经调整的顺序不会自动恢复。手动拖拽的顺序也会被下一次触发覆盖。
- **并发活动**：连续的用户活动或自动化任务投递按到达顺序串行处理；后到的活动最终会把对应工作区放在第一位。
- **仅处理普通会话**：子代理会话、旁支会话和已归档会话不会触发调整。

## 数据与权限

- 不发起网络请求，不读取凭据，不修改会话日志、工作区目录或会话文件。
- 不额外保存插件自己的数据；工作区顺序写入 DSH 自身的 workspace registry。
- 只使用 Host 端已有的 `workspaceRegistry`、`sessions`、`sessionController` 服务，以及会话和工作区事件，没有额外的 npm 依赖。

## 开发与发布

```bash
node --check index.js
npm test
```

测试使用 Node 内置测试运行器，覆盖新建/复用空白会话的请求、回复消息、自动化任务投递、恢复会话、子代理/旁支/已归档会话、并发触发和失败处理。推送到 `v*` tag 后，`.github/workflows/publish.yml` 会运行测试，并通过 npm Trusted Publishing（OIDC）发布包、以 `CHANGELOG.md` 中对应版本的段落创建 GitHub Release。首次启用前需要在 npm 上为该包配置 Trusted Publishing，并在仓库变量中设置 `NPM_TRUSTED_PUBLISHING=true`。也可以手动执行 `npm publish --access public`。

## 链接

- 仓库：https://github.com/yuwang/dsh-active-workspace-first
- 发布：https://github.com/yuwang/dsh-active-workspace-first/releases
- 问题：https://github.com/yuwang/dsh-active-workspace-first/issues
- npm：https://www.npmjs.com/package/dsh-active-workspace-first

## 更新日志

见 [CHANGELOG.md](CHANGELOG.md)。

## 许可证

MIT，见 [LICENSE](./LICENSE)。

---

## English

**Active workspace first** moves the workspace containing a newly created ordinary conversation, a new user-authored message in an existing ordinary conversation, or an automation-task delivery, to the top of DSH's durable workspace order.

- Applies on New Session requests (including reuse of an existing blank Session), user messages in existing ordinary conversations, and automation-task deliveries (existing-session, `new_once`, and `new` targets, including Run now). New Session is observed from the successful Host `session.create` result, so it does not depend on cwd string equality.
- Does not change the order when opening, switching to, or resuming a conversation, when only model, tool, system, or other non-automation background activity occurs in an existing conversation, or when automation-task change notices arrive. Subagent, side, and archived conversations are ignored.
- Background or scheduled work that creates a new ordinary conversation is treated like any other new conversation and moves its workspace to the front.
- The order is stored by DSH, survives restarts, and syncs through the normal workspace state stream. The plugin adds no UI, no configuration, no network requests, no session-log edits, and no extra stored data.
- Only registered workspaces are considered. In Workspace Tree view, a workspace remains nested under its parent even after it becomes first in the registry order.

### Install

```bash
dsh plugin add dsh-active-workspace-first
# or
dsh plugin add git+https://github.com/yuwang/dsh-active-workspace-first
```

Or use **Plugins → Add plugin** with the package name or a local plugin directory. No configuration is required.

### Development

```bash
node --check index.js
npm test
```

See [CHANGELOG.md](CHANGELOG.md) and [LICENSE](./LICENSE).
