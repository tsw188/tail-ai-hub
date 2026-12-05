# TailAI Hub

TailAI Hub 是一个自托管的 AI 工作台。它通过 Tailscale 私有网络把浏览器、手机和主机上的原生 AI CLI（命令行工具）连接起来。会话、账号配置、工作区和定时任务保存在部署机器上。

## 核心能力

- **Tailscale 多端访问**。HTTP 和 WebSocket 入口校验 Tailscale IPv4、IPv6 与回环来源。可叠加 Tailscale 访问策略和工作台口令。
- **本机网关自动发现**。探测 Ollama、vLLM 与 LiteLLM 的模型目录，也支持自定义 OpenAI 和 Anthropic 兼容地址。导入后可以同步模型并挂载到 Codex、Claude Code、Factory Droid 或 Pi 的独立账号。
- **统一 AI 工作台**。在同一界面管理原生 CLI 和兼容 API、切换模型与账号、接续会话、查看用量。可用引擎由安装的 CLI 和已配置的账号决定。
- **子代理编排**。将子任务交给所选引擎和账号，支持只读规划、工作区快照、执行状态和结果复核。
- **Web PTY（伪终端）**。通过浏览器进入交互终端，使用当前工作区、配置 CLI 登录并选择网络出口。
- **主动定时任务**。按单次、间隔或日历规则执行已有任务。蓝绿实例共用数据库租约，避免同一到期任务被重复领取。
- **双槽蓝绿排空发布**。路由器将新请求切到健康的新槽，已开始的会话、队列和实时连接由原槽继续处理。排空完成后旧槽自动退出。

## 快速启动

需要 Linux、Python 3.12 或更新版本、Git。安装 AI CLI 由所需引擎决定。仅重新构建前端或运行前端测试时需要 Node.js 22 或更新版本。

```bash
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
set -a
. ./.env
set +a
python app.py
```

在主机打开 `http://127.0.0.1:18880/`。从 Tailnet（Tailscale 私有网络）上的其他设备访问时，在部署主机运行以下命令，并打开命令输出的 HTTPS 地址。

```bash
tailscale serve --bg http://127.0.0.1:18880
```

在 Tailscale 管理面板中将该服务的访问权限授予需要使用工作台的账号或设备。通过其他反向代理部署时，代理需传递经验证的客户端地址，并覆盖客户端提交的转发头。工作台提供主机终端和文件操作，应用应以非 root 的专用账号运行。

首次打开后，可在「设置 → API 渠道」刷新发现列表、选择网关协议、导入渠道并挂载到 CLI。网关使用认证时，在导入表单中填写 API Key。Android 客户端源码位于 `android-src/`，首次启动可在「设置服务器地址」中保存同一 Tailnet 地址，连接后也可从应用设置修改。

## 架构

```text
浏览器 / Android
        │
        ▼
Tailscale Serve 或受信代理
        │
        ▼
单实例 app.py 或蓝绿入口 router.py
        │
        ├── HTTP / WebSocket · 会话、PTY、定时任务
        ├── 原生 CLI / OpenAI 与 Anthropic 兼容 API
        ├── 本机网关发现与独立 CLI 账号绑定
        └── SQLite · 会话、任务租约与排空状态
```

`modules/http_routes.py` 负责工作台接口。`modules/config.py` 定义访问网段、出口和配置入口。`modules/gateway_bridge.py` 负责网关发现、导入、同步和挂载。Web 界面从 `static/src/` 构建，生成的 `static/app.js` 已随仓库提供。

### 网关与出口

默认探测 `http://127.0.0.1:11434/v1`、`http://127.0.0.1:8000/v1` 和 `http://127.0.0.1:4000/v1`。发现接口 `GET /api/gateways/discover` 对每个目标返回可用性、协议和可枚举的模型。扩展目标由服务端配置，每个 URL 可设置 `openai`、`openai-responses` 或 `anthropic`。网关的推理端点仍需支持绑定 CLI 所用协议，例如 Codex 需要 OpenAI Responses。

默认出口为 `direct`（本机直连）。如需为 CLI 或自定义渠道增加独立出口，可通过环境配置 HTTP 或 SOCKS5 代理，再在界面选择。发现探测和本机网关连接使用直连。CLI 账号使用各自的配置目录，凭据由服务端管理。

### 双槽蓝绿发布

`deploy/systemd/` 提供 systemd 模板。默认代码和虚拟环境位于 `/opt/tail-ai-hub`，模板使用 `tail-ai-hub` 系统用户和组。安装时创建该账号并授权其写数据、工作区、应用主目录和日志目录。可以通过 systemd 覆盖配置修改路径和账号。两槽与路由器须使用同一应用状态目录。

