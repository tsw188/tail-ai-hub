# Changelog

All notable changes to **TailAI Hub** and its bundled multi-platform desktop/mobile clients are documented here.

## v1.0.6 (2026-12-10)

- **Desktop ACL fix**: Split native commands into remote workbench and local connection permissions, corrected Tailscale `100.64.0.0/10` URL patterns, and restored `tailai_*` IPC on Tauri v2.13+ remote workbenches.
- **Native bridge errors**: Normalized string and object rejections into `Error` instances while preserving error codes and improved client-side native error messages.
- **Release readiness**: Bumped the desktop shell to `1.0.6` and added ACL, capability, URL pattern, and bridge error regression tests.

## v1.0.5 (2026-12-10)

- **Two-layer subagent timeout**: Replaced wall-clock single-segment timeout and auto-continuation with a clearer two-layer model: an active per-step timeout (default 3 min, reset on any output or tool transition and covering stalled running tools) plus a hard cap per task (default 15 min, up to 30 min), with distinct failure labels (`单步超时` / `无输出卡死` / `整单上限超时`).
- **Subagent-side acceptance & read-only blind review loop**: Added `--verify-cmd`, `--acceptance`, `--verify-rounds`, and `--step-timeout` to `tailai-subagent` and `run_subagent`. Subagent deliveries are now automatically checked via objective verification commands and an optional same-side read-only blind reviewer, automatically reworking in-place on failure before returning to the main reviewer.
- **Per-model thinking-effort truth sync**: Aligned single-model thinking-effort capabilities across Pi, Codex, Droid, WorkBuddy, and gateway bindings; upgraded subagent effort escalation to respect target model caps; routed DeepSeek non-gateway subagents through `dsh_acp_server`; surfaced runtime effort clamping (`requested → effective`) directly in replies, subagent cards, and detail drawers.

## v1.0.4 (2026-12-10)

- **First-run workbench picker**: Desktop installs now open the local / remote VPS workbench picker on first launch without pre-starting the embedded engine, remember the chosen local or remote profile for subsequent launches, and expose a quick workbench switcher card at the top of Network & Local settings.
- **Cross-platform CLI & Windows engine fixes**: Added unified cross-platform CLI discovery (`.exe` prioritized over `.cmd`/`.bat`), Windows `HOME` and required system environment preservation, npm `.cmd` shim resolution to direct `node.exe` execution with `CREATE_NO_WINDOW`, PowerShell/`cmd.exe` PTY fallbacks, and automatic reuse of the OS user home (`Path.home()`) for default CLI credentials in desktop-local mode.
- **Client reliability**: Synchronized native connection state to local storage after updating in-memory servers, refreshed four-platform connection assets, added CI Rust unit tests, and bumped desktop version to `1.0.4`.

## v1.0.3 (2026-12-09)

- **Embedded local backend engine**: Desktop installers (Windows `.exe`, macOS `.dmg`, Linux `.AppImage` / `.deb`) now ship with a standalone bundled TailAI Hub engine—double-click to open directly into the blank workspace canvas without pre-installing Python or Tailscale.
- **Cross-platform one-click source launchers**: Added `start.bat` (Windows), `start.command` (macOS), and `start.sh` (Linux / WSL) to bootstrap `.venv`, install dependencies, and open `http://127.0.0.1:18880`.
- **Redesigned brand icon**: 2048px supersampled four-point golden star with warm gold / ice blue orbits across desktop, Android, iOS, HarmonyOS, and web PWA.
- **Non-blocking main conversation & subagent auto-resume**: Narrowed exclusive write locks to subagent `--allowed-paths` while keeping main sessions non-blocking; added automatic `--resume` continuation and idle watchdog for timed-out subagents.
- **Multi-platform build fixes**: Fixed Tauri v2 resource directory mapping for PyInstaller `_internal/`, added `tzdata` and macOS x64 static OpenSSL wheel constraints, and switched macOS x64 runner to `macos-15-intel`.

## v1.0.2 (2026-12-09)

- **Full-stack native CLI upgrades**: Added unified native plugin center (AGY / Codex / Pi), Git diff inline annotations, `/split` multi-thread side-by-side board, and CLI harness documentation.
- **Desktop & mobile polish**: Single-instance window activation, native titlebar theme sync, Android 15 edge-to-edge & IME insets, blob export downloads, and RFC 6455 PC Bridge compatibility.
- **Security & reliability hardening**: Cross-slot `auth_sessions` revocation, loopback cgroup verification for internal drain endpoints, and fail-closed proxy enforcement.

## v1.0.1 (2026-12-09)

- **Multi-architecture client releases**: Parallel GitHub Actions builds for Windows x64, macOS arm64/x64, Linux x64/arm64, and signed Android APK with unified release manifests and Tauri updater signatures.
- **Client mirror & picker UI**: Added architecture/format selector pills and local release mirror caching.

## v1.0.0 (2026-12-08)

- Initial public open-source release of TailAI Hub and TailAI multi-platform client shell.
