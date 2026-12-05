from modules.thread_titles import first_turn_title


def test_extract_task_after_greeting_context_and_quote():
    assert first_turn_title('> 上一条回复\n\n你好，我在手机上用这个工作台，能不能帮我修复思考区 Markdown 排版？') == '修复思考区 Markdown 排版'
    assert first_turn_title('Hello! Could you explain the DNS error?') == 'explain the DNS error'


def test_attachment_title_and_length():
    assert first_turn_title('请查看附件。\n\n本轮附件（相对于当前工作区）：\n.tailai_uploads/group/file', [{'name':'报告.pdf'}]) == '查看附件：报告.pdf'
    assert len(first_turn_title('配置' + '参数' * 60)) <= 32

def test_combine_distinct_requests_and_ignore_filler():
    assert first_turn_title('你好，帮我修复附件预览，另外优化对话搜索。谢谢') == '修复附件预览与优化对话搜索'
