from __future__ import annotations

import asyncio
import fcntl
import os
import pty
import re
import signal
import struct
import termios
from typing import Any
from urllib.parse import parse_qs, urlsplit

from .cli_runners import strip_ansi
from . import engine_accounts as ea
from .config import HOME_DIR, WORKSPACES_ROOT
from .exit_proxy import LocalExitProxyRouter

URL_RE = re.compile(r"https://[^\s<>\"'\x00-\x1f\x7f]+")
DEVICE_CODE_RE = re.compile(r"\b([A-Z0-9]{4}-[A-Z0-9]{4,5})\b")
# 匹配 muse login 输出的设备授权提示行后跟随的 6~12 位大写字母数字验证码（兼容有无连字符）
MUSE_PROMPT_CODE_RE = re.compile(
    r"(?i:Confirm this code matches|Enter this code)\s*:\s*([A-Z0-9]+(?:-[A-Z0-9]+)*)(?=[\s.,);\]\r\n])"
)
CHARSET_ESC_RE = re.compile(r"\x1b\([0-9A-Za-z]")
OSC_END = re.compile(r"\x07|\x1b\\")
AUTH_WINDOW = 16384


def valid_embedded_login(engine, command):
    if engine == 'pi':
        return command in ('pi', 'pi --list-models') or bool(re.fullmatch(r'pi auth login [a-zA-Z0-9][a-zA-Z0-9._-]*', command))
    return engine != 'openclaw' or command in ('openclaw configure', 'openclaw onboard',
                                              'openclaw models status', 'openclaw models list')


