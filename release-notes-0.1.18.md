0.1.18 — dsh 0.3.0 适配、GitHub 直装与 SSH/终端修复

需要 dsh `0.3.0-rc.1`（版本窗口同样支持 `0.2.1-rc.2` 起的全部 0.2.x，以及 `0.2.0`、`0.1.7`、`0.1.6`、`0.1.5` 的指定版本）。

## 一句话

dshell 现在可以装在 dsh `0.3.0-rc.1` 上，仓库本身可以直接从 GitHub 安装，同时修掉了一批 SSH 设备、终端视图与 Windows 路径复制里的静默失败。

## 新能力

- **支持 dsh `0.3.0-rc.1`**：dsh peer 窗口新增 `>=0.3.0-rc.1 <0.3.1-0`，并记录 `0.2.2-rc.5` 为已验证版本。七个前端包升级到 React 19，`/dshell/pty` 的升级鉴权改走 dsh 0.3.0 的 webserver Peer，`ModelProviderGroup` 改用新的 settings-controller 类型。装在 `0.3.0-rc.1` 上不需要 `allow-version`，`0.2.2` 线继续可用。
- **从 GitHub 安装**：根目录清单是标准 dsh bundle（声明 `dsh.bundle`，带 `cordis.patch.yml`，以普通范围依赖十一个包）。一条命令即可安装：`dsh plugin --profile web add github:Nexus-Aethra/Nexus-Terminal`。
- **插件面板显示标题和说明**：每个包都带 `locale/en.json` 与 `locale/zh.json`（`meta.title` / `meta.description`）以及 `dsh.client.inject`；插件面板、插件管理器和设置里显示名称和一行说明，而不是裸包名。发布物的 `files` 只列运行时文件，不再夹带 sourcemap。
- **收起的状态行常驻 CPU 与内存**：状态卡收起时，在活动文案之后追加 `CPU` 与 `内存` 读数；不用展开卡片就能看到资源占用。

## 修好的问题

- **dsh 0.3.0 下终端不渲染 / WebSocket 1006**：`/dshell/pty` 还在调用 `connection.admit(req)`，在 0.3.0 中这会读取调用方 fiber 未声明的服务并抛错，webserver 直接销毁 socket，页面停在「正在连接…/自动重连」直到超时。现在改为使用 webserver 已鉴权的 Peer，PTY 按应用其余部分同一套授权打开。
- **切会话时刷 `unknown session` 报错**：视图注册跟着「当前会话」走，dsh 刷新视图时对刚释放的会话调用 `restoreView` 抛错；同时补上会话存活检查与延后激活，切换终端会话不再动注册表。
- **视图偏好写不进去**：写回的 `terminal` 不是已注册的 view tab id，匹配不到而回退到 chat；现在写回已注册的 tab id，且只在文档里没有 `view` 时写入，不覆盖读者自己选的视图。之前写坏的旧偏好也会在加载时被修正。
- **SSH 凭据与 helper 状态不再静默**：新建表单只有一条凭据时自动选中，凭据在表单打开期间被删会拒绝提交；helper 探测区分 `noNode` / `probeFailed` / `digestMissing`，探测失败保留上一次读数，不再把失败说成「缺 node」。
- **Windows 路径下的上传与目录复制**：上传文件名按来源世界的分隔符切分，盘根不再被当成目录名，目录复制的路径前缀剪根改用正确分隔符。不再生成带整条 Windows 路径或冒号的非法文件名，目录复制也不会再以 0 个文件「成功」。
- **设备会话的 Tab 补全总回到 home**：补全起点改为 shell 镜像里的当前目录；`cd '/tmp/a b'` 这类带引号、带空格的路径也按 shell 的规则解析。
- **升级拒绝的文案**：503 拒绝不再复用 Forbidden 文案，改为按状态码生成对应短语。

## 兼容与升级

- 版本窗口：`0.1.5-rc.2 || 0.1.6-alpha.2 || 0.1.7-rc.2 || 0.2.0-rc.1 || 0.2.0-rc.2 || >=0.2.1-rc.2 <0.2.3-0 || >=0.3.0-rc.1 <0.3.1-0`
- 已验证：`0.2.2-rc.1`、`0.2.2-rc.3`、`0.2.2-rc.5`、`0.3.0-rc.1`
- 升级：`dsh plugin --profile web add -w @nexus-aethra/dshell-bundle@latest`，或 `dsh plugin --profile web add github:Nexus-Aethra/Nexus-Terminal`
- 桌面版：`设置 → 插件` 安装 `@nexus-aethra/dshell-bundle@0.1.18`
- 三个 dsh 包（`@deepseek-ai/dsh-ssh`、`@deepseek-ai/dsh-client-store`、`@deepseek-ai/dsh-client-ui-primitives`）继续作为依赖带入，不需要宿主恰好自带
- 前端包升级到 React 19；超出窗口的更新 dsh 版本仍需 `allow-version` 豁免

## 30 秒自检

1. `dsh plugin --profile web list` 里能看到 dshell 的行，且没有 `did not activate`。
2. 打开终端会话：侧边栏终端时间线正常显示；切到别的会话再切回，输出仍在，没有重复拨号或 `unknown session` 报错。
3. 新建一个 SSH 设备：只有一条凭据时会自动选中；设备卡片能说明 helper 状态与原因，不会存下指向已删凭据的悬空设备。
4. 在 Windows 宿主上从本机复制文件或目录到设备：文件名不带整条路径或冒号，目录复制实际传完文件。

## 已知边界

- `0.3.0-rc.1` 仍是 dsh 的预发布版本；`0.3.1` 及更新的次版本不在窗口内，需要 `dsh plugin allow-version` 显式豁免。
- `0.2.1-rc.2` 之前的 0.2.1 版本不在窗口内（窗口从 `>=0.2.1-rc.2` 开始）。
- 旧版 `0.1.17` 也能装在 dsh 0.2.2 上，但侧边栏终端分区会缩成一条细线；这一版才是修好它的版本。
