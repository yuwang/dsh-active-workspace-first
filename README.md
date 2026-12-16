# dsh-active-workspace-first

Keeps the workspace you are actively using at the top of the workspace list.

## What it does

The Host plugin listens for two user actions and moves that workspace to the
front of DSH's durable workspace order:

- a new ordinary conversation is created (for example, **New Session**);
- the user sends a message in an existing ordinary conversation.

The reorder is stored by DSH itself, so it survives restarts and reaches every
connected client through the normal workspace state stream.

## When it does not reorder

- Opening, switching to, resuming, or loading an existing conversation.
- Archiving, renaming, pinning, or merely selecting a workspace.
- Background work, scheduled runs, and messages that are not user-authored.
- Subagent and side conversations, and archived sessions.

Only workspaces registered in DSH are considered. A session whose directory is
not a registered workspace never changes the order.

## Disable

Turn off **Active workspace first / 活跃工作区置顶** in **Plugins**, or remove
the `dsh-active-workspace-first` row from the profile's `cordis.patch.yml`.

---

# 活跃工作区置顶

当你正在使用某个工作区时，把它保持在 Workspace 列表最前面。

## 行为

插件在 Host 端监听两类用户动作，并把对应工作区移动到 DSH 持久化工作区顺序的第一位：

- 新建普通会话（例如点击 **New Session**）；
- 在已有普通会话中发送一条用户消息。

顺序由 DSH 自身持久化，重启后仍然有效，并通过现有的工作区状态流同步到所有已连接的客户端。

## 不会调整顺序的情况

- 打开、切换、恢复或加载已有对话；
- 归档、重命名、置顶或仅选中工作区；
- 后台任务、定时运行，以及非用户发送的消息；
- 子代理会话、旁支会话，以及已归档会话。

只会处理已在 DSH 注册的工作区；会话所在目录没有注册为工作区时，不会改变顺序。

## 关闭

在 **插件 / Plugins** 中关闭 **活跃工作区置顶**，或从 profile 的 `cordis.patch.yml` 移除 `dsh-active-workspace-first` 这一项。

## 开发与发布

```bash
npm test
```

将版本号写入 `CHANGELOG.md` 并推送到 `v*` tag 后，`.github/workflows/publish.yml` 会运行测试，并通过 npm Trusted Publishing（OIDC）发布包、以 `CHANGELOG.md` 中对应版本的段落创建 GitHub Release。首次启用前需要在 npm 上为该包配置 Trusted Publishing，并在仓库变量中设置 `NPM_TRUSTED_PUBLISHING=true`。也可以在本机手动执行 `npm publish --access public`。

## 链接

- 仓库：https://github.com/yuwang/dsh-active-workspace-first
- 问题反馈：https://github.com/yuwang/dsh-active-workspace-first/issues

## Development and publishing

Run `npm test` to execute the unit tests. Push a `v*` tag to start the GitHub Actions publish workflow; it verifies the tag against `package.json`, runs the tests, publishes with npm Trusted Publishing (OIDC), and creates the GitHub Release from the matching `CHANGELOG.md` section. Enable the workflow by configuring Trusted Publishing for this package on npm and setting the repository variable `NPM_TRUSTED_PUBLISHING=true`. You can also publish manually with `npm publish --access public`.
