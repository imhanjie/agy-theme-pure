// Runs in the workbench renderer. Only owned UI strings are eligible for translation.
function mountLanguage(dictionary, preference, version, normalizePreference, createSettings, pluginVersion, palettes, localize) {
  const previous = window.__agyPureLanguage;
  if (previous?.version === version) {
    previous.sync(preference);
    return;
  }
  previous?.remove();
  const key = 'agy-pure:display-language';
  const originalLang = document.documentElement.getAttribute('lang');
  const attributes = ['aria-label', 'title', 'placeholder', 'aria-description', 'data-tooltip-content', 'data-tooltip', 'data-placeholder', 'data-slot-out'];
  const normalize = text => text.trim().toLowerCase().replace(/…/g, '...').replace(/’/g, "'").replace(/\s+/g, ' ');
  // Translate owned UI fragments before inserting project names, paths or other user data.
  const t = text => localize(current, text);
  const lookup = entries => {
    const words = new Map(Object.entries(entries).map(([from, to]) => [normalize(from), to]));
    return {has: key => words.has(key), get: key => t(words.get(key))};
  };
  const common = lookup(dictionary.ui);
  const pickerDescription = '[data-mention-menu] [data-testid=menu-option-description]';
  const queuedMessages = lookup(dictionary.queuedMessages);
  const overview = lookup(dictionary.overview);
  const review = lookup(dictionary.review);
  const feedbackConfirmation = lookup(dictionary.feedbackConfirmation);
  const settings = lookup(dictionary.settings);
  const original = new WeakMap();
  let pref = preference;
  let current = '';

  try {
    const saved = normalizePreference(JSON.parse(localStorage.getItem(key)), palettes);
    if (saved && saved.time > pref.time) pref = saved;
  } catch { /* local storage can be unavailable in temporary windows */ }

  const settingPage = '.settings-modal-container';
  const archiveToast = '[data-testid="toast-notification"][data-notification-tag^="archive-conversation-"]';
  const archiveText = lookup(dictionary.archiveNotification);
  const excluded = [
    'script', 'style', 'svg', 'code', 'pre', 'kbd', 'samp', 'iframe',
    '[data-agy-plugin-settings]', '.agy-context-card', '[data-agy-account-identity]', '.agy-avatar', '.agy-quota-button', '#agy-quota-panel', '.monaco-editor', '.cm-editor', '.xterm',
    `:is(.prose,.markdown-body):not(${archiveToast} *)`,
    '[data-testid=user-message-content]', '[data-testid=sidecar-logs-content]', '[data-testid=terminal-surface]',
    '[data-testid=transcript-line-text]', '[data-testid=background-task-command]', '[data-testid=ssh-host-project-item]',
    '[data-testid=ssh-connect-host-option] span.truncate', '[data-testid=ssh-config-file-name][tabindex]'
  ].join(',');
  const dynamic = [
    '.agy-sidebar-row', '[data-testid=project-header]', '[data-testid=breadcrumb-segment]', '[data-main-content-header] nav a',
    '[data-testid=user-message-bubble]', '[data-testid=agent-response]', '[data-testid=conversation-navigator]',
    '[data-testid=sidecar-row]', '[data-testid=customization-card]', '[data-testid=model-selector-item]',
    '[data-testid=model-selector-custom-item]', '[data-testid=settings-nav-item-Account]',
    '[data-testid=fastpick] [role=option]', '[data-testid=input-attachment]', '[data-testid=sidecar-detail] h1',
    '[data-testid=sidecar-detail] h2', '[data-testid=sidecar-detail] h3', '[data-testid=sidecar-project-link]',
    '[data-testid=project-selector-item]', '[data-testid=project-selector-github-repo-item]', '[data-testid=branch-pill-label]',
    '[data-testid=featured-carousel-headline]', '[data-testid=featured-carousel-description]', '[data-testid=plugin-suggested-prompt-row]',
    '[data-testid=doc-row-title]', '[data-testid=permission-trigger-command]', '[data-testid=step-plan-item]',
    '[data-testid=webview-prompt-message]', '[data-testid=webview-prompt-origin]', '[data-testid=sidecar-untrusted-doc-link]'
  ].join(',');
  const surfaces = [
    settingPage, '[role=navigation]', '[role=menu]', '[role=menuitem]', '[role=dialog]', '[role=tooltip]', '[role=alert]',
    '[role=status]', '[role=listbox]', 'button', '[role=button]', '[data-testid=fastpick]', '.react-tooltip',
    '.surface-composer-card', '[data-testid=agent-input-box]', '[data-testid=model-selector-panel]',
    '[data-testid=workspace-customizations-view]', '[data-testid=project-customizations-content]', '[data-testid=sidecars-view]',
    '[data-testid=bottom-terminal-panel]', '[data-testid^="toast-"]', '[data-testid=context-menu-popup]',
    '[data-testid=context-menu-submenu-popup]', '[data-testid=inline-permission-in-chat]', '[data-testid=browser-initial-state]',
    '[data-testid=schedule-editor-panel]', '[data-testid=new-sidecar-modal]', '[data-testid=sidecar-detail]',
    'nav[data-testid=plugins-tabs]', '.sticky:has([data-testid=plugins-tabs])', '[data-testid=customizations-marketplace]',
    '[data-testid=customizations-installed]', '[data-testid=plugin-detail-footer]', '[data-testid=side-panel-new-tab-view]',
    '[data-testid=suggested-actions-section]', '[data-testid=home-greeting]', '[data-testid=project-folder-selection-step]',
    '[data-testid=permissions-menu]', '[data-testid=inline-permission-card]', '[data-testid=changed-files-card-header]',
    '[data-testid=side-question-tab-empty]', '[data-testid=terminal-empty]', '[data-testid=post-onboarding-welcome-modal]',
    '[data-testid=sidecar-list-empty]', '[data-testid=conversation-view] .sr-only', '[data-main-content-header]'
  ].join(',');

  const toolWords = lookup(dictionary.tools);
  const approvals = lookup(dictionary.approval);
  const menuWords = lookup(dictionary.menu);
  const hints = lookup(dictionary.hints);
  const menuSurface = '[role=menu],[role=menuitem],[data-testid=context-menu-popup],[data-testid=context-menu-submenu-popup]';
  const markdownControl = 'button[data-testid=markdown-table-menu]';
  const timedSummary = '[data-testid=worked-for-collapsible],[data-testid=progress-updates-collapsible],[data-testid=subagent-group-collapsible]';
  const liveStatus = '[data-testid=agent-loading],[data-testid=ephemeral-tool-status],[data-testid=idle-status-text],[data-testid=live-status-row],[data-testid=tool-group-collapsible] .shimmer-text-content';
  const thinkingStatus = '[data-testid=thinking-collapsible-trigger],.tabular-nums .shimmer-text-content';
  const durationText = duration => duration.replace(/(\d+)h/g,t('$1 小时')).replace(/(\d+)m/g,'$1 分').replace(/(\d+)s/g,'$1 秒');
  const toolSummary = '[data-testid=tool-group-collapsible],[data-testid=ephemeral-tool-status],[data-testid=agent-loading]';
  const approvalPanel = '[data-testid=inline-permission-card],.no-focus-agent-input:has([data-testid=permission-title])';
  const rawData = '[data-testid=permission-trigger-command] .font-mono,[data-testid=permission-app-header],[data-testid=permission-download-details] dd,[data-testid=subagent-permission-source] .truncate';
  const access = new Map(Object.entries({
    'read access to this path':'读取此路径', 'write access to this path':'写入此路径',
    'reading this URL':'读取此网址', 'executing actions on this URL':'在此网址上执行操作',
    'browser downloads from this site':'从此站点下载文件', 'running this command':'运行此命令',
    'running this command outside the sandbox':'在沙盒外运行此命令', 'using this MCP tool':'使用此 MCP 工具',
    'a one-time administrator (UAC) elevation':'此次提升为管理员权限（UAC）', 'access to this resource':'访问此资源'
  }));

  // Keep dynamic entries (e.g. user-named projects in a submenu) verbatim.
  const menuActions = new Set((
    'copy cut paste select-all undo undo-to-here redo rename delete restore remove archive mark-read pin pin-workspace ' +
    'inbox-resolve group-new group-remove project-new project-remove move-to-group move-to-project move-up move-down ' +
    'settings reveal view-debug reply-agent-message feedback-good feedback-bad quote comment share stop telemetry fork split ' +
    'interruptAgent proceedWithPlan reset edit add open-image-in-new-tab'
  ).split(' '));
  const ageUnits = {
    s:'秒', second:'秒', m:'分钟', minute:'分钟', h:'小时', hour:'小时', d:'天', day:'天',
    w:'周', week:'周', mo:'个月', month:'个月', y:'年', year:'年'
  };
  function relativeTime(word) {
    if (word === 'just now') return t('刚刚');
    const match = /^(\d+)(?:\s+(second|minute|hour|day|week|month|year)s?|(mo|[smhdwy])) ago$/.exec(word);
    if (match) return match[1] + ' ' + t(ageUnits[match[2] ?? match[3]]) + t('前');
  }

  function quotaLimit(label) {
    if (label === 'Weekly limit') return t('每周额度');
    if (label === 'Daily limit') return t('每日额度');
    const window = /^(\d+)([smhd]) limit$/.exec(label);
    if (window) return window[1] + ' ' + t(ageUnits[window[2]]) + t('额度');
  }

  function quotaText(el, node, source, word) {
    if (word === 'gemini models' || word === 'claude and gpt models') return settings.get(word);
    // React renders the number and "% left" separately and can update just the number.
    if (/^\d+$/.test(source) && ['% left', '%'].includes(node.nextSibling?.data)) return t('剩余 ') + source;
    if (source === '% left') return '%';
    const percent = /^(\d+)% left$/.exec(source);
    if (percent) return t('剩余 ') + percent[1] + '%';

    // A single-bucket group can put the limit and countdown on the same line.
    const reset = /^(?:(.+), )?resets in (<1m|\d+[dhm](?: \d+[hm])?)$/i.exec(source);
    if (reset) {
      const prefix = reset[1] ? (quotaLimit(reset[1]) ?? reset[1]) + '，' : '';
      if (reset[2] === '<1m') return prefix + t('将在 1 分钟内重置');
      const duration = reset[2].replace(/(\d+)([dhm])/g, (_, n, unit) => n + ' ' + t(ageUnits[unit]));
      return prefix + duration + t('后重置');
    }
    return quotaLimit(source);
  }

  function menuLabel(id, label) {
    if (current === 'en' || typeof label !== 'string') return label;
    if (id === 'message-timestamp') return relativeTime(normalize(label)) ?? label;
    if (!menuActions.has(id) && !/^(?:copy-[a-z-]+|(?:copy|split|fork)-\d+|open-(?:link-)?in-[a-z-]+|link-context-menu-[a-z-]+)$/.test(id)) return label;
    const key = normalize(label);
    return menuWords.get(key) ?? common.get(key) ?? label;
  }

  function approvalTitle(source) {
    const rule = /^Save rule to always allow (.+)\?$/.exec(source);
    const action = rule || /^Allow (.+)\?$/.exec(source);
    if (!action) return;
    const target = t(access.get(action[1])) ?? t('以下操作：「') + action[1] + '」';
    return rule ? t('保存规则，今后始终允许') + target + t('吗？') : t('允许') + target + t('吗？');
  }

  function approvalChoice(node, source) {
    // Antigravity renders the target as <strong> between two React text nodes.
    // Look up its suffix from the original text even after an observer pass.
    const target = node.nextSibling;
    if (target?.nodeName === 'STRONG') {
      const tail = target.nextSibling;
      const suffix = (original.get(tail)?.get('')?.source ?? tail?.textContent ?? '').trim();
      const scope = suffix.includes('this conversation') ? t('当前会话') : t('全局');
      switch (source) {
        case 'Yes, allow downloads from': return suffix === 'for this run' ? t('仅本次允许从') : t('在当前会话中允许从');
        case 'Yes, always allow downloads from': return t('全局始终允许下载，来源：');
        case 'Yes, allow': return t('在当前会话中允许在此网址上执行操作：');
        case 'Yes, always allow': return t('全局始终允许在此网址上执行操作：');
        case "Yes, save rule for '": return t('在') + scope + t('保存规则：');
        case "Yes, and always allow '": return t('在') + scope + t('始终允许：');
      }
    }
    if (node.previousSibling?.nodeName === 'STRONG') {
      if (/^(?:'?(?: in this conversation| globally)|in this conversation|for this run|')$/.test(source)) {
        const prefix = node.previousSibling.previousSibling;
        const text = original.get(prefix)?.get('')?.source ?? prefix?.textContent ?? '';
        return text.includes('downloads from') ? t('下载文件') : '';
      }
    }
    return approvals.get(normalize(source));
  }

  function summaryText(source) {
    const parts = source.split(', ');
    const translated = parts.map(part => toolWords.get(normalize(part)));
    if (translated.every(Boolean)) return translated.join('，');
    const activity = /^(Running|Editing|Reading|Listing|Searching) (.+)$/s.exec(source);
    if (activity) {
      const verbs = {Running:t('正在运行'), Editing:t('正在编辑'), Reading:t('正在读取'), Listing:t('正在列出'), Searching:t('正在搜索')};
      return verbs[activity[1]] + ' ' + activity[2];
    }
  }

  function interactionText(el, node, attr, source, word) {
    // null explicitly exempts dynamic values from the ordinary workbench dictionary.
    if (el.closest(rawData)) return null;
    const hint = el.closest('[role=tooltip],.compact-tooltip,[data-hover-card-popup]');
    if (hint && el.closest('[data-testid^="hover-card-title"],[data-testid=lsp-hover-body],[data-testid=lsp-hover-signature]')) return null;
    const isHint = hint || (attr && ['title','aria-label','aria-description','data-tooltip-content','data-tooltip'].includes(attr));
    if (el.closest('[data-testid=permission-trigger-command]'))
      return !attr && word === 'command:' ? approvals.get(word) : null;
    const option = el.closest('[data-testid^="inline-permission-scope-"],[data-testid=ask-question-option-text],[data-testid=ask-question-option-hover-card]');
    if (option && (el.closest(approvalPanel) || option.dataset.testid === 'ask-question-option-hover-card')) {
      if (el.closest('strong')) return null;
      if (!attr) return approvalChoice(node, source) ?? null;
    }
    if (el.matches('[data-testid=permission-title],[data-testid=inline-permission-card] span.text-compact.font-semibold.leading-snug'))
      return approvals.get(word) ?? approvalTitle(source) ?? null;
    if (!attr && el.closest('[data-testid=permission-download-details] dt,[data-testid=inline-permission-badge],[data-testid=plugin-grant-card] .text-xs'))
      return approvals.get(word);
    if (el.closest(approvalPanel)) {
      if (el.matches('p') || el.closest('[data-testid=inline-permission-error]')) return null;
      if (approvals.has(word)) return approvals.get(word);
      if (word === 'confirm the command is safe to run outside of the sandbox with full network and disk access.')
        return common.get(word);
    }
    if (el.closest(menuSurface)) {
      const item = el.closest('[data-testid^="conversation-group-"],[data-testid^="conversation-project-"]');
      if (item) return null;
      if (overview.has(word)) {
        const trigger = el.closest('[role=menu]')?.getAttribute('aria-labelledby');
        if (trigger && document.getElementById(trigger)?.matches('[data-testid=overview-panel-customize-trigger]'))
          return overview.get(word);
      }
      if (!attr && el.matches('div.pointer-events-none.select-none') &&
          el.closest(menuSurface).querySelector('[data-testid=user-message-undo-menu-item]')) return relativeTime(word);
      return menuWords.get(word) ?? common.get(word);
    }
    const groupPrefix = 'Models within this group: ';
    if (source.startsWith(groupPrefix) && (el.closest(settingPage) ||
        (hint?.matches('.compact-tooltip') && document.querySelector(settingPage + ' span.cursor-pointer[data-tooltip-id]')))) {
      return t('本组模型：') + source.slice(groupPrefix.length);
    }
    if (isHint) {
      if (hint && el.matches('kbd')) return null;
      // The clock and the project name use the same metadata row markup.
      if (!attr && source.startsWith('Updated ') && hint?.hasAttribute('data-hover-card-popup') &&
          el.matches('span.truncate') && el.previousElementSibling?.querySelector('svg path[d^="M618.92-298.92"]')) {
        return t('更新于 ') + source.slice('Updated '.length);
      }
      for (const [prefix, cn] of [['Requires manual confirmation: ', t('需要你手动确认：')], ['Conflicts with your configured Ask permission: ', t('与已配置的「每次询问」规则冲突：')]]) {
        if (source.startsWith(prefix)) return cn + source.slice(prefix.length);
      }
      if (el.matches('[data-testid=input-attachment-remove]') && attr === 'aria-label' && source.startsWith('Remove '))
        return t('移除附件：') + source.slice(7);
      if (hint || el.matches('button,[role=button],[data-tooltip-id]')) {
        const fixed = hints.get(word) ?? menuWords.get(word);
        if (fixed) return fixed;
        const skip = /^Skip \(([^()]+)\), Skip All \(([^()]+)\)$/.exec(source);
        if (skip) return t('跳过（') + skip[1] + t('），全部跳过（') + skip[2] + '）';
        const shortcut = /^(.+) \(([^()]*[⌘⌥⇧⌃]|(?:Enter|Escape|Esc|Tab|Ctrl|Shift|Alt|Cmd))([^()]*)\)$/.exec(source);
        if (shortcut) {
          const key = normalize(shortcut[1]);
          const prefix = hints.get(key) ?? menuWords.get(key) ?? common.get(key);
          if (prefix) return prefix + '（' + shortcut[2] + shortcut[3] + '）';
        }
      }
    }
    if (hint || el.closest(toolSummary + ',[role=status]')) {
      const pending = /^Waiting for approval to (run \(unsandboxed\)|grant administrator access for|download from|read|write|run|use|access)(?:: ([\s\S]+))?$/.exec(source);
      if (pending) {
        const verbs = {read:t('读取'),write:t('写入'),run:t('运行'),use:t('使用'),access:t('访问'),'run (unsandboxed)':t('在沙盒外运行'),'download from':t('从此来源下载'),'grant administrator access for':t('授予管理员权限')};
        return t('等待你批准') + verbs[pending[1]] + (pending[2] ? '：' + pending[2] : '');
      }
      if (word === 'waiting for approval to grant administrator access' || word === 'waiting for your approval') return toolWords.get(word);
    }
    if (el.closest(timedSummary)) {
      const work = /^Worked for ((?:\d+[hms] ?)+)(?: · (\d+) updates?)?$/.exec(source);
      if (work) return t('用时 ') + durationText(work[1]) + (work[2] ? ' · ' + work[2] + t(' 条进展') : '');
      const updates = /^(\d+) updates?$/.exec(source);
      if (updates) return updates[1] + t(' 条进展');
      if (word === 'worked') return t('执行记录');
      if (word === 'working' || word === 'working...') return t('正在处理');
    }
    if (el.closest(toolSummary)) {
      if (el.closest('[data-testid=tool-group-elapsed]'))
        return /^\d+h \d+m \d+s$|^\d+m \d+s$|^\d+s$/.test(source) ? durationText(source) : undefined;
      return summaryText(source);
    }
    const step = el.closest('[data-step-list],[data-step-rows],[data-testid=mcp-tool-step]');
    if (step && !el.closest('.font-mono,.whitespace-pre-wrap,.break-all,a,strong')) {
      const header = el.closest('.group.min-h-8.select-none');
      const caption = el.matches('span.text-secondary-foreground') && el.closest('.hidden-if-empty,[data-testid=mcp-tool-step]');
      if (header || caption || el.matches('[data-testid=browser-subagent-steps-earlier]')) {
        if (header && el.matches('.truncate') && !el.classList.contains('text-secondary-foreground') && el.previousElementSibling) return null;
        const wait = /^Waiting for command completion \(up to (\d+) seconds\)$/.exec(source);
        if (wait) return t('正在等待命令完成，最多等待 ') + wait[1] + t(' 秒');
        return toolWords.get(word);
      }
    }
  }

  function translation(el, value, attr, node) {
    const source = value.trim();
    if (attr && el.matches(markdownControl)) return hints.get(normalize(source)) ?? common.get(normalize(source));
    if (el.closest(excluded) || (el.closest('textarea,[contenteditable=true]') && !attr)) return;
    const word = normalize(source);
    if (!attr && el.closest(archiveToast) && archiveText.has(word)) return archiveText.get(word);
    if (el.closest('.mt-4 > .flex-col.gap-3:has(> .flex-col > .rounded-full > [title])')) {
      // Expanded rows contain user-defined rule, skill, server and tool names.
      if (el.closest('span.truncate')) return;
      if (!attr && el.closest('button')) {
        const show = /^Show (\d+) breakdowns?$/.exec(source);
        if (show) return t('查看 ') + show[1] + t(' 项明细');
        if (source === 'Hide breakdown') return t('收起明细');
        const tools = /^(\d+) tools?$/.exec(source);
        if (tools) return t('查看 ') + tools[1] + t(' 个工具');
        if (source === 'Hide tools') return t('收起工具列表');
      }
      if (!attr && el.matches('.font-medium.text-secondary-foreground') && word === 'other customizations')
        return t('其他自定义项');
      if (!attr && el.matches('.tabular-nums')) {
        const units = {'tokens (':'Token（', '%)':'%）', '(':'（', 'tokens)':'Token）'};
        return Object.hasOwn(units, word) ? units[word] : undefined;
      }
      if (attr === 'title') {
        const segment = /^(.+): ([\d\s.,]+) tokens$/.exec(source);
        if (segment) return (settings.get(normalize(segment[1])) ?? common.get(normalize(segment[1])) ?? segment[1]) + '：' + segment[2] + ' Token';
      }
    }
    if (!attr && el.matches('.settings-modal-container h2 + .text-muted-foreground')) {
      const caption = /^Manage (project|workspace) (folders|resources)( and settings|, agent settings, and permissions)\.$/.exec(source);
      if (caption) {
        const scope = caption[1] === 'project' ? t('项目') : t('工作区');
        const items = caption[2] === 'folders' ? t('文件夹') : t('资源');
        return t('管理') + scope + items + (caption[3].startsWith(',') ? t('、智能体设置和权限。') : t('和设置。'));
      }
    }
    if (!attr && el.closest('[data-mention-menu]')) {
      if (el.matches('[data-testid=menu-section-header]')) {
        if (word === 'browse') return t('浏览');
        if (word === 'recently opened') return t('最近打开');
      }
      const field = el.closest('[data-testid=menu-option-label], [data-testid=menu-option-description]');
      if (field?.parentElement?.matches('[data-testid=menu-category-row]')) {
        const option = pickerOption(field);
        if (!option?.isCategoryOption || option.providerId) return;
        const labels = dictionary.mentionCategories[option.trigger];
        return labels && Object.hasOwn(labels, source) ? t(labels[source]) : undefined;
      }
      if (el.closest('[data-testid=menu-option-description], [data-testid=hover-card-description]')) return;
      // Non-category rows display identifiers (commands, skills, files, etc.).
      // The native picker also splits them into spans to highlight typed matches.
      if (el.closest('[data-testid=menu-option-label], [data-testid=menu-option-trailing-label], [data-testid=hover-card-title], [data-testid=hover-card-subtitle]') &&
          !el.closest('[data-testid=menu-category-row]')) return;
      if (word === 'no matching results') return t('没有匹配的结果');
      if (el.closest('[data-testid=mention-menu-searching-row]')) return word === 'searching...' ? t('正在搜索…') : undefined;
      if (word === 'to exit' && el.closest('[data-testid=mention-menu-footer]')) return t('退出');
    }
    if (!attr && el.closest('[role=menu]') &&
        el.closest('.select-none.flex-col:has(> div > [role=status][aria-live=polite])')) {
      const quota = quotaText(el, node, source, word);
      if (quota !== undefined) return quota;
    }
    if (el.closest('[data-testid=queued-messages-card]')) {
      if (el.closest('[data-queued-msg-id]')) {
        if (!el.closest('button,[role=button]') && !attr) return;
      } else {
        const label = queuedMessages.get(word);
        if (label) return label;
        if (el.matches('[data-testid=queued-messages-status]')) {
          const waiting = /^Waiting on (?:(\d+) subagents?(?: and )?)?(?:(\d+) background tasks?)?(?:: (.+))?$/s.exec(source);
          if (waiting && (waiting[1] || waiting[2])) {
            const [, agents, tasks, titles] = waiting;
            const items = [agents && agents + t(' 个子智能体'), tasks && tasks + t(' 个后台任务')].filter(Boolean);
            return t('等待') + items.join(t('和')) + t('完成') + (titles ? '（' + titles + '）' : '');
          }
        }
        return;
      }
    }
    if (el.closest('[data-testid=conversation-navigator-card]')) {
      if (attr === 'aria-label') {
        const jump = /^Go to turn (\d+) of (\d+)$/.exec(source);
        if (jump) return t('跳转到第 ') + jump[1] + t(' 轮，共 ') + jump[2] + t(' 轮');
      }
      if (!attr && el.matches('.line-clamp-2 > .text-muted-foreground')) {
        if (word === 'no message text') return t('（无内容）');
        if (word === "couldn't load message") return t('无法加载消息');
      }
      if (!attr && word === 'of' && el.closest('.tabular-nums')) return '/';
      if (!attr && el.matches('.sr-only') && word === 'loading...') return t('正在加载…');
      return;
    }
    if (attr === 'aria-label' && el.matches('[data-testid=conversation-navigator-turn]')) {
      const turn = /^Turn (\d+) of (\d+)$/.exec(source);
      if (turn) return t('第 ') + turn[1] + t(' 轮，共 ') + turn[2] + t(' 轮');
    }
    // The ref next to the mode name is repository data, even when named "Branch" or "New".
    if (el.closest('[data-testid=diff-view-mode-detail]') ||
        el.matches('[data-testid=diff-view-mode-option] ~ *')) return;
    if (review.has(word) || source.startsWith('All changes since ')) {
      if (el.matches('[data-testid=diff-view-mode-option], [data-testid=diff-view-mode-trigger] > span:first-child') ||
          (el.matches('.line-clamp-2') && el.closest('[role=option]')?.querySelector('[data-testid=diff-view-mode-option]'))) {
        return review.get(word) ?? (t('与 ') + source.slice('All changes since '.length) + t(' 相比的所有更改'));
      }
      const section = el.closest('[data-testid^="review-changes-section-"]');
      if (section && (section.firstElementChild?.contains(el) || (word === 'no file changes' && el.matches('div.text-muted-foreground.text-sm.px-2'))))
        return review.get(word);
      if (word === 'no changes to review' && el.matches('div.items-center.justify-center') && el.closest('[role=region]'))
        return review.get(word);
    }
    if (el.matches('[data-testid=find-bar-match-count]')) {
      const match = /^(\d+) of (\d+\+?)$/.exec(source);
      return match ? match[1] + ' / ' + match[2] : common.get(word);
    }
    if (attr === 'aria-label' && el.closest('[data-side-panel-body]') &&
        ['review', 'review header', 'review changes'].includes(word)) return hints.get(word) ?? common.get(word);
    if ((!attr && el.matches('.agy-hover-label.opacity-50') && el.closest('[data-testid=overview-panel]')) ||
        (attr === 'aria-label' && el.matches('[data-testid=overview-panel-host-overlay]'))) {
      return overview.get(word) ?? common.get(word);
    }
    if (word === 'new conversation') {
      const button = document.querySelector('[data-testid=new-conversation-button]');
      const tooltipId = el.closest('[role=tooltip]')?.id;
      if (button?.contains(el) || (tooltipId && tooltipId === button?.dataset.tooltipId)) return t('新会话');
    }
    if (word === 'conversations' && el.closest('[data-testid=section-header][data-section-id=standalone] h2'))
      return common.get('recent conversations');
    const sideQuestionName = el.closest('[data-testid=side-question-tab-header-name]');
    if (sideQuestionName) {
      const prefix = 'Edit side question title: ';
      if (attr === 'aria-label' && el === sideQuestionName && source.startsWith(prefix))
        return t('编辑旁支提问标题：') + source.slice(prefix.length);
      return;
    }
    if (el.matches('[data-testid=side-question-tab-header-title],[data-testid=side-question-tab-header-prefix]')) {
      if (source.startsWith('Side Question:')) return t('旁支提问：') + source.slice('Side Question:'.length).trimStart();
      return common.get(word);
    }
    if (word === 'quote' && el.closest('.agy-selection-pill button')) return menuWords.get(word);
    // With text transitions enabled the timer has separate prefix, digit and unit nodes.
    if (/^(?:thinking|thought|for\b|\d*s$)/i.test(source) && el.closest(thinkingStatus)) {
      const timer = /^(Thinking for|Thought for) (\d+)s$/.exec(source);
      if (timer) return (timer[1] === 'Thinking for' ? t('正在思考，已用时 ') : t('已思考 ')) + timer[2] + t(' 秒');
      if (word === 'thinking' || word === 'thought process') return common.get(word);
      if (el.closest('[data-slot]') || el.querySelector(':scope > [data-slot]')) {
        if (word === 'thinking for') return t('正在思考，已用时');
        if (word === 'thought for') return t('已思考');
        if (/^(?:for )?\d*s$/.test(word)) return word.replace(/^for /, t('已用时 ')).replace(/s$/, t(' 秒'));
      }
    }
    if (attr === 'data-slot-out') return;
    if (!attr && feedbackConfirmation.has(word) && el.matches('.animate-fade-in.bg-secondary') &&
        el.closest('[data-testid=conversation-view]')) return feedbackConfirmation.get(word);
    if (!attr && el.matches('span[data-screenshot-volatile][data-tooltip-id]') && el.closest('[data-testid=conversation-view]')) {
      const age = relativeTime(word);
      if (age) return age;
    }
    if (word === 'working' && el.closest(liveStatus)) return t('正在处理');
    if (word === 'new' && el.closest('[data-testid=model-selector-panel]')) return 'New';
    const reviewed = interactionText(el, node, attr, source, word);
    if (reviewed !== undefined) return reviewed ?? undefined;
    if (/^\d+[smhdw]$/.test(word) && el.closest('.agy-row-status')) {
      const units = {s:t('秒'), m:t('分'), h:t('小时'), d:t('天'), w:t('周')};
      return word.slice(0, -1) + units[word.at(-1)];
    }
    if (!attr && el.classList.contains('home-greeting-title')) {
      const forms = [
        [/^Hey (.+), what should we build today\?$/, name => name === 'there' ? t('今天想做点什么？') : name + t('，今天想做点什么？')],
        [/^Welcome back(?:, (.+))?\. Where should we pick up\?$/, name => (name ? name + '，' : '') + t('欢迎回来。想从哪里继续？')],
        [/^Good to see you(?:, (.+))?\. What's next\?$/, name => (name ? name + '，' : '') + '很高兴见到你。接下来想做什么？']
      ];
      for (const [pattern, render] of forms) {
        const match = pattern.exec(source);
        if (match) return render(match[1]);
      }
    }
    const inSettings = settings.has(word);
    if (inSettings && el.closest('[data-modal-shell], [role=dialog]')?.querySelector('[data-testid=confirm-delete-all-user-data]'))
      return settings.get(word);
    const known = inSettings || common.has(word);
    if (!known && !/^(?:no$|yet$|at$|match “$|”\.$|required to |select (?:model|project), current:|agent permissions preset|branch, current:|where the agent runs, current:|details for |add |you have used |your plan:|thinking|thought for |show \d+ earlier steps|\d+ files? changed)/i.test(source)) return;
    if (el.matches('option:not([value])')) return;
    const id = el.closest('[data-testid]')?.dataset.testid;
    // The standalone label has no leading project or warning icon.
    const standalone = id === 'project-selector-trigger' &&
      el.closest('[data-testid]').firstElementChild?.matches('span.truncate');
    if (attr === 'aria-label') {
      const prefixes = {
        'model-selector-trigger': ['Select model, current: ', t('选择模型，当前为')],
        'project-selector-trigger': ['Select project, current: ', t('选择项目，当前为')],
        'branch-pill-trigger': ['Branch, current: ', t('当前分支：')],
        'location-selector-trigger': ['Where the agent runs, current: ', t('智能体运行位置：')],
        'permissions-selector-trigger': ['Agent permissions preset selector, current: ', t('选择智能体权限，当前为')]
      };
      const pair = Object.hasOwn(prefixes, id) && prefixes[id];
      if (pair && source.startsWith(pair[0])) {
        const name = source.slice(pair[0].length);
        if (standalone && name === 'No Project') return pair[1] + common.get('no project');
        const nameIsMode = id === 'permissions-selector-trigger' || id === 'location-selector-trigger';
        return pair[1] + (nameIsMode ? common.get(name.toLowerCase()) || name : name);
      }
    }
    if (id === 'project-selector-trigger' && !attr)
      return standalone && source === 'No Project' ? common.get(word) : undefined;
    if (el.closest('[data-testid=featured-carousel]') && el.closest('a,button')) {
      if (source.startsWith('Details for ')) return t('查看 ') + source.slice(12) + t(' 的详情');
      if (source.startsWith('Add ')) return t('添加 ') + source.slice(4);
    }
    if (id === 'sidecar-list-empty' && !attr) {
      if (el.dataset.testid === id && el.childNodes.length > 2) {
        const nodeIndex = Array.prototype.indexOf.call(el.childNodes, node);
        // One React text node contains the search query, including any dictionary words.
        if (nodeIndex === 0) return t('没有');
        if (nodeIndex === 1 && word === 'automations') return t('定时任务');
        if (word === 'match “' && nodeIndex === 2) return t('匹配“');
        if (word === '”.' && nodeIndex === 4) return '”。';
        return;
      }
      if (word === 'no') return t('暂无');
      if (word === 'yet') return '';
    }
    if (word === 'at' && el.closest('[data-testid*=schedule], [data-testid=new-sidecar-modal]')) return '';
    if (/^required to (create|continue): /i.test(source) && el.closest('[data-testid=new-sidecar-modal]')) {
      const [action, rest] = source.split(': ');
      const fields = rest.split(', ').map(f => ({title:t('标题'),instructions:t('任务指令'),project:t('项目'),name:t('名称'),trigger:t('触发条件')})[f]);
      if (fields.every(Boolean)) return (action.toLowerCase().endsWith('create') ? t('创建') : t('继续')) + t('前请填写') + fields.join('、');
    }
    if (el.closest(settingPage) && word.startsWith('you have used ')) {
      const m = /^You have used some of your (weekly|5-hour) limit, it will fully refresh in (.+)\.$/i.exec(source);
      if (m && /^(?:\d+ (?:days?|hours?|minutes?)(?:, | and )?)+$/.test(m[2])) {
        const duration = m[2].replace(/(\d+) (days?|hours?|minutes?)/g, (_, n, unit) =>
          n + ({d:t(' 天'),h:t(' 小时'),m:t(' 分钟')})[unit[0]]).replace(/, | and /g, ' ');
        return (m[1] === 'weekly' ? t('本周') : t('五小时窗口的')) + t('额度已部分使用，将在 ') + duration + t('后全部恢复。');
      }
    }
    if (word.startsWith('your plan: ') && el.closest(settingPage))
      return t('当前套餐：') + source.slice(11);
    if (el.closest('[data-testid=changed-files-card-header]')) {
      const count = /^(\d+) files? changed$/.exec(source);
      if (count) return t('已更改 ') + count[1] + t(' 个文件');
    }
    if (el.closest('[data-testid=agent-response]') && el.closest('button,[aria-expanded]')) {
      const duration = /^(Thinking for|Thought for) (\d+)s$/.exec(source);
      if (duration) return (duration[1] === 'Thought for' ? t('已思考 ') : t('正在思考，已用时 ')) + duration[2] + t(' 秒');
    }
    if (id === 'browser-subagent-steps-earlier') {
      const earlier = /^Show (\d+) earlier steps?$/.exec(source);
      if (earlier) return t('展开之前的 ') + earlier[1] + t(' 个步骤');
    }
    if (!known) return;
    const inPrefs = el.closest(settingPage);
    const dataContainer = el.closest(dynamic);
    if (dataContainer) {
      // Native actions may be nested inside rows displaying user or third-party content.
      const action = el.closest('button,[role=button],[role=menuitem]');
      const safeAction = action && action !== dataContainer && /(?:-button|-action|-toggle|-trigger|-settings|-review)$/.test(action.dataset.testid || '');
      const chatAction = dataContainer.matches('[data-testid=agent-response],[data-testid=user-message-bubble]') &&
        (el.closest('[data-testid=inline-permission-card],[data-testid=user-message-actions],[data-testid=changed-files-card-header]') ||
         (el.closest('button,[aria-expanded]') && /^(?:copy|copied|good response|bad response|thinking(?:\.\.\.)?|thought process|show|hide|hide earlier steps)$/.test(word)) ||
         (el.matches('h6.sr-only') && ['agent said','agent working','you said'].includes(word)));
      const status = el.matches('.text-secondary-foreground.px-2.py-1') && word === 'user cancelled agent execution.';
      const effort = el.closest('[data-testid=model-selector-effort-option]');
      const tooltip = (attr && ['project settings','more options'].includes(word)) ||
        (word === 'notice' && dataContainer.matches('[data-testid=model-selector-item]') && dataContainer.dataset.modelLabel?.toLowerCase() !== word);
      if (!safeAction && !status && !effort && !tooltip && !chatAction) return;
    }
    if (el.closest('[data-testid^="settings-nav-item-"]')) {
      const tab = el.closest('[data-testid^="settings-nav-item-"]').dataset.testid.slice('settings-nav-item-'.length);
      if (!['General','App','Appearance','Shortcuts','Notifications','Models','Browser','Conversations','Provide Feedback','Developer','Agents','Environments','Running'].includes(tab)) return;
    }
    if (!attr && el.closest('[data-testid=section-header][data-section-id^="convgroup:"]')) return;
    if (!attr && el.closest('[data-testid=model-selector-trigger]') && !/^(?:select model|no model selected|low|medium|high|very high|extra high|minimal)$/.test(word)) return;
    // On project settings pages the large page heading is the editable project name.
    if (!attr && inPrefs && el.closest('h2') && el.closest('.max-w-2xl')?.querySelector('[data-testid=project-customizations-content], [data-testid=delete-project-button]')) return;
    if (!attr && !dataContainer && el.closest('[data-testid=autoscroll-viewport]') &&
        !el.closest('button,[role=button],[role=menu],[data-testid=inline-permission-in-chat],.sr-only') &&
        !(el.matches('.text-secondary-foreground.px-2.py-1') && word === 'user cancelled agent execution.')) return;
    if (!inPrefs && !el.closest(surfaces) && !(attr && el.matches('input,textarea,[contenteditable=true]')) && !el.matches('[aria-label="Go Back"],[aria-label="Go Forward"],[data-agy-history]') &&
        !(word === 'user cancelled agent execution.' && el.matches('.text-secondary-foreground.px-2.py-1'))) return;
    if (word === 'new' && el.closest('[data-testid=customization-new-badge]')) return t('新');
    if (inPrefs && inSettings) return settings.get(word);
    return common.get(word);
  }

  function conversationCounts(text) {
    return text.replace(/(\d+) active conversations?/g, t('$1 个未归档会话'))
      .replace(/(\d+) archived conversations?/g, t('$1 个已归档会话')).replace(' and ', t('和 '));
  }

  function projectDeletionRow(node, el) {
    if (!el.matches('span, strong, [data-testid=delete-project-button]')) return;
    const row = el.closest('.settings-modal-container .justify-between.gap-4');
    if (!row?.querySelector('[data-testid=delete-project-button]')) return;
    // The first strong contains the project or automation name, even when it looks like UI text.
    if (el.matches('strong')) return el.previousElementSibling ? conversationCounts(node.data) : node.data;
    switch (node.data) {
      case 'Delete project': return t('删除项目');
      case 'Delete workspace': return t('删除工作区');
      case 'Delete ': return t('删除');
      case 'project': case 'Project': return t('项目');
      case 'workspace': case 'Workspace': return t('工作区');
      case 'Permanently delete': return t('永久删除 ');
      case ' including ': return t('，同时删除其中的 ');
      case 'This ': return t('此');
      case ' is managed by the': return t('由定时任务“');
      case ' automation and can only be deleted by deleting that automation.': return t('”管理。如需删除，请删除该定时任务。');
      case ' ': return '';
      case '.': return '。';
    }
  }

  // The host renders the noun, name, count and punctuation as separate React nodes.
  // Translate the surrounding fragments verbatim so Chinese punctuation needs no spacer.
  function deleteDialogText(node, el) {
    if (!el.matches('h2,p,p > strong')) return;
    const dialog = el.closest('[data-modal-shell]');
    if (!dialog) return;
    const heading = dialog.querySelector('h2');
    const title = original.get(heading?.firstChild)?.get('')?.source ?? heading?.textContent;
    if (title !== 'Delete Project' && title !== 'Delete Workspace') return;
    if (el === heading) return title === 'Delete Project' ? menuWords.get('delete project') : t('删除工作区');
    const question = dialog.querySelector('p');
    if (el === question) {
      if (node === el.firstChild) return t('确定要删除');
      if (node.nextSibling?.nodeName === 'STRONG') return '“';
      if (node.previousSibling?.nodeName === 'STRONG') return t('”吗？');
      return common.get(normalize(node.data));
    }
    if (el.parentElement === question) return node.data;
    const warning = question?.nextElementSibling;
    if (warning?.tagName !== 'P') return;
    if (el === warning) {
      if (node === el.firstChild) return t('此操作还会永久删除其中的 ');
      if (node.data === 'within it.') return '。';
      if (!node.data.trim()) return '';
    }
    if (el.parentElement === warning) {
      return conversationCounts(node.data);
    }
  }

  function field(node, attr = '', recheck = false) {
    const el = attr ? node : node.parentElement;
    if (!el) return;
    let value = attr ? node.getAttribute(attr) : node.data;
    if (value == null) return;
    const entry = original.get(node)?.get(attr);
    if (entry && value === entry.translated) {
      if (entry.locale === current && !recheck) return;
      value = entry.source;
      if (attr) node.setAttribute(attr, value); else node.data = value;
    }
    if (entry) original.get(node).delete(attr);
    if (current === 'en') return;
    const fragment = attr ? undefined : projectDeletionRow(node, el) ?? deleteDialogText(node, el);
    if (fragment === undefined && !value.trim()) return;
    const result = fragment ?? translation(el, value, attr, node);
    if (result === undefined) return;
    const translated = fragment !== undefined || el.closest('[data-testid=sidecar-list-empty]') ? result : value.replace(/\S(?:[\s\S]*\S)?/, () => result);
    if (translated === value) return;
    if (!original.has(node)) original.set(node, new Map());
    original.get(node).set(attr, {source:value, translated, locale:current});
    if (attr) node.setAttribute(attr, translated); else node.data = translated;
  }

  function pickerOption(el) {
    const row = el.closest('[role=option]');
    const key = row && Object.keys(row).find(k => k.startsWith('__reactFiber$'));
    if (!key) return;
    // The option object belongs to the child rendering the label, below the
    // listbox's option wrapper. Different sources can share a name and text.
    for (let fiber = el.parentElement?.[key]; fiber && fiber.stateNode !== row; fiber = fiber.return) {
      const option = fiber.memoizedProps?.item;
      if (option?.item?.scopeItem) return option;
    }
  }

  function systemCommandOption(el) {
    const option = pickerOption(el);
    const scope = option?.item.scopeItem;
    const info = scope?.value?.info;
    if (scope?.case === 'slashCommand' && info?.type === 1 && !info.plugin && !info.definitionPath)
      return {name:info.name, source:option.customDescription};
    // The host inserts /btw as a recipe with this literal ID.
    if (scope?.case === 'recipe' && scope.value.recipeId === 'btw' && scope.value.title === 'btw')
      return {name:'btw', source:scope.value.description};
  }

  function localizePickerDescription(el) {
    const command = current !== 'en' && systemCommandOption(el);
    const entry = command && dictionary.systemCommandDescriptions[command.name];
    if (entry && entry.source === command.source) el.dataset.agyCommandDescription = t(entry.zh);
    else el.removeAttribute('data-agy-command-description');
  }

  function element(el) {
    if (el.matches(pickerDescription)) localizePickerDescription(el);
    const label = el.getAttribute('aria-label');
    if ((label === 'Go Back' || label === 'Go Forward') && !el.hasAttribute('data-agy-history'))
      el.dataset.agyHistory = label === 'Go Back' ? 'back' : 'forward';
    for (const attr of attributes) if (el.hasAttribute(attr)) field(el, attr);
  }

  function visit(root) {
    if (root.nodeType === Node.TEXT_NODE) { field(root); return; }
    if (root.nodeType !== Node.ELEMENT_NODE) return;
    // Fields on editable controls may have a placeholder; skip only their descendants.
    if (root.closest(excluded)) {
      if (root.matches(markdownControl)) element(root);
      else if (root.closest('.prose,.markdown-body')) root.querySelectorAll(markdownControl).forEach(element);
      return;
    }
    element(root);
    if (root.matches('textarea,[contenteditable=true]')) return;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (node.nodeType === 1 && node.matches(excluded)) {
          if (node.matches('.prose,.markdown-body')) node.querySelectorAll(markdownControl).forEach(element);
          return NodeFilter.FILTER_REJECT;
        }
        if (node.parentElement?.isContentEditable) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    while (walk.nextNode()) {
      if (walk.currentNode.nodeType === 3) field(walk.currentNode);
      else element(walk.currentNode);
    }
  }

  const settingsUI = createSettings(pluginVersion, palettes, () => pref, change => {
    sync({...pref, ...change, time: Math.max(Date.now(), pref.time + 1)});
    window.__agyPureSaveLanguage?.(JSON.stringify(pref));
  }, localize);

  function sync(input) {
    const value = normalizePreference(input, palettes);
    if (!value || value.time < pref.time) return;
    pref = value;
    document.documentElement.dataset.agyPalette = value.palette;
    document.documentElement.dataset.agyFontSmoothing = value.smoothing ? 'on' : 'off';
    document.documentElement.toggleAttribute('data-agy-audio-visualizer', value.audioVisualizer);
    document.documentElement.dataset.agyContextUsage = value.showContextUsage ? 'on' : 'off';
    document.documentElement.dataset.agyOverviewUsage = value.showOverviewUsage ? 'on' : 'off';
    document.documentElement.dataset.agyGeminiQuota = value.showGeminiQuota ? 'on' : 'off';
    settingsUI.update();
    if (value.time) {
      try { const json = JSON.stringify(value); if (localStorage.getItem(key) !== json) localStorage.setItem(key,json); } catch {}
    }
    if (current === value.locale) return;
    current = value.locale;
    document.documentElement.lang = current;
    visit(document.body);
    settingsUI.mount();
  }
  const onStorage = event => {
    if (event.key === key && event.newValue) { try { sync(JSON.parse(event.newValue)); } catch {} }
  };
  sync(pref);
  const observer = new MutationObserver(records => {
    const added = new Set();
    let checkSettings = false;
    for (const record of records) {
      if ((record.target.nodeType === 1 ? record.target : record.target.parentElement)?.closest('[data-agy-plugin-settings]')) continue;
      if (record.type === 'attributes') { element(record.target); continue; }
      const targetElement = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      const optionDescription = targetElement?.closest(pickerDescription);
      if (optionDescription) { localizePickerDescription(optionDescription); continue; }
      if (record.type === 'characterData') { field(record.target); continue; }
      // React can reuse the label when a real project is also named "No Project".
      if (targetElement?.matches('[data-testid=project-selector-trigger]')) {
        field(targetElement, 'aria-label', true);
        const label = targetElement.querySelector(':scope > span.truncate')?.firstChild;
        if (label?.nodeType === Node.TEXT_NODE) field(label, '', true);
      }
      if (targetElement?.closest('[data-testid=settings-sidebar]') || settingsUI.detached()) checkSettings = true;
      for (const n of record.addedNodes) {
        if (!n.isConnected) continue;
        added.add(n);
        if (n.nodeType === 1 && (n.matches('.settings-modal-container,[data-testid=settings-sidebar],h2') ||
            n.querySelector('.settings-modal-container,[data-testid=settings-sidebar],#project4kMode,h2'))) checkSettings = true;
      }
    }
    for (const node of added) if (!added.has(node.parentNode)) visit(node);
    if (checkSettings) settingsUI.mount();
  });
  observer.observe(document.body, {subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:attributes});
  window.addEventListener('storage', onStorage);
  window.__agyPureLanguage = {
    setAudioStatus: settingsUI.setAudioStatus, setUpdateState: settingsUI.setUpdateState, get updateRevision() { return settingsUI.revision; },
    version, menuLabel, get preference() { return pref; }, sync,
    get paletteCanvas() { return palettes[pref.palette].canvas; },
    remove() {
      observer.disconnect();
      window.removeEventListener('storage', onStorage);
      current = 'en';
      visit(document.body);
      settingsUI.remove();
      delete document.documentElement.dataset.agyPalette;
      delete document.documentElement.dataset.agyFontSmoothing;
      document.documentElement.removeAttribute('data-agy-audio-visualizer');
      delete document.documentElement.dataset.agyContextUsage;
      delete document.documentElement.dataset.agyGeminiQuota;
      delete document.documentElement.dataset.agyOverviewUsage;
      for (const el of document.querySelectorAll('[data-agy-history]')) el.removeAttribute('data-agy-history');
      if (originalLang == null) document.documentElement.removeAttribute('lang'); else document.documentElement.lang = originalLang;
      delete window.__agyPureLanguage;
    }
  };
}