class InteractivePtySession:
    """Single interactive PTY session attached to a WebSocket for CLI login & live TUI."""

    def __init__(
        self,
        exit_router: LocalExitProxyRouter,
        initial_cmd: str = "",
        cwd: str | None = None,
        cols: int = 100,
        rows: int = 28,
        engine: str = "", account: str = ea.DEFAULT,
    ) -> None:
        self.engine, self.account = engine, account
        self.exit_router = exit_router
        self.initial_cmd = initial_cmd.strip()
        self.cwd = cwd or str(WORKSPACES_ROOT / "default")
        self.cols = max(40, min(cols, 300))
        self.rows = max(12, min(rows, 120))
        self.master_fd: int | None = None
        self.pid: int | None = None
        self._closed = False
        self._auth_tail = ""
        self._auth_code_ctx = ""
        self._auth_osc: str | None = None
        self._auth_skip_osc = False
        self._auth_label = False
        self._auth_escape = ""
        self._auth_last: dict[str, str] = {}

    @staticmethod
    def _reap_zombies() -> None:
        while True:
            try:
                wpid, _ = os.waitpid(-1, os.WNOHANG)
                if wpid <= 0:
                    break
            except ChildProcessError:
                break
            except Exception:
                break

    def spawn(self) -> None:
        self._reap_zombies()
        master_fd, slave_fd = pty.openpty()
        self._set_winsize(slave_fd, self.rows, self.cols)

        env = os.environ.copy()
        env["PATH"] = str(HOME_DIR / ".local/bin") + os.pathsep + os.environ.get("PATH", os.defpath)
        env["TERM"] = "xterm-256color"
        env["COLORTERM"] = "truecolor"
        env["LANG"] = "en_US.UTF-8"
        env["MUSE_NO_AUTO_UPDATE"] = "1"
        # 无桌面服务器环境下阻止 muse login 按回车尝试调用本地浏览器报错
        env.setdefault("BROWSER", "/bin/true")
        env = self.exit_router.build_cli_env(env, self.exit_router.pty_exit_id, pty_mode=True)

        env["HOME"] = str(HOME_DIR)
        ea.environment(env, self.engine, self.account)
        os.makedirs(self.cwd, exist_ok=True)

        pid = os.fork()
        if pid == 0:
            try:
                os.setsid()
                fcntl.ioctl(slave_fd, termios.TIOCSCTTY, 0)
                os.dup2(slave_fd, 0)
                os.dup2(slave_fd, 1)
                os.dup2(slave_fd, 2)
                if slave_fd > 2:
                    os.close(slave_fd)
                if master_fd > 2:
                    os.close(master_fd)
                os.chdir(self.cwd)
                env.setdefault("PS1", "bash-5.1$ ")
                os.execvpe("/bin/bash", ["/bin/bash", "--noprofile", "--norc", "-i"], env)
            except Exception:
                os._exit(1)

        os.close(slave_fd)
        fl = fcntl.fcntl(master_fd, fcntl.F_GETFL)
        fcntl.fcntl(master_fd, fcntl.F_SETFL, fl | os.O_NONBLOCK)
        self.master_fd = master_fd
        self.pid = pid

        if self.initial_cmd:
            os.write(master_fd, (self.initial_cmd + "\n").encode("utf-8"))

    @staticmethod
    def _set_winsize(fd: int, rows: int, cols: int) -> None:
        winsize = struct.pack("HHHH", rows, cols, 0, 0)
        fcntl.ioctl(fd, termios.TIOCSWINSZ, winsize)

    def resize(self, rows: int, cols: int) -> None:
        if self.master_fd is not None and not self._closed:
            self.rows = max(10, min(int(rows), 150))
            self.cols = max(30, min(int(cols), 320))
            try:
                self._set_winsize(self.master_fd, self.rows, self.cols)
            except Exception:
                pass

    def write(self, data: str | bytes) -> None:
        if self.master_fd is None or self._closed:
            return
        raw = data.encode("utf-8") if isinstance(data, str) else data
        try:
            os.write(self.master_fd, raw)
        except Exception:
            pass

    @staticmethod
    def _valid_auth_url(url: str) -> bool:
        allowed_domains = (
            "openai.com",
            "anthropic.com",
            "claude.ai",
            "google.com",
            "antigravity.google",
            "accounts.google",
            "copilot.tencent.com",
            "copilot.qq.com",
            "kimi.com",
            "moonshot.cn",
            "moonshot.ai",
            "meta.com",
            "facebook.com",
        )
        blocked_substrings = ("/docs", "/help", "/changelog", "/privacy", "/terms", "moonshotai.github.io")

        try:
            parts = urlsplit(url)
            host = parts.hostname or ""
        except ValueError:
            return False
        if any(word in url.lower() for word in blocked_substrings):
            return False
        if host == "accounts.google.com" and parts.path.startswith("/o/oauth2/"):
            params = parse_qs(parts.query)
            if not {"client_id", "redirect_uri", "response_type"} <= params.keys():
                return False
        return any(host == domain or host.endswith("." + domain) for domain in allowed_domains) or (
            host == "github.com" and parts.path.startswith("/login")
        )

    def _auth_plain(self, text: str, hints: dict[str, str]) -> None:
        raw_new = text
        text = self._auth_tail + text
        clean = CHARSET_ESC_RE.sub("", strip_ansi(text))
        for match in URL_RE.finditer(clean):
            url = match[0].rstrip(".,);]")
            # 分片末尾的句点也可能在域名中间，等下一片确认链接边界。
            if match.end() == len(clean):
                continue
            if self._valid_auth_url(url):
                hints["url"] = url
        for match in DEVICE_CODE_RE.finditer(clean):
            if match.end() < len(clean) and not match[0].startswith(("HTTP", "UTF")):
                hints["code"] = match[0]
        # 独立维护跨分片的短上下文窗口，支持识别 muse login 换行输出的 6~12 位无连字符/有连字符设备码
        code_window = (self._auth_code_ctx + CHARSET_ESC_RE.sub("", strip_ansi(raw_new)))[-320:]
        for match in MUSE_PROMPT_CODE_RE.finditer(code_window):
            cand = match.group(1)
            alnum_len = len(cand.replace("-", ""))
            if 6 <= alnum_len <= 12 and not cand.startswith(("HTTP", "UTF")):
                hints["code"] = cand
        self._auth_code_ctx = code_window[-192:]
        tail = text[-AUTH_WINDOW:]
        self._auth_tail = tail.rsplit(None, 1)[-1] if tail and not tail[-1].isspace() else ""

    def extract_auth_hints(self, chunk_text: str) -> dict[str, str] | None:
        text = self._auth_escape + chunk_text
        self._auth_escape = ""
        hints: dict[str, str] = {}
        osc_url = ""
        while text:
            if self._auth_osc is not None:
                # OSC 8 的目标和结束符都可能跨片，收齐后再解析，不取显示文字。
                end = OSC_END.search(text)
                if not end and text.endswith("\x1b"):
                    text, self._auth_escape = text[:-1], "\x1b"
                payload = text[:end.start()] if end else text
                if len(self._auth_osc) + len(payload) > AUTH_WINDOW:
                    self._auth_skip_osc = True
                if not self._auth_skip_osc:
                    self._auth_osc += payload
                if not end:
                    break
                if not self._auth_skip_osc:
                    fields = self._auth_osc.split(";", 2)
                    if len(fields) == 3 and fields[0] == "8":
                        target = fields[2]
                        self._auth_label = bool(target)
                        if URL_RE.fullmatch(target) and self._valid_auth_url(target):
                            osc_url = target
                self._auth_osc, self._auth_skip_osc = None, False
                text = text[end.end():]
            else:
                plain, opener, text = text.partition("\x1b]")
                if not opener and plain.endswith("\x1b"):
                    plain, self._auth_escape = plain[:-1], "\x1b"
                if not self._auth_label:
                    self._auth_plain(plain + (" " if opener else ""), hints)
                if opener:
                    self._auth_osc = ""
        if osc_url:
            hints["url"] = osc_url
        if "url" in hints and self._auth_last.get("url", "").startswith(hints["url"]):
            del hints["url"]
        updated = self._auth_last | hints
        if updated != self._auth_last:
            self._auth_last = updated
            return updated.copy()
        return None

    def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        if self.master_fd is not None:
            try:
                os.close(self.master_fd)
            except Exception:
                pass
            self.master_fd = None
        if self.pid is not None:
            try:
                os.killpg(os.getpgid(self.pid), signal.SIGTERM)
            except Exception:
                try:
                    os.kill(self.pid, signal.SIGTERM)
                except Exception:
                    pass
            try:
                os.waitpid(self.pid, os.WNOHANG)
            except Exception:
                pass
            self.pid = None
        self._reap_zombies()
        try:
            loop = asyncio.get_running_loop()
            loop.call_later(0.25, self._reap_zombies)
        except RuntimeError:
            pass
