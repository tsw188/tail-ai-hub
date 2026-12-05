"""在本地从首条用户消息提炼简短主题，不传送对话内容。"""
import re

_LEAD = re.compile(r'^(?:你好[呀啊]?|您好|麻烦你?|能不能|可不可以|可以帮我|请问|请你?|帮我|我想要?|我希望|我需要|最好(?:能)?|(?:现在)?你(?:先)?(?:仔细)?看一下|(?:然后|还有|以及|另外)|(?:could you|can you|please|i would like to)\b)[ ，,：:]*', re.I)
_ACTION = re.compile(r'修复|排查|检查|实现|添加|新增|改成|配置|总结|解释|对比|优化|分析|设计|部署|无法|失败|报错|异常|不能|如何|为什么|清空|刷新|删除|\b(?:fix|debug|configure|compare|explain|add|design|error)\b', re.I)
_FILLER = re.compile(r'^(?:你|我)?(?:先|再|仔细)?(?:看|查|检查|了解|讨论|改)(?:一下|一看)(?:吧)?$|^(?:是这样的|新功能|查看附件|看看|谢谢|你能理解吗|能懂吗|还需要改动的一点是)$')


def first_turn_title(text: str, attachments=None) -> str:
    raw = re.split(r'\n本轮附件(?:（相对于当前工作区）)?[：:]', text[:8192], 1)[0]
    raw = re.sub(r'```[\s\S]*?(?:```|$)', ' ', raw)
    plain = '\n'.join(line for line in raw.splitlines() if not line.lstrip().startswith('>'))
    candidates = []
    for chunk in re.split(r'[\n。！？!?；;，]|,\s+|\.\s+|(?:并且|同时还要)', plain):
        phrase = chunk.strip(' \t#>*-`：:')
        while phrase and (shorter := _LEAD.sub('', phrase, count=1).strip()) != phrase:
            phrase = shorter
        phrase = re.sub(r'(?:可以吗|好吗|谢谢你?|一下吧|改一下|是什么|的问题)[.。？?！! ]*$', '', phrase).strip(' .：:、')
        if not phrase or _FILLER.fullmatch(phrase):
            continue
        phrase = re.sub(r'^(?:把|将)(.+?)(?:换成|改成)(.+)$', r'\1改为\2', phrase)
        phrase = re.sub(r'^为什么(.+)$', r'\1原因', phrase)
        phrase = re.sub(r'^(.+?)怎么(?:只有|才)(.+)$', r'\1数量受限', phrase)
        score = 3 * bool(_ACTION.search(phrase)) + bool(len(phrase) >= 5) - 3 * bool(re.search('新功能$|一点是$|^(?:比如|参考一下)', phrase))
        candidates.append((score, phrase))
    if not candidates:
        names = [str(a.get('name') or '').split('/')[-1] for a in attachments or []]
        return ('查看附件：' + names[0][:20]) if names and names[0] else '消息讨论'
    # 保留两个独立的任务；不把背景、寒暄或复述拼到标题后面。
    ranked = sorted(enumerate(candidates), key=lambda item: -item[1][0])
    i, (_, topic) = ranked[0]
    for j, (score, extra) in ranked[1:]:
        if score >= 3 and len(topic) + len(extra) <= 27 and extra not in topic and topic not in extra:
            topic = '与'.join([topic, extra] if i < j else [extra, topic]); break
    if len(topic) > 32:
        short = topic[:31].rstrip()
        if short[-1:].isascii() and topic[31].isascii() and ' ' in short:
            short = short.rsplit(' ', 1)[0]
        return short + '…'
    return topic
