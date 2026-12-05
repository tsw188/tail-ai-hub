import pytest

from modules.pty_manager import InteractivePtySession


@pytest.fixture
def feed():
    return InteractivePtySession(None).extract_auth_hints


BASE = 'https://accounts.google.com/o/oauth2/v2/auth?client_id=test&redirect_uri=http%3A%2F%2Flocalhost&response_type=code&state='
URL = BASE.ljust(704, 'x')


def test_plain_google_url_split_at_dot(feed):
    prefix = BASE + 'demo&scope=https%3A%2F%2Fwww.googleapis.'
    suffix = 'com%2Fauth%2Faicode'
    assert feed(prefix) is None
    assert feed(suffix + '\r\n') == {'url': prefix + suffix}


@pytest.mark.parametrize('end', ['\x07', '\x1b\\'])
def test_osc_target_not_label(feed, end):
    assert feed('\x1b]8;id=1;' + URL + end + 'Click here to authenticate\x1b]8;;' + end) == {'url': URL}


def test_agy_read_boundary(feed):
    screen = ' ' * 3800 + '\x1b]8;;' + URL + '\x07Click here to authenticate\x1b]8;;\x07' + ' ' * 3000
    assert len(screen[:4095].encode()) == 4095 and len(URL) == 704
    assert feed(screen[:4095]) is None
    assert feed(screen[4095:]) == {'url': URL}


def test_resize_and_changes(feed):
    assert feed('\x1b]8;;' + URL + '\x07Click\x1b]8;;\x07') == {'url': URL}
    assert feed('\x1b[2J\r\n' + URL[:-100] + '\r\n') is None
    assert feed('\x1b]8;;' + URL[:-100] + '\x07Click\x1b]8;;\x07') is None
    assert feed('\x1b') is None
    assert feed(']8;;' + URL + '\x1b') is None
    assert feed('\\Click\x1b]8;;\x07') is None
    assert feed('Code: ABCD-9876\n') == {'url': URL, 'code': 'ABCD-9876'}
    new = URL.replace('client_id=test', 'client_id=new')
    assert feed(new + '\n') == {'url': new, 'code': 'ABCD-9876'}


@pytest.mark.parametrize('query', [
    'client_id=exa\r\nmple&redirect_uri=local&response_type=code',
    'client_id=test&redirect_uri=local&scope=ope\n nid&state=random&response_type=code',
])
def test_wrapped_google_url(feed, query):
    assert feed('Open https://accounts.google.com/o/oauth2/v2/auth?' + query + '\n') is None


@pytest.mark.parametrize('host', ['login.kimi.com', 'auth.openai.com', 'claude.ai', 'meta.com'])
def test_plain_url_waits_for_boundary(feed, host):
    url = 'https://' + host + '/device?key=abcdef'
    assert feed(url[:-3]) is None
    assert feed(url[-3:]) is None
    assert feed('\r\n') == {'url': url}
    assert feed(url + '\r\n') is None
