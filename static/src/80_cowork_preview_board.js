/**
 * 80_cowork_preview_board.js
 * 协作助手 Skills 管理 + 工作区实时文件预览 + 并行子代理任务看板
 */
(() => {
  'use strict';

  /* ==================== 协作助手 Skills ==================== */

  const coworkState = { assistantId: null, enabledSkills: [], disabledSkills: [], loaded: false };

  // 从后端同步当前会话的协作助手配置
  async function loadCoworkState() {
    if (!state.activeThreadId) return;
    try {
      const threadId = state.activeThreadId;
      const d = (await apiFetch('/api/threads/' + encodeURIComponent(threadId) + '/cowork')) || {};
      if (threadId !== state.activeThreadId) return;
      coworkState.assistantId = d.assistant_id || null;
      coworkState.enabledSkills = d.enabled_skills || [];
      coworkState.disabledSkills = d.disabled_skills || [];
      coworkState.loaded = true;
    } catch (e) { /* 网络抖动时保留本地态 */ }
  }

  // 保存协作助手配置（无会话时暂存草稿）
  async function saveCoworkState() {
    const payload = { assistant_id: coworkState.assistantId, enabled_skills: coworkState.enabledSkills, disabled_skills: coworkState.disabledSkills };
    if (!state.activeThreadId) {
      state.draftCowork = payload;
      showToast('已暂存助手配置（会话保存后生效）');
      return;
    }
    try {
      await apiFetch('/api/threads/' + encodeURIComponent(state.activeThreadId) + '/cowork',
        { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      showToast('助手配置已保存');
    } catch (e) { showToast('助手配置保存失败'); }
  }

  // 更新顶栏协作助手胶囊按钮
  function syncCoworkChip() {
    const btn = document.getElementById('coworkChipBtn');
    if (!btn) return;
    const active = coworkState.assistantId && coworkState.enabledSkills.length;
    const text = document.getElementById('coworkChipText');
    if (text) text.textContent = active ? (coworkState.assistantId || '助手') + ' · ' + coworkState.enabledSkills.length + ' 技能' : '技能';
    btn.title = active ? '当前会话助手：' + (coworkState.assistantId || '助手') + ' · 已启用 ' + coworkState.enabledSkills.length + ' 个技能' : '当前会话助手预设与三层 Skills';
    btn.classList.toggle('is-active', !!active);
  }

  const SKILL_LAYERS = [['all', '全部'], ['builtin', '内置'], ['custom', '自定义'], ['workspace', '工作区']];
  // 技能图层的中文展示映射
  const SKILL_LAYER_LABELS = { builtin: '内置', custom: '自定义', workspace: '工作区' };

  // 打开助手与 Skills 管理弹窗
  async function openCoworkSkillsSheet() {
    openSheet('助手与技能', '<div class="cowork-skills-loading">加载中…</div>', true);
    let assistants = [], skills = [];
    const wsDir = (state.selectedWorkspace && state.selectedWorkspace.dir) || '';
    try {
      const [a, s] = await Promise.all([
        apiFetch('/api/assistants'),
        apiFetch('/api/skills?workspace_dir=' + encodeURIComponent(wsDir))
      ]);
      assistants = Array.isArray(a) ? a.filter(Boolean) : [];
      skills = Array.isArray(s) ? s.filter(Boolean) : [];
    } catch (e) { showToast('助手或技能加载失败'); return; }
    const ui = { assistantId: coworkState.assistantId || (assistants[0] && assistants[0].id) || null, layer: 'all', keyword: '', detailId: null };
    const byId = id => skills.find(s => s.id === id);
    const visible = () => {
      const kw = ui.keyword.trim().toLowerCase();
      return skills.filter(s => (ui.layer === 'all' || s.layer === ui.layer) && (!kw || ((s.name || '') + ' ' + (s.description || '')).toLowerCase().includes(kw)));
    };

    function render() {
      const rows = visible().map(s => {
        const on = coworkState.enabledSkills.includes(s.id) && !coworkState.disabledSkills.includes(s.id);
        return '<div class="skill-row' + (ui.detailId === s.id ? ' is-detail' : '') + '">' +
          '<label class="skill-check"><input type="checkbox" data-toggle="' + esc(s.id) + '"' + (on ? ' checked' : '') + '> ' +
          '<span class="skill-name">' + esc(s.name || s.id) + '</span><span class="skill-layer">' + esc(SKILL_LAYER_LABELS[s.layer] || s.layer || '') + '</span></label>' +
          '<div class="skill-row-actions"><button type="button" class="soft-btn is-sm" data-detail="' + esc(s.id) + '">详情</button>' +
          (s.layer === 'custom' ? '<button type="button" class="soft-btn is-sm is-danger" data-del="' + esc(s.id) + '">删除</button>' : '') + '</div></div>';
      }).join('');
      const detail = ui.detailId ? byId(ui.detailId) : null;
      const html = '<div class="cowork-subhead"><button type="button" class="cowork-back-btn" id="coworkSkillsBackBtn">← 返回扩展与自动化</button><span class="cowork-subhead-hint">管理当前会话助手预设与三层 Skills</span></div>' +
        '<div class="cowork-skills">' +
        (assistants.length > 0 ? '<div class="assistant-caps">' + assistants.map(a =>
          '<button type="button" class="caps' + (a.id === ui.assistantId ? ' is-active' : '') + '" data-asst="' + esc(a.id) + '">' + esc(a.name || a.id) + '</button>').join('') + '</div>' : '') +
        '<div class="skill-filter">' + SKILL_LAYERS.map(l =>
          '<button type="button" class="caps' + (ui.layer === l[0] ? ' is-active' : '') + '" data-layer="' + l[0] + '">' + l[1] + '</button>').join('') +
          '<input type="search" class="skill-kw" placeholder="搜索技能…" value="' + esc(ui.keyword) + '">' +
          '<button type="button" id="skillNewBtn" class="soft-btn is-sm is-accent">新建自定义</button></div>' +
        '<div class="skill-list">' + (rows || '<div class="empty">暂无匹配技能</div>') + '</div>' +
        (detail ? '<pre class="skill-detail">' + esc(detail.content || detail.description || '') + '</pre>' : '') + '</div>';
      openSheet('助手与技能', html, true);
      // 返回「扩展与自动化」设置页
      const backBtn = document.getElementById('coworkSkillsBackBtn');
      if (backBtn) backBtn.onclick = () => { if (typeof openSettingsSheet === 'function') openSettingsSheet('cowork'); };
      document.querySelectorAll('[data-asst]').forEach(b => b.onclick = () => {
        ui.assistantId = coworkState.assistantId = b.dataset.asst;
        saveCoworkState().then(syncCoworkChip); render();
      });
      document.querySelectorAll('[data-layer]').forEach(b => b.onclick = () => { ui.layer = b.dataset.layer; render(); });
      const kw = document.querySelector('.skill-kw');
      // 搜索重绘后恢复焦点与光标，避免每输入一个字就失焦
      if (typeof ui.caret === 'number') {
        kw.focus();
        kw.setSelectionRange(ui.caret, ui.caret);
        ui.caret = null;
      }
      kw.oninput = () => { ui.keyword = kw.value; ui.caret = kw.selectionStart; render(); };
      document.querySelectorAll('[data-toggle]').forEach(cb => cb.onchange = () => {
        const id = cb.dataset.toggle;
        if (cb.checked) {
          if (!coworkState.enabledSkills.includes(id)) coworkState.enabledSkills.push(id);
          coworkState.disabledSkills = coworkState.disabledSkills.filter(x => x !== id);
        } else {
          coworkState.enabledSkills = coworkState.enabledSkills.filter(x => x !== id);
          if (!coworkState.disabledSkills.includes(id)) coworkState.disabledSkills.push(id);
        }
        saveCoworkState().then(syncCoworkChip);
      });
      document.querySelectorAll('[data-detail]').forEach(b => b.onclick = () => { ui.detailId = b.dataset.detail; render(); });
      document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
        if (!confirm('确认删除该自定义技能？')) return;
        try {
          await apiFetch('/api/skills/custom/' + encodeURIComponent(b.dataset.del), { method: 'DELETE' });
          skills = skills.filter(s => s.id !== b.dataset.del); showToast('技能已删除'); render();
        } catch (e) { showToast('删除失败'); }
      });
      document.getElementById('skillNewBtn').onclick = async () => {
        const name = prompt('自定义技能名称：');
        if (!name || !name.trim()) return;
        try {
          const created = await apiFetch('/api/skills/custom', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: name.trim(), content: prompt('技能内容（Markdown）：') || '' }) });
          skills.push(created); showToast('技能已创建'); render();
        } catch (e) { showToast('创建失败'); }
      };
    }
    render();
  }

  /* ==================== 多标签实时文件预览 ==================== */

  const preview = { tabs: [], active: 0, tree: [], tools: { office_cli: false, libreoffice: false }, timer: null, autoSync: false, treeFilter: '' };
  const esc = s => escapeHtml(s == null ? '' : String(s));
  function stopPreviewTimer() { if (preview.timer) { clearInterval(preview.timer); preview.timer = null; } }

  // 根据扩展名推断文件类型
  function fileKind(rel) {
    const ext = (rel.split('.').pop() || '').toLowerCase();
    if (ext === 'md' || ext === 'markdown') return 'markdown';
    if (ext === 'html' || ext === 'htm') return 'html';
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'].includes(ext)) return 'image';
    if (ext === 'pdf') return 'pdf';
    if (['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'].includes(ext)) return 'office';
    if (ext === 'csv') return 'csv';
    if (ext === 'diff' || ext === 'patch') return 'diff';
    return 'code';
  }

  // 打开实时预览弹窗
  async function openPreviewSheet(initialRelPath) {
    preview.tabs = []; preview.active = 0; preview.autoSync = false;
    stopPreviewTimer(); renderPreviewShell();
    await Promise.all([
      apiFetch('/api/preview/tree').then(t => { preview.tree = Array.isArray(t) ? t : []; }).catch(() => {}),
      apiFetch('/api/preview/tools').then(t => { preview.tools = t || preview.tools; }).catch(() => {})
    ]);
    renderPreviewShell();
    if (initialRelPath) openPreviewTab(initialRelPath);
  }

  function openPreviewTab(rel) {
    const i = preview.tabs.findIndex(t => t.rel === rel);
    if (i >= 0) { preview.active = i; renderPreviewShell(); return; }
    preview.tabs.push({ rel, kind: fileKind(rel), etag: null, mtime: null, body: null, mode: 'render', history: null, revision: null });
    preview.active = preview.tabs.length - 1;
    renderPreviewShell(); reloadPreviewTab();
  }
  const activeTab = () => preview.tabs[preview.active] || null;

  // 重载当前标签内容
  async function reloadPreviewTab() {
    const tab = activeTab();
    if (!tab) return;
    try {
      const d = (await apiFetch('/api/preview/file?path=' + encodeURIComponent(tab.rel))) || {};
      tab.body = d; tab.etag = d.etag || null; tab.mtime = d.mtime_ns || null;
    } catch (e) { tab.body = { error: '加载失败' }; }
    renderPreviewShell();
  }

  // 自动同步：仅激活标签，etag 变化才重载；弹窗隐藏或页面切后台即停
  function ensurePreviewTimer() {
    stopPreviewTimer();
    if (!preview.autoSync) return;
    preview.timer = setInterval(async () => {
      const ov = document.getElementById('sheetOverlay');
      if ((ov && ov.hidden) || document.hidden) { stopPreviewTimer(); return; }
      const tab = activeTab();
      if (!tab || tab.mode === 'edit') return;
      try {
        const st = await apiFetch('/api/preview/stat?path=' + encodeURIComponent(tab.rel));
        if (tab.etag != null && st.etag !== tab.etag) reloadPreviewTab();
      } catch (e) { /* 单次失败忽略 */ }
    }, 3000);
  }

  function renderPreviewBody(tab) {
    if (!tab) return '<div class="preview-empty">从左栏选择文件开始预览</div>';
    if (!tab.body) return '<div class="preview-empty">加载中…</div>';
    if (tab.body.error) return '<div class="preview-empty">' + esc(tab.body.error) + '</div>';
    const raw = '/api/preview/raw?path=' + encodeURIComponent(tab.rel) + '&t=' + Date.now();
    const editable = ['code', 'diff', 'markdown', 'html'].includes(tab.kind);
    if (editable && tab.mode === 'edit')
      return '<textarea class="preview-editor" id="previewEditor">' + esc(tab.body.content || '') + '</textarea>';
    switch (tab.kind) {
      case 'markdown': return '<div class="preview-md">' + (tab.body.rendered_html || renderMarkdown(tab.body.content || '', 'preview-md')) + '</div>';
      case 'html': return '<iframe class="preview-frame" sandbox="allow-scripts" src="' + raw + '"></iframe>';
      case 'image': return '<img class="preview-img" src="' + raw + '" alt="' + esc(tab.rel) + '">';
      case 'pdf': return '<iframe class="preview-frame" src="' + raw + '"></iframe>';
      case 'office': return '<iframe class="preview-frame" src="/api/preview/office-pdf?path=' + encodeURIComponent(tab.rel) + '"></iframe>';
      case 'csv': {
        const rows = tab.body.csv_rows || [];
        return '<div class="preview-csv-wrap"><table class="preview-csv"><thead><tr>' +
          (rows[0] || []).map(c => '<th>' + esc(c) + '</th>').join('') + '</tr></thead><tbody>' +
          rows.slice(1).map(rw => '<tr>' + rw.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') +
          '</tbody></table></div>';
      }
      default: return '<pre class="preview-code"><code>' + esc(tab.body.content || '') + '</code></pre>';
    }
  }

  function renderHistory(tab) {
    const items = (Array.isArray(tab.history) ? tab.history.filter(Boolean) : []).map(h =>
      '<div class="prev-item" data-rev="' + esc(h.commit || h.rev || '') + '"><span class="prev-msg">' + esc(h.message || '') +
      '</span><span class="prev-time">' + esc(h.time || '') + '</span></div>').join('');
    const diff = tab.revision ? '<pre class="preview-code prev-diff">' + esc(tab.revision.diff || tab.revision.content || '') + '</pre>' : '';
    return '<div class="prev-panel"><div class="prev-list">' + (items || '<div class="empty">无历史版本</div>') + '</div>' + diff + '</div>';
  }

  function renderPreviewShell() {
    const kw = preview.treeFilter.toLowerCase();
    const treeRows = [];
    (function walk(nodes, depth) {
      (Array.isArray(nodes) ? nodes.filter(Boolean) : []).forEach(n => {
        const match = !kw || (n.rel || '').toLowerCase().includes(kw);
        if (n.type === 'dir') {
          if (match || depth < 6) {
            treeRows.push('<div class="ptree-dir" style="padding-left:' + depth * 12 + 'px">' + esc(n.name) + '</div>');
            walk(n.children, depth + 1);
          }
        } else if (match) {
          treeRows.push('<div class="ptree-file' + (activeTab() && activeTab().rel === n.rel ? ' is-active' : '') +
            '" style="padding-left:' + depth * 12 + 'px" data-open="' + esc(n.rel) + '">' + esc(n.name) + '</div>');
        }
      });
    })(preview.tree, 0);
    const tab = activeTab();
    const tabBar = preview.tabs.map((t, i) =>
      '<button type="button" class="ptab' + (i === preview.active ? ' is-active' : '') + '" data-tab="' + i + '">' +
      esc(t.rel.split('/').pop()) + '<span class="ptab-x" data-close="' + i + '">×</span></button>').join('');
    const editable = tab && ['code', 'diff', 'markdown', 'html'].includes(tab.kind);
    const opBar = tab ?
      '<button type="button" id="pvRefresh">刷新</button>' +
      '<button type="button" id="pvAuto" class="' + (preview.autoSync ? 'is-on' : '') + '">自动同步</button>' +
      (editable ? '<button type="button" id="pvToggle">' + (tab.mode === 'edit' ? '预览' : '编辑') + '</button>' : '') +
      (tab.mode === 'edit' ? '<button type="button" id="pvSave">保存</button>' : '') +
      '<button type="button" id="pvHistory">版本历史</button>' : '';
    const toolsBadge = '<span class="tool-badge' + (preview.tools.office_cli ? ' ok' : '') + '">OfficeCLI</span>' +
      '<span class="tool-badge' + (preview.tools.libreoffice ? ' ok' : '') + '">LibreOffice</span>';
    const html = '<div class="preview-board"><div class="preview-left">' +
      '<div class="preview-tools">' + toolsBadge + '</div>' +
      '<input type="search" id="pvTreeSearch" placeholder="搜索文件…" value="' + esc(preview.treeFilter) + '">' +
      '<div class="ptree">' + (treeRows.join('') || '<div class="empty">空目录</div>') + '</div></div>' +
      '<div class="preview-right"><div class="ptabs">' + (tabBar || '<span class="empty">从左栏选择文件</span>') + '</div>' +
      '<div class="pops">' + opBar + '</div><div class="pbody">' + renderPreviewBody(tab) + '</div>' +
      (tab && tab.history ? renderHistory(tab) : '') + '</div></div>';
    openSheet('工作区实时预览', html, true);
    document.querySelectorAll('[data-open]').forEach(el => el.onclick = () => openPreviewTab(el.dataset.open));
    const search = document.getElementById('pvTreeSearch');
    if (search) search.oninput = () => { preview.treeFilter = search.value; renderPreviewShell(); };
    document.querySelectorAll('[data-tab]').forEach(el => el.onclick = e => {
      if (e.target.dataset.close !== undefined) return;
      preview.active = +el.dataset.tab; renderPreviewShell();
    });
    document.querySelectorAll('[data-close]').forEach(el => el.onclick = e => {
      e.stopPropagation();
      preview.tabs.splice(+el.dataset.close, 1);
      preview.active = Math.min(preview.active, Math.max(0, preview.tabs.length - 1));
      renderPreviewShell();
    });
    const bind = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
    bind('pvRefresh', reloadPreviewTab);
    bind('pvAuto', () => { preview.autoSync = !preview.autoSync; ensurePreviewTimer(); renderPreviewShell(); });
    bind('pvToggle', () => { const t = activeTab(); if (t) { t.mode = t.mode === 'edit' ? 'render' : 'edit'; renderPreviewShell(); } });
    bind('pvSave', savePreviewTab);
    bind('pvHistory', loadPreviewHistory);
    document.querySelectorAll('[data-rev]').forEach(el => el.onclick = () => loadPreviewRevision(el.dataset.rev));
  }

  async function savePreviewTab() {
    const tab = activeTab(), editor = document.getElementById('previewEditor');
    if (!tab || !editor) return;
    try {
      await apiFetch('/api/preview/file', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: tab.rel, content: editor.value, expected_mtime_ns: tab.mtime }) });
      showToast('已保存'); tab.mode = 'render'; reloadPreviewTab();
    } catch (e) { showToast(e.status === 409 ? '文件已被修改，请刷新后再保存' : '保存失败'); }
  }

  async function loadPreviewHistory() {
    const tab = activeTab();
    if (!tab) return;
    try {
      tab.history = await apiFetch('/api/preview/git-history?path=' + encodeURIComponent(tab.rel)); tab.revision = null; renderPreviewShell();
    } catch (e) { showToast('历史加载失败'); }
  }

  async function loadPreviewRevision(rev) {
    const tab = activeTab();
    if (!tab || !rev) return;
    try {
      tab.revision = await apiFetch('/api/preview/git-revision?path=' + encodeURIComponent(tab.rel) + '&rev=' + encodeURIComponent(rev)); renderPreviewShell();
    } catch (e) { showToast('版本加载失败'); }
  }

  /* ==================== 并行子代理任务看板 ==================== */

  // 打开子代理任务看板
  async function openSubagentBoardSheet() {
    if (!state.activeThreadId) { showToast('请先打开一个云端会话'); return; }
    openSheet('子代理任务看板', '<div class="board-loading">加载中…</div>', true);
    let data;
    try {
      data = (await apiFetch('/api/threads/' + encodeURIComponent(state.activeThreadId) + '/subagent-board')) || {};
    } catch (e) { showToast('看板加载失败'); return; }
    const stats = data.stats || {};
    const lanes = [['running', '运行中'], ['review', '回交主审'], ['done', '已完成'], ['failed', '失败']];
    const cards = Array.isArray(data.tasks) ? data.tasks.filter(Boolean) : [];
    const statCard = (l, v) => '<span class="bstat"><em>' + l + '</em>' + esc(v == null ? 0 : v) + '</span>';
    const renderCard = (t, depth) => {
      const kids = (Array.isArray(t.children) ? t.children.filter(Boolean) : []).map(c => renderCard(c, depth + 1)).join('');
      return '<div class="bcard" data-run="' + esc(t.run_id || '') + '" style="margin-left:' + depth * 14 + 'px">' +
        '<div class="btitle">' + esc(t.title || t.run_id || '') + '</div><div class="bmeta">' +
        '<span class="badge st-' + esc(t.status || '') + '">' + esc(t.status || '') + '</span>' +
        (t.files_changed ? '<span>变更 ' + esc(t.files_changed) + '</span>' : '') +
        (t.duration_ms != null ? '<span>' + Math.round(t.duration_ms / 1000) + 's</span>' : '') +
        (t.cost != null ? '<span>' + esc(t.cost) + '</span>' : '') + '</div>' + kids + '</div>';
    };
    const laneHtml = lanes.map(l => {
      const items = cards.filter(t => t.lane === l[0] || (l[0] === 'review' && t.status === 'awaiting_review'));
      return '<div class="blane"><div class="blane-title">' + l[1] + '（' + items.length + '）</div>' +
        (items.map(t => renderCard(t, 0)).join('') || '<div class="empty">暂无任务</div>') + '</div>';
    }).join('');
    const html = '<div class="board"><div class="bstats">' +
      statCard('总计', stats.total) + statCard('运行中', stats.running) + statCard('回交主审', stats.review) +
      statCard('已完成', stats.done) + statCard('失败', stats.failed) + statCard('变更文件', stats.files_changed) +
      statCard('耗时(s)', stats.duration_ms != null ? Math.round(stats.duration_ms / 1000) : 0) +
      statCard('费用', stats.cost != null ? stats.cost : 0) + '</div>' +
      '<div class="blanes">' + laneHtml + '</div></div>';
    openSheet('子代理任务看板', html, true);
    document.querySelectorAll('[data-run]').forEach(el => el.onclick = () => {
      const runId = el.dataset.run;
      closeSheet();
      if (runId && typeof openSubagent === 'function') openSubagent(runId);
    });
  }

  /* ==================== 导出 ==================== */

  window.syncCoworkChip = syncCoworkChip;
  window.openCoworkSkillsSheet = openCoworkSkillsSheet;
  window.openPreviewSheet = openPreviewSheet;
  window.openSubagentBoardSheet = openSubagentBoardSheet;
  window.CoworkPreviewBoard = { coworkState, loadCoworkState, syncCoworkChip, openCoworkSkillsSheet, openPreviewSheet, openSubagentBoardSheet, stopPreviewTimer };
})();
