/**
 * 81_cowork_mcp_cli_cron.js
 * MCP 配置中心 / CLI 自动发现 / Cron 速填助手
 * 统一导出：openMcpCenterSheet、openCliDiscoverySheet、openCronHelperSheet
 */
(function () {
  'use strict';

  // ===== 通用小工具 =====
  const qs = (sel, root) => (root || document).querySelector(sel);
  const qsa = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function btn(text, cls, onClick) {
    const b = el('button', cls || 'soft-btn', text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  // 统一返回「扩展与自动化」的导航条；按钮刻意不带 soft-btn，避免干扰页面按钮选择器
  function makeBackBar(hintText) {
    const bar = el('nav', 'cowork-subhead');
    bar.setAttribute('aria-label', '扩展子面板导航');
    const back = el('button', 'cowork-back-btn', '← 返回扩展与自动化');
    back.type = 'button';
    back.addEventListener('click', () => {
      if (typeof openSettingsSheet === 'function') openSettingsSheet('cowork');
    });
    const hint = el('span', 'cowork-subhead-hint', hintText || '');
    bar.append(back, hint);
    return bar;
  }

  // 统一的「标签 + 控件」字段容器
  function makeField(labelText, control, wide = false) {
    const field = el('label', 'mcp-field' + (wide ? ' is-wide' : ''));
    field.appendChild(el('span', 'field-label', labelText));
    if (control) field.appendChild(control);
    return field;
  }

  // 统一的两列表单网格
  function makeFormGrid(cls) {
    return el('div', cls || 'mcp-form-grid');
  }

  function buildKvRows(container, keyLabel, valLabel, dataObj) {
    container.innerHTML = '';
    const addRow = (k, v) => {
      const row = el('div', 'kv-row');
      const ki = el('input', 'soft-input');
      ki.placeholder = keyLabel;
      ki.value = k || '';
      ki.style.fontSize = '16px';
      const vi = el('input', 'soft-input');
      vi.placeholder = valLabel;
      vi.value = v || '';
      vi.style.fontSize = '16px';
      const del = btn('删除', 'soft-btn is-sm is-danger danger', () => row.remove());
      row.append(ki, vi, del);
      container.appendChild(row);
    };
    if (dataObj) Object.entries(dataObj).forEach(([k, v]) => addRow(k, v));
    if (!container.children.length) addRow('', '');
    const add = btn('+ 添加一行', 'soft-btn is-sm kv-add-btn', () => addRow('', ''));
    container.appendChild(add);
    return () => {
      const obj = {};
      qsa('.kv-row', container).forEach((r) => {
        const [ki, vi] = qsa('input', r);
        if (ki.value.trim()) obj[ki.value.trim()] = vi.value;
      });
      return obj;
    };
  }

  function collectTargets(root) {
    return qsa('input[type="checkbox"][data-target]', root)
      .filter((c) => c.checked)
      .map((c) => c.dataset.target);
  }

  const MCP_TARGET_IDS = ['claude', 'codex', 'gemini', 'kimi', 'workbuddy'];
  const discoveredCliCache = { items: [], custom_clis: [] };

  function partitionMcpTargets(selectedTargets) {
    const currentState = typeof state === 'undefined' ? {} : state;
    const selected = new Set((Array.isArray(selectedTargets) ? selectedTargets : [])
      .map((id) => String(id).toLowerCase()));
    const knownClis = [
      ...(Array.isArray(currentState.engines) ? currentState.engines : []),
      ...[discoveredCliCache, currentState.cliDiscovery, currentState.cliDiscoveryCache, currentState.discoveredClis]
        .flatMap((cache) => [
          ...(Array.isArray(cache?.items) ? cache.items : []),
          ...(Array.isArray(cache?.custom_clis) ? cache.custom_clis : [])
        ])
    ];
    // 只有明确标记 installed === false 且未被当前服务勾选的目标才收起；旧 mock 缺字段时保持主区展示。
    const missingIds = new Set(knownClis
      .filter((cli) => cli && cli.installed === false)
      .map((cli) => String(cli.id || cli.name || '').toLowerCase()));
    const primary = [];
    const missing = [];
    MCP_TARGET_IDS.forEach((id) => {
      (selected.has(id) || !missingIds.has(id) ? primary : missing).push(id);
    });
    return { primary, missing };
  }

  // ===== 1. MCP 配置中心 =====
  async function openMcpCenterSheet() {
    openSheet('MCP 配置中心', '<div class="mcp-loading">加载中…</div>', true);
    const body = qs('#sheetBody');
    let servers = [];

    const refresh = async () => {
      const data = (await apiFetch('/api/mcp/servers')) || {};
      servers = Array.isArray(data.servers) ? data.servers.filter(Boolean) : [];
      render();
    };

    const render = () => {
      body.innerHTML = '';
      body.appendChild(makeBackBar('集中维护传输方式、环境变量与目标 CLI'));

      const top = el('div', 'section-toolbar');
      top.append(
        btn('探测并导入本机 MCP', 'solid-btn', async () => {
          showToast('正在探测…');
          await apiFetch('/api/mcp/import-detected', { method: 'POST' });
          showToast('探测完成');
          await refresh();
        }),
        btn('新建 MCP', 'soft-btn', () => showEditForm())
      );
      body.appendChild(top);

      if (!servers.length) {
        body.appendChild(el('div', 'empty-tip', '暂无 MCP 配置，点击「新建」或「探测」添加。'));
        return;
      }

      const list = el('div', 'card-list');
      servers.forEach((sv) => {
        const card = el('div', 'card');
        const head = el('div', 'card-head');
        head.innerHTML = `<strong>${escapeHtml(sv.name)}</strong>` +
          `<span class="badge">${escapeHtml(sv.transport)}</span>` +
          `<span class="badge">${escapeHtml(sv.target_cli || '通用')}</span>`;
        card.appendChild(head);

        // 命令 / URL 摘要单独成行，避免挤在标题里
        const summary = sv.command || sv.url;
        if (summary) {
          card.appendChild(el('div', 'card-sub mono', summary));
        }

        const actions = el('div', 'card-actions');
        const toggle = btn(sv.enabled ? '已启用' : '已停用', sv.enabled ? 'solid-btn is-sm small' : 'soft-btn is-sm small', async () => {
          await apiFetch(`/api/mcp/servers/${encodeURIComponent(sv.id)}/toggle`, { method: 'POST' });
          await refresh();
        });
        const edit = btn('编辑', 'soft-btn is-sm small', () => showEditForm(sv));
        const del = btn('删除', 'soft-btn is-sm small is-danger danger', async () => {
          if (!confirm(`确认删除「${sv.name}」？`)) return;
          await apiFetch(`/api/mcp/servers/${encodeURIComponent(sv.id)}`, { method: 'DELETE' });
          await refresh();
        });
        actions.append(toggle, edit, del);
        card.appendChild(actions);
        list.appendChild(card);
      });
      body.appendChild(list);
    };

    const showEditForm = (sv) => {
      const wrap = el('div', 'form-wrap');
      const idI = el('input', 'soft-input');
      idI.placeholder = '唯一标识（如 filesystem）';
      idI.value = sv ? sv.id : '';
      idI.style.fontSize = '16px';
      const nameI = el('input', 'soft-input');
      nameI.placeholder = '显示名称';
      nameI.value = sv ? sv.name : '';
      nameI.style.fontSize = '16px';
      const transI = el('select', 'soft-input');
      ['stdio', 'sse', 'http'].forEach((t) => {
        const o = el('option', '', t);
        o.value = t;
        if (sv && sv.transport === t) o.selected = true;
        transI.appendChild(o);
      });
      const cmdI = el('input', 'soft-input');
      cmdI.placeholder = '命令（stdio 时填写，如 npx -y @modelcontextprotocol/server-filesystem）';
      cmdI.value = sv ? (sv.command || '') : '';
      cmdI.style.fontSize = '16px';
      const urlI = el('input', 'soft-input');
      urlI.placeholder = 'URL（sse/http 时填写）';
      urlI.value = sv ? (sv.url || '') : '';
      urlI.style.fontSize = '16px';

      // 基础字段两列自适应排布，命令与 URL 独占整行
      const fieldGrid = makeFormGrid('mcp-form-grid');
      fieldGrid.append(
        makeField('ID', idI),
        makeField('名称', nameI),
        makeField('传输协议', transI),
        makeField('命令', cmdI, true),
        makeField('URL', urlI, true)
      );

      const envWrap = el('div', 'kv-wrap');
      const getEnv = buildKvRows(envWrap, '变量名', '变量值', sv ? sv.env : null);
      const envBlock = el('div', 'mcp-block');
      envBlock.append(el('div', 'field-label', '环境变量'), envWrap);

      const targetsWrap = el('div', 'mcp-targets');
      const { primary, missing } = partitionMcpTargets(sv?.targets);
      const appendTarget = (container, t) => {
        const label = el('label', 'chip-label');
        const cb = el('input', '');
        cb.type = 'checkbox';
        cb.dataset.target = t;
        if (sv && Array.isArray(sv.targets) && sv.targets.includes(t)) cb.checked = true;
        label.append(cb, ' ' + t);
        container.appendChild(label);
      };
      const primaryWrap = el('div', 'checkbox-group');
      primary.forEach((t) => appendTarget(primaryWrap, t));
      targetsWrap.appendChild(primaryWrap);
      if (missing.length) {
        const fold = el('details', 'cli-missing-fold mcp-missing-targets');
        fold.open = false;
        fold.appendChild(el('summary', '', `未安装 CLI（${missing.length}）`));
        const missingWrap = el('div', 'checkbox-group');
        missing.forEach((t) => appendTarget(missingWrap, t));
        fold.appendChild(missingWrap);
        targetsWrap.appendChild(fold);
      }
      const targetsBlock = el('div', 'mcp-block');
      targetsBlock.append(el('div', 'field-label', '目标 CLI'), targetsWrap);

      const dryBtn = btn('试跑预览 (dry_run)', 'soft-btn', async () => {
        const payload = buildPayload();
        payload.dry_run = true;
        showToast('试跑中…');
        const data = (await apiFetch('/api/mcp/servers', { method: 'POST', body: JSON.stringify(payload) })) || {};
        showToast(data.ok ? '试跑成功' : ('试跑失败：' + (data.error || '未知')));
      });
      const saveBtn = btn('保存', 'solid-btn', async () => {
        const payload = buildPayload();
        const url = sv ? `/api/mcp/servers/${encodeURIComponent(sv.id)}` : '/api/mcp/servers';
        const method = sv ? 'PUT' : 'POST';
        await apiFetch(url, { method, body: JSON.stringify(payload) });
        showToast('保存成功');
        await refresh();
      });
      const cancelBtn = btn('取消', 'soft-btn', () => render());

      const buildPayload = () => ({
        id: idI.value.trim(),
        name: nameI.value.trim(),
        transport: transI.value,
        command: cmdI.value.trim() || undefined,
        url: urlI.value.trim() || undefined,
        env: getEnv(),
        targets: collectTargets(targetsWrap)
      });

      const syncBtn = btn('同步到各 CLI', 'solid-btn', async () => {
        showToast('同步中…');
        const data = (await apiFetch('/api/mcp/sync', { method: 'POST' })) || {};
        const out = el('div', 'sync-result');
        (Array.isArray(data.results) ? data.results.filter(Boolean) : []).forEach((r) => {
          const line = el('div', 'sync-line');
          line.innerHTML = `<strong>${escapeHtml(r.cli)}</strong>：` +
            `${r.ok ? '成功' : '失败'} ` +
            `${r.backup_path ? '（备份：' + escapeHtml(r.backup_path) + '）' : ''}` +
            `${r.error ? ' — ' + escapeHtml(r.error) : ''}`;
          out.appendChild(line);
        });
        body.appendChild(out);
        showToast('同步完成');
      });

      // 底部动作行：空占位 + 四枚按钮保持直接相邻兄弟，供既有选择器命中
      const actionRow = el('div', 'mcp-action-row');
      actionRow.append(el('div', 'form-actions', ''), dryBtn, saveBtn, cancelBtn, syncBtn);

      wrap.append(
        el('h4', '', sv ? '编辑 MCP' : '新建 MCP'),
        fieldGrid,
        envBlock,
        targetsBlock,
        actionRow
      );
      body.innerHTML = '';
      body.append(makeBackBar('配置 MCP 服务并同步到目标 CLI'), wrap);
    };

    await refresh();
  }

  // ===== 2. CLI / ACP 自动发现 =====
  async function openCliDiscoverySheet() {
    openSheet('CLI / ACP 自动发现', '<div class="loading">加载中…</div>', true);
    const body = qs('#sheetBody');

    const refresh = async (force) => {
      const [builtinRes, discRes] = await Promise.all([
        apiFetch('/api/builtin-agent'),
        apiFetch('/api/cli-discovery' + (force ? '?force=1' : ''))
      ]);
      const builtin = builtinRes || {};
      const discovery = discRes || {};
      discoveredCliCache.items = Array.isArray(discovery.items) ? discovery.items.filter(Boolean) : [];
      discoveredCliCache.custom_clis = Array.isArray(discovery.custom_clis) ? discovery.custom_clis.filter(Boolean) : [];
      render(builtin, discovery);
    };

    const render = (builtin, discovery) => {
      body.innerHTML = '';
      body.appendChild(makeBackBar('管理零配置内置 Agent 与本机已安装 CLI'));

      // 零配置内置默认 Agent
      const builtinCard = el('div', 'card');
      builtinCard.innerHTML = '<h4>零配置内置默认 Agent</h4>';
      const builtinReady = Boolean(builtin.configured || builtin.enabled);
      const status = el('div', 'status-line', '当前状态：' + (builtinReady ? '已启用' : '未启用') +
        (builtin.model ? ' / 模型：' + builtin.model : ''));
      builtinCard.appendChild(status);

      const presetWrap = el('div', 'chip-group');
      const fallbackPresets = [
        { k: 'openai', n: 'OpenAI' },
        { k: 'deepseek', n: 'DeepSeek' },
        { k: 'openrouter', n: 'OpenRouter' },
        { k: 'anthropic_compat', n: 'Anthropic' },
        { k: 'siliconflow', n: '硅基流动' },
        { k: 'gemini_openai', n: 'Gemini' },
        { k: 'moonshot', n: 'Moonshot' },
        { k: 'zhipu', n: '智谱 GLM' }
      ];
      const presets = Array.isArray(builtin.presets) && builtin.presets.length
        ? builtin.presets.map((p) => ({ k: p.id, n: p.name }))
        : fallbackPresets;
      let selectedPreset = builtin.preset_id || builtin.provider || '';
      presets.forEach((p) => {
        const chip = btn(p.n, selectedPreset === p.k ? 'solid-btn chip' : 'soft-btn chip', () => {
          selectedPreset = p.k;
          qsa('.chip', presetWrap).forEach((c) => c.className = 'soft-btn chip');
          chip.className = 'solid-btn chip';
        });
        presetWrap.appendChild(chip);
      });
      builtinCard.appendChild(presetWrap);

      const keyI = el('input', 'soft-input');
      keyI.placeholder = 'API Key（留空则仅更新模型）';
      keyI.type = 'password';
      keyI.style.fontSize = '16px';
      const modelI = el('input', 'soft-input');
      modelI.placeholder = '模型名（可选，如 gpt-5.4）';
      modelI.value = builtin.model || '';
      modelI.style.fontSize = '16px';
      const baseI = el('input', 'soft-input');
      baseI.placeholder = 'Base URL（可选）';
      baseI.value = builtin.base_url || '';
      baseI.style.fontSize = '16px';

      const saveBuiltin = btn('保存并启用', 'solid-btn', async () => {
        const presetId = selectedPreset || 'openai';
        const payload = { preset_id: presetId, provider: presetId };
        if (keyI.value.trim()) payload.api_key = keyI.value.trim();
        if (modelI.value.trim()) payload.model = modelI.value.trim();
        if (baseI.value.trim()) payload.base_url = baseI.value.trim();
        await apiFetch('/api/builtin-agent', { method: 'POST', body: JSON.stringify(payload) });
        showToast('已保存');
        await refresh();
        if (typeof loadBootstrap === 'function') await loadBootstrap();
      });

      const builtinGrid = makeFormGrid('cli-builtin-grid');
      builtinGrid.append(
        makeField('API Key', keyI),
        makeField('模型', modelI),
        makeField('Base URL', baseI)
      );
      const builtinActions = el('div', 'cli-builtin-actions');
      builtinActions.appendChild(saveBuiltin);
      builtinCard.append(builtinGrid, builtinActions);
      body.appendChild(builtinCard);

      // 两层 CLI / ACP 自动发现
      const discCard = el('div', 'card');
      discCard.innerHTML = '<h4>两层 CLI / ACP 自动发现</h4>';
      const topBar = el('div', 'section-toolbar');
      topBar.append(
        btn('重新扫描', 'soft-btn', () => refresh(true)),
        btn('登记自定义 CLI', 'soft-btn', () => showCustomForm())
      );
      discCard.appendChild(topBar);

      const hasRealSchema = Array.isArray(discovery.items);
      const renderCliRow = (c, isLegacyMock) => {
        const row = el('div', 'cli-row');
        const info = el('span', 'cli-info');
        const isCore = c.tier === 'core';
        const isCustom = Boolean(c.custom || c.tier === 'custom' || c.source === 'custom');
        info.innerHTML = `<strong>${escapeHtml(c.name || c.id || '')}</strong>` +
          `${c.version ? ' v' + escapeHtml(c.version) : ''}` +
          `${isCore ? ' <span class="badge">核心</span>' : ''}` +
          `${c.acp ? ' <span class="badge acp">ACP</span>' : ''}` +
          `${isCustom ? ' <span class="badge custom">自定义</span>' : ''}`;
        const actions = el('span', 'cli-actions');
        if (!isLegacyMock && isCore) {
          actions.appendChild(el('span', 'subtle-tag is-ok', '已自动接入'));
        } else if (!isLegacyMock && c.installed === false) {
          actions.appendChild(el('span', 'subtle-tag', '未安装'));
        } else {
          const toggle = btn(c.enabled ? '已启用' : '已停用', c.enabled ? 'solid-btn is-sm small' : 'soft-btn is-sm small', async () => {
            await apiFetch(`/api/cli-discovery/toggle`, {
              method: 'POST',
              body: JSON.stringify({ cli_id: c.id || c.name, name: c.name, enabled: !c.enabled })
            });
            await refresh();
            if (typeof loadBootstrap === 'function') await loadBootstrap();
          });
          actions.appendChild(toggle);
        }
        if (isCustom) {
          actions.appendChild(btn('删除', 'soft-btn is-sm small is-danger danger', async () => {
            if (!confirm('确认删除自定义项？')) return;
            await apiFetch(`/api/cli-discovery/custom/${encodeURIComponent(c.id || c.name)}`, { method: 'DELETE' });
            await refresh();
            if (typeof loadBootstrap === 'function') await loadBootstrap();
          }));
        }
        // 可执行路径作为名称下方的副行，让右侧操作标签始终水平右对齐
        if (c.binary_path) {
          info.appendChild(el('div', 'cli-path mono', c.binary_path));
        }
        row.append(info, actions);
        return row;
      };

      const list = el('div', 'cli-list');
      if (hasRealSchema) {
        const allItems = [
          ...discovery.items.filter(Boolean),
          ...(Array.isArray(discovery.custom_clis) ? discovery.custom_clis.filter(Boolean) : [])
        ];
        const installedRows = allItems.filter((c) => c.installed);
        const missingRows = allItems.filter((c) => !c.installed);
        if (installedRows.length) {
          installedRows.forEach((c) => list.appendChild(renderCliRow(c, false)));
        } else {
          list.appendChild(el('div', 'empty-tip', '当前未在本机 PATH 扫描到已安装的 CLI。'));
        }
        discCard.appendChild(list);
        if (missingRows.length) {
          const fold = document.createElement('details');
          fold.className = 'setting-fold cli-missing-fold';
          const sum = document.createElement('summary');
          sum.innerHTML = `未安装的可发现目录 <span class="gen-count">${missingRows.length}</span>`;
          const missingList = el('div', 'cli-list');
          missingRows.forEach((c) => missingList.appendChild(renderCliRow(c, false)));
          fold.append(sum, missingList);
          discCard.appendChild(fold);
        }
      } else {
        const cores = Array.isArray(discovery.cores) ? discovery.cores.filter(Boolean) : [];
        const extras = Array.isArray(discovery.extras) ? discovery.extras.filter(Boolean) : [];
        [...cores, ...extras].forEach((c) => list.appendChild(renderCliRow(c, true)));
        discCard.appendChild(list);
      }
      body.appendChild(discCard);

      const showCustomForm = () => {
        // 重复点击时先移除旧表单，避免叠出多份
        const stale = qs('#cliCustomForm', body);
        if (stale) stale.remove();

        const wrap = el('div', 'form-wrap');
        wrap.id = 'cliCustomForm';

        const idI = el('input', 'soft-input');
        idI.placeholder = '唯一标识（小写字母/数字/连字符，如 my-cli）';
        idI.style.fontSize = '16px';
        const nameI = el('input', 'soft-input');
        nameI.placeholder = 'CLI 名称';
        nameI.style.fontSize = '16px';
        const pathI = el('input', 'soft-input');
        pathI.placeholder = '可执行路径（如 /usr/local/bin/my-cli）';
        pathI.style.fontSize = '16px';

        const customGrid = makeFormGrid('mcp-form-grid');
        customGrid.append(
          makeField('标识', idI),
          makeField('名称', nameI),
          makeField('可执行路径', pathI, true)
        );

        const acpCb = el('input', '');
        acpCb.type = 'checkbox';
        const acpLabel = el('label', 'chip-label cli-custom-acp');
        acpLabel.append(acpCb, ' 标记为 ACP');

        const addBtn = btn('登记', 'solid-btn', async () => {
          const rawName = nameI.value.trim();
          const rawId = (idI.value.trim() || rawName.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, ''));
          const binary = pathI.value.trim();
          await apiFetch('/api/cli-discovery/custom', {
            method: 'POST',
            body: JSON.stringify({
              id: rawId,
              name: rawName || rawId,
              binary,
              path: binary,
              protocol: acpCb.checked ? 'acp' : 'headless',
              acp: acpCb.checked
            })
          });
          showToast('已登记');
          await refresh();
          if (typeof loadBootstrap === 'function') await loadBootstrap();
        });
        const cancelBtn = btn('取消', 'soft-btn', () => wrap.remove());

        const customActions = el('div', 'cli-custom-actions');
        customActions.append(addBtn, cancelBtn);

        wrap.append(el('h4', '', '登记自定义 CLI'), customGrid, acpLabel, customActions);
        body.appendChild(wrap);
        // 平滑滚动到新表单，避免用户还要手动查找
        if (typeof wrap.scrollIntoView === 'function') {
          wrap.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      };
    };

    await refresh();
  }

  // ===== 3. Cron 速填助手 =====
  async function openCronHelperSheet() {
    openSheet('Cron 速填助手', '<div class="loading">加载中…</div>', true);
    const body = qs('#sheetBody');

    const data = (await apiFetch('/api/cron/presets')) || {};
    const presets = Array.isArray(data.presets) ? data.presets.filter(Boolean) : [];

    body.innerHTML = '';
    body.appendChild(makeBackBar('自然语言转 Cron 表达式并试算触发时间'));

    // 三个输入控件保持固定创建顺序：自然语言、Cron 表达式、任务目标
    const nlInput = el('input', 'soft-input');
    nlInput.placeholder = '用自然语言描述，如「每周一上午9点」「每30分钟」';
    nlInput.style.fontSize = '16px';

    const cronInput = el('input', 'soft-input');
    cronInput.placeholder = 'Cron 表达式（如 0 9 * * 1）';
    cronInput.style.fontSize = '16px';

    const goalInput = el('input', 'soft-input');
    goalInput.placeholder = '任务目标（如「定时备份数据库」）';
    goalInput.style.fontSize = '16px';

    const previewBox = el('div', 'preview-box');
    previewBox.hidden = true;

    async function previewCron() {
      const expr = cronInput.value.trim();
      if (!expr) {
        previewBox.innerHTML = '';
        previewBox.hidden = true;
        return;
      }
      const res = (await apiFetch('/api/cron/preview', {
        method: 'POST',
        body: JSON.stringify({ expr })
      })) || {};
      previewBox.innerHTML = '';
      if (res.description) {
        previewBox.appendChild(el('div', 'desc', '语义：' + escapeHtml(res.description)));
      }
      if (res.next_times && res.next_times.length) {
        const ul = el('ul', 'next-list');
        res.next_times.forEach((t) => {
          ul.appendChild(el('li', '', escapeHtml(t)));
        });
        previewBox.appendChild(ul);
      }
      previewBox.hidden = false;
    }

    const parseBtn = btn('智能解析', 'soft-btn', async () => {
      const parsed = (await apiFetch('/api/cron/parse-natural', {
        method: 'POST',
        body: JSON.stringify({ text: nlInput.value.trim() })
      })) || {};
      if (parsed.expr) {
        cronInput.value = parsed.expr;
        previewCron();
        showToast('已解析：' + parsed.expr);
      } else {
        showToast('解析失败：' + (parsed.error || '未知'));
      }
    });

    const previewBtn = btn('试算', 'soft-btn', previewCron);

    const createBtn = btn('创建定时任务', 'solid-btn', async () => {
      const payload = {
        schedule_kind: 'cron',
        cron_expr: cronInput.value.trim(),
        goal: goalInput.value.trim(),
        workspace_dir: (state.selectedWorkspace && state.selectedWorkspace.path) || ''
      };
      const res = (await apiFetch('/api/dots', { method: 'POST', body: JSON.stringify(payload) })) || {};
      if (res.id) {
        showToast('创建成功');
        footer.appendChild(btn('管理全部定时任务', 'soft-btn', () => openDotsSheet()));
      } else {
        showToast('创建失败：' + (res.error || '未知'));
      }
    });

    // 卡三的底部动作区，创建成功后追加跳转入口
    const footer = el('div', 'cron-footer');
    footer.appendChild(createBtn);

    const makeCard = () => el('div', 'cron-card');

    const makeInlineRow = (control, action) => {
      const row = el('div', 'cron-inline-row');
      row.append(control, action);
      return row;
    };

    const panel = el('div', 'cron-panel');

    // 卡一：常用周期预设
    const presetCard = makeCard();
    const presetTitle = el('div', 'cron-section-title', '常用周期预设');
    const presetWrap = el('div', 'chip-group');
    presets.forEach((p) => {
      const chip = btn(p.label, 'soft-btn chip', () => {
        qsa('.chip', presetWrap).forEach((c) => c.className = 'soft-btn chip');
        chip.className = 'solid-btn chip';
        nlInput.value = p.label;
        cronInput.value = p.expr;
        previewCron();
      });
      presetWrap.appendChild(chip);
    });
    presetCard.append(presetTitle, presetWrap);

    // 卡二：自然语言 + Cron 表达式 + 试算结果
    const scheduleCard = makeCard();
    const nlBlock = el('div', 'cron-field-block');
    nlBlock.append(el('label', 'field-label', '自然语言'), makeInlineRow(nlInput, parseBtn));
    const cronBlock = el('div', 'cron-field-block');
    cronBlock.append(el('label', 'field-label', 'Cron 表达式'), makeInlineRow(cronInput, previewBtn));
    scheduleCard.append(nlBlock, cronBlock, previewBox);

    // 卡三：任务目标 + 创建
    const goalCard = makeCard();
    const goalBlock = el('div', 'cron-field-block');
    goalBlock.append(el('label', 'field-label', '任务目标'), goalInput);
    goalCard.append(goalBlock, footer);

    panel.append(presetCard, scheduleCard, goalCard);
    body.appendChild(panel);
  }

  // ===== 导出 =====
  window.openMcpCenterSheet = openMcpCenterSheet;
  window.openCliDiscoverySheet = openCliDiscoverySheet;
  window.openCronHelperSheet = openCronHelperSheet;
})();