新部署安装两个单元文件后，先运行 `sudo systemctl enable --now tail-ai-hub@blue.service`，再运行 `sudo systemctl enable --now tail-ai-hub-router.service`。入口监听 `18880`，蓝槽与绿槽监听 `18881`、`18882`。日常更新源码后，从项目根目录运行：

```bash
bash scripts/bluegreen_deploy.sh --status
bash scripts/bluegreen_deploy.sh --wait
```

脚本检查新槽的健康、槽位和进程后切流，再通知旧槽排空。暂停的待发队列可能阻止排空，`--status` 会指出相关会话。已有连接无需因日常发布而强制重启。使用共享数据库时，新旧版本在排空期间须保持数据格式兼容。已有单实例可在维护窗口用 `--bootstrap` 迁移。

## 环境变量

| 变量 | 默认值或格式 | 作用 |
| --- | --- | --- |
| `HUB_APP_ROOT` | 仓库目录 | 数据库、CLI 主目录、日志和工作区所在根目录 |
| `HUB_HTTP_HOST` / `HUB_HTTP_PORT` | `127.0.0.1` / `18880` | 后端监听地址和端口 |
| `HUB_EXIT_PROXY_PORT` | `18891` | 本机 CLI 出口代理端口，双槽需要不同端口 |
| `HUB_EXIT_PROXY_SECRET` | 每进程随机生成 | 本机出口代理的认证凭据 |
| `HUB_LOCAL_GATEWAYS` | 空，额外网关可用 JSON 数组或逗号分隔的 `名称=URL` | 追加网关，JSON 项包含 `name`、`url` 和可选的 `protocol` |
| `HUB_UPSTREAM_PROXY` | 空，例如 `http://127.0.0.1:3128` | 增加名为 `upstream` 的出站选项 |
| `HUB_EXITS_JSON` | 空，按出口 ID 索引的 JSON 对象 | 添加自定义 HTTP 或 SOCKS5 出口 |
| `HUB_WORKSPACES_JSON` | 空，JSON 数组 | 添加工作区，每项包含 `id`、`path` 和可选的 `name`、`description` |
| `HUB_SLOT` / `HUB_INSTANCE_ID` | `single` / 自动生成 | 运行槽位及数据库租约中的实例标识 |
| `HUB_RUNTIME_DIR` | `$HUB_APP_ROOT/data/runtime` | 路由、发布锁和槽位共享状态 |
| `HUB_ROUTER_HOST` / `HUB_ROUTER_PORT` | `127.0.0.1` / `18880` | 蓝绿路由监听地址和端口 |
| `HUB_ROUTER_STATE_PATH` / `HUB_ROUTER_POLL_INTERVAL` | 运行目录下的 `router_state.json` / `1` 秒 | 蓝绿路由状态文件和检查间隔 |
| `HUB_PYTHON`（兼容 `HUB_PYTHON_BIN`） | 仓库内的 `.venv/bin/python` | 子代理和发布脚本采用的 Python 解释器 |
| `TAILAI_DEFAULT_SUBAGENT` | 随工作台设置 | 子代理引擎，可用 `TAILAI_DEFAULT_SUBAGENT_MODEL`、`TAILAI_DEFAULT_SUBAGENT_ACCOUNT`、`TAILAI_DEFAULT_SUBAGENT_EFFORT`、`TAILAI_DEFAULT_SUBAGENT_TIMEOUT` 覆盖参数 |

双槽实例独有的端口配置在 `deploy/env/`。额外运行配置可放在 `/etc/tail-ai-hub/hub.env`。示例见 [.env.example](.env.example)。

## 测试与构建

```bash
python -m pip install pytest
python -W error -m compileall -q app.py router.py modules/
bash -n scripts/bluegreen_deploy.sh
node scripts/build_app_js.mjs
node scripts/build_app_js.mjs --check
node --check static/app.js
python -m pytest -q
node tests/gateway_bridge_ui.cjs
```

Python 套件包含访问隔离、网关自动发现与 CLI 绑定、双槽排空、定时任务租约和工作区边界测试。部分独立 `.cjs` 脚本可以在配置 Chromium 后运行浏览器检查。

启动后可请求 `/`、`/api/health` 和 `/api/gateways/discover` 验证服务。未运行任何网关时，发现接口仍会返回已配置目标及其状态。

## 许可证

TailAI Hub 源码使用 MIT 许可证。仓库中的第三方前端库和字体依各自项目的许可证分发。参阅 [LICENSE](LICENSE)。
