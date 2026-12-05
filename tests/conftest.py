import os
import sys
import tempfile
from pathlib import Path


project = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(project))
test_root = tempfile.TemporaryDirectory(prefix='tailai-tests-')
os.environ['HUB_APP_ROOT'] = test_root.name
# 账号选择属于原数据库，临时测试库使用自己的账号索引。
os.environ.pop('TAILAI_ENGINE_ACCOUNTS', None)
(Path(test_root.name) / 'static').symlink_to(project / 'static', target_is_directory=True)

for key in tuple(os.environ):
    if key.startswith(('TAILAI_DEFAULT_SUBAGENT', 'TAILAI_PARENT_', 'TAILAI_SUBAGENT_',
                       'TAILAI_THREAD_', 'TAILAI_MESSAGE_')):
        os.environ.pop(key, None)
