"""一次运行的追加收件箱。只在运行器所在的事件循环修改，不跨轮转交。"""
import re
from copy import deepcopy


OPENAI_PROTOCOLS = ('openai', 'responses', 'openai-responses')
OPENAI_FAMILY_RE = re.compile(r'^(gpt-|o\d|codex-|chatgpt-)')

def adapter_for(engine):
    return 'app-server' if engine == 'codex' else 'one-shot'


def channel_cli_preference(protocol, model) -> str:
    if protocol == 'anthropic':
        return 'claude'
    if protocol in OPENAI_PROTOCOLS:
        name = str(model or '').strip().lower().rsplit('/', 1)[-1]
        if protocol in ('responses', 'openai-responses') or OPENAI_FAMILY_RE.match(name):
            return 'codex'
        return 'pi'
    raise ValueError('不支持的子代理协议')


class TurnControl:
    def __init__(self, turn_id, adapter, publish):
        self.id = turn_id
        self.adapter = adapter
        self.publish = publish
        self.items = {}
        self.waiting = []
        self.send_native = None
        self.closed = False

    @property
    def supports_steer(self):
        return self.adapter != 'one-shot'

    def submit(self, key, text, attachments):
        if key in self.items:
            if self.items[key]['text'] != text:
                raise ValueError('重复的追加请求标识')
            return self.items[key]
        if self.closed or not self.supports_steer:
            raise RuntimeError('当前轮已结束或不接受追加，请选择排队发送')
        if len(self.waiting) >= 32:
            raise RuntimeError('等待接收的追加过多，请稍后发送')
        self.items[key] = dict(id=key, text=text, attachments=attachments, status='waiting')
        self.waiting.append(key)
        self.changed()
        if self.send_native:
            self.flush_native()
        return self.items[key]

    def changed(self):
        self.publish(deepcopy(list(self.items.values())))

    def take(self):
        keys, self.waiting = self.waiting, []
        return [self.items[k] for k in keys]

    def flush_native(self):
        for item in self.take():
            try:
                self.send_native(item)
            except Exception as exc:
                self.resolve(item, str(exc))

    def resolve(self, item, error=None):
        if item['status'] == 'waiting':
            item['status'] = 'accepted' if error is None else 'failed'
            if error is not None:
                item['error'] = error or '引擎拒绝追加'
            self.changed()

    def close(self, reason='当前轮已结束，引擎未确认追加'):
        self.closed = True
        self.send_native = None
        self.waiting.clear()
        changed = False
        for item in self.items.values():
            if item['status'] == 'waiting':
                item.update(status='failed', error=reason)
                changed = True
        if changed:
            self.changed()


def instruction_text(item):
    paths = ['.tailai_uploads/' + a['rel_path'] for a in item['attachments']]
    return '\n'.join([item['text'], *paths])
