// Mounted in the workbench. The library belongs to the local loader, not to a conversation.
function installPrompts(t) {
  const boxSelector = '[data-testid="agent-input-box"]';
  const editorSelector = '[contenteditable="true"][data-lexical-editor="true"]';
  const modeSelector = boxSelector + ' [data-testid="permissions-selector-trigger"]';
  const buttons = new Map();
  const carets = new WeakMap();
  let active, items, pending, timeout;
  const panel = document.createElement('section');
  panel.className = 'agy-prompts-panel no-focus-ring text-compact text-foreground';
  panel.id = 'agy-saved-prompts';
  panel.popover = 'auto';
  panel.tabIndex = -1;
  panel.setAttribute('role', 'dialog');
  document.body.append(panel);

  const icons = {
    bulb: '<path d="M8 2a4.6 4.6 0 0 0-4.6 4.6c0 1.5.7 2.6 1.7 3.7.6.6.9 1.1 1 1.8h3.8c.1-.7.4-1.2 1-1.8 1-1.1 1.7-2.2 1.7-3.7A4.6 4.6 0 0 0 8 2ZM6.6 14h2.8"/>',
    edit: '<path d="m2.5 13.5.8-3.4 7.4-7.4a1.84 1.84 0 0 1 2.6 2.6l-7.4 7.4-3.4.8Zm6.8-9.4 2.6 2.6"/>',
    delete: '<path d="M2.5 4.5h11M6 4.5v-.9A1.1 1.1 0 0 1 7.1 2.5h1.8A1.1 1.1 0 0 1 10 3.6v.9m-6.2 0 .55 7.6a1.5 1.5 0 0 0 1.5 1.4h4.3a1.5 1.5 0 0 0 1.5-1.4l.55-7.6M6.7 7.1v3.7m2.6-3.7v3.7"/>'
  };
  function button(label, click, icon) {
    const b = document.createElement('button');
    b.type = 'button';
    if (icon) {
      b.innerHTML = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round">' + icons[icon] + '</svg>';
      b.dataset.promptIcon = label;
    } else b.dataset.promptText = label;
    b.addEventListener('click', click);
    return b;
  }
  function translate(el) {
    if (el.dataset.promptIcon) el.title = el.ariaLabel = t('prompts.' + el.dataset.promptIcon);
    if (el.dataset.promptText) el.textContent = t('prompts.' + el.dataset.promptText);
  }
  function localize() {
    panel.ariaLabel = t('prompts.title');
    for (const b of buttons.values()) translate(b);
    panel.querySelectorAll('[data-prompt-text],[data-prompt-icon]').forEach(translate);
  }
  function header(label) {
    const heading = document.createElement('strong');
    heading.dataset.promptText = label;
    const bar = document.createElement('header');
    bar.append(heading);
    panel.replaceChildren(bar);
    return bar;
  }
  function notice(label) {
    let el = panel.querySelector('[role=status]');
    if (!el) {
      el = document.createElement('p');
      el.setAttribute('role', 'status');
      panel.append(el);
    }
    el.dataset.promptText = label;
    translate(el);
  }
  let positionFrame = 0;
  let viewportBound = false;
  function position() {
    positionFrame = 0;
    if (!active || !panel.matches(':popover-open')) return;
    const rect = active.bulb.getBoundingClientRect();
    const panelWidth = panel.offsetWidth;
    const vh = innerHeight, vw = innerWidth;
    const above = rect.top - 12, below = vh - rect.bottom - 12;
    const up = above >= 230 || above >= below;
    panel.style.maxHeight = Math.max(0, up ? above : below) + 'px';
    panel.style.left = Math.max(6, Math.min(rect.left, vw - panelWidth - 6)) + 'px';
    panel.style.top = up ? 'auto' : rect.bottom + 6 + 'px';
    panel.style.bottom = up ? vh - rect.top + 6 + 'px' : 'auto';
  }
  function schedulePosition() {
    if (!positionFrame && active) positionFrame = requestAnimationFrame(position);
  }
  function bindViewport() {
    if (viewportBound) return;
    viewportBound = true;
    window.addEventListener('resize', schedulePosition);
    window.addEventListener('scroll', schedulePosition, {capture: true, passive: true});
  }
  function unbindViewport() {
    if (!viewportBound) return;
    viewportBound = false;
    cancelAnimationFrame(positionFrame);
    positionFrame = 0;
    window.removeEventListener('resize', schedulePosition);
    window.removeEventListener('scroll', schedulePosition, true);
  }
  function rememberCaret(targetEditor) {
    let editor = targetEditor;
    if (!editor) {
      const selection = window.getSelection();
      if (!selection.rangeCount) return;
      const range = selection.getRangeAt(0);
      const node = range.commonAncestorContainer;
      editor = (node.nodeType === 1 ? node : node.parentElement)?.closest(editorSelector);
    }
    const state = editor?.__lexicalEditor?.getEditorState();
    if (!state || !editor.closest(boxSelector)) return;
    state.read(() => {
      const selected = state._selection;
      if (!selected?.anchor || !selected.focus) return;
      const end = selected.isBackward() ? selected.anchor : selected.focus;
      carets.set(editor, {key: end.key, offset: end.offset});
    });
  }
  const onFocusOut = event => {
    const target = event.target;
    if (target?.nodeType === 1 && target.matches(editorSelector)) rememberCaret(target);
  };
  function insert(text) {
    const {editor, caret, bulb} = active;
    const lexical = editor.__lexicalEditor;
    if (!lexical?.isEditable() || bulb.closest(boxSelector)?.querySelector(editorSelector) !== editor) {
      panel.hidePopover();
      return;
    }
    panel.hidePopover();
    editor.focus({preventScroll: true});
    // A collapsed Lexical selection preserves both sides of a draft, including mentions.
    // insertRawText creates real line break and tab nodes in one undoable edit.
    lexical.update(() => {
      const nodes = lexical.getEditorState()._nodeMap;
      const node = caret && nodes.get(caret.key);
      let selection;
      if (node?.select) {
        const length = node.getChildrenSize?.() ?? node.getTextContentSize();
        const offset = Math.min(caret.offset, length);
        selection = node.select(offset, offset);
      } else selection = nodes.get('root').selectEnd();
      selection.insertRawText(text);
    }, {tag: 'history-push', discrete: true});
  }
  function list() {
    const bar = header('title');
    bar.append(button('add', () => edit()));
    const rows = document.createElement('div');
    rows.className = 'agy-prompt-list';
    panel.append(rows);
    const tip = document.createElement('aside');
    tip.className = 'agy-prompt-tooltip text-foreground';
    tip.popover = 'manual';
    tip.setAttribute('role', 'tooltip');
    rows.append(tip);
    let hideTimer;
    function hideTip() {
      clearTimeout(hideTimer);
      if (tip.matches(':popover-open')) tip.hidePopover();
      rows.querySelector('[data-agy-preview-anchor]')?.removeAttribute('data-agy-preview-anchor');
    }
    function scheduleHide() {
      clearTimeout(hideTimer);
      hideTimer = setTimeout(hideTip, 140);
    }
    function preview(entry) {
      hideTip();
      if (entry.scrollWidth <= entry.clientWidth) return;
      entry.setAttribute('data-agy-preview-anchor', '');
      tip.textContent = entry.textContent;
      tip.showPopover({source: entry});
      tip.scrollTop = 0;
    }
    tip.addEventListener('pointerenter', () => clearTimeout(hideTimer));
    tip.addEventListener('pointerleave', scheduleHide);
    rows.addEventListener('scroll', hideTip);
    for (const item of items) {
      const row = document.createElement('div');
      const entry = document.createElement('button');
      entry.type = 'button';
      entry.className = 'agy-prompt-entry';
      entry.textContent = item.text;
      entry.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') preview(entry); });
      entry.addEventListener('pointerleave', scheduleHide);
      entry.addEventListener('focus', () => { if (panel.hasAttribute('data-keyboard')) preview(entry); });
      entry.addEventListener('blur', hideTip);
      entry.addEventListener('click', () => insert(item.text));
      row.append(entry, button('edit', () => edit(item), 'edit'), button('delete', () => confirmDelete(item), 'delete'));
      rows.append(row);
    }
    if (!items.length) notice('empty');
    localize();
  }
  function focusList() {
    const target = panel.hasAttribute('data-keyboard')
      ? panel.querySelector('.agy-prompt-entry') || panel.querySelector('header button') : panel;
    (target || panel).focus({preventScroll: true});
  }
  function formActions(primary, commit) {
    const footer = document.createElement('footer');
    const save = button(primary, commit);
    footer.append(button('cancel', () => { list(); focusList(); }), save);
    panel.append(footer);
    return save;
  }
  function edit(item) {
    const bar = header(item ? 'edit' : 'add');
    bar.firstChild.id = 'agy-prompt-editor-label';
    const field = document.createElement('textarea');
    field.className = 'no-focus-ring';
    field.setAttribute('aria-labelledby', bar.firstChild.id);
    field.value = item?.text ?? '';
    panel.append(field);
    const save = formActions('save', () => request(item ? 'edit' : 'add', item, field.value));
    function validate() { save.disabled = !field.value.trim(); }
    field.addEventListener('input', validate);
    validate();
    localize();
    field.focus();
  }
  function confirmDelete(item) {
    header('confirmDelete');
    const preview = document.createElement('p');
    preview.className = 'agy-prompt-preview';
    preview.textContent = item.text;
    panel.append(preview);
    formActions('delete', () => request('delete', item));
    localize();
    panel.querySelector('footer button').focus();
  }
  function request(action, item, text) {
    if (pending && (pending.action !== 'list' || action === 'list')) return;
    clearTimeout(timeout);
    const requestId = crypto.randomUUID();
    const submit = action !== 'list' ? panel.querySelector('footer button:last-child') : null;
    const view = panel.querySelector('header');
    const field = submit && panel.querySelector('textarea');
    pending = {requestId, action, submit, view, field};
    if (submit) submit.disabled = true;
    if (field) field.readOnly = true;
    const fail = () => finish({requestId, error: 'disconnected'});
    timeout = setTimeout(fail, 1200);
    try { window.__agyPurePrompts(JSON.stringify({requestId, action, id: item?.id, previous: item?.text, text})); }
    catch { fail(); }
  }
  function finish(result) {
    if (!pending || result?.requestId !== pending.requestId) return;
    clearTimeout(timeout);
    if (result.received) {
      timeout = setTimeout(() => finish({requestId: result.requestId, error: true}), 8000);
      return;
    }
    const reading = pending.action === 'list';
    const sameView = panel.querySelector('header') === pending.view;
    if (pending.submit) pending.submit.disabled = false;
    if (pending.field) pending.field.readOnly = false;
    pending = null;
    if (result.error) {
      if (active && sameView) notice(result.error === 'disconnected' ? 'disconnected' : 'error');
      if (!reading && result.error !== 'disconnected') refreshItems();
      return;
    }
    const changed = !items || items.length !== result.items.length ||
      items.some((item, i) => item.id !== result.items[i].id || item.text !== result.items[i].text);
    items = result.items;
    const rows = panel.querySelector('.agy-prompt-list');
    const staleList = rows && (changed || panel.querySelector('[data-prompt-text="disconnected"], [data-prompt-text="error"]'));
    // Refresh a visible list, but never replace an open editor with a background read.
    if ((!reading && sameView) || staleList || !panel.querySelector('header')) {
      const wasEmpty = !rows;
      list();
      if (active && (!reading || wasEmpty)) focusList();
    }
  }
  const refreshItems = () => request('list');
  const onResult = event => finish(event.detail);
  function close() {
    if (panel.matches(':popover-open')) panel.hidePopover();
  }
  panel.addEventListener('beforetoggle', e => {
    if (e.newState === 'closed') {
      unbindViewport();
      panel.querySelector('.agy-prompt-tooltip:popover-open')?.hidePopover();
      active?.bulb.setAttribute('aria-expanded', 'false');
      active = null;
    }
  });
  // Keep key presses in the prompt editor out of workbench shortcuts.
  panel.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Tab') panel.setAttribute('data-keyboard', '');
    if (e.key === 'Escape') { e.preventDefault(); const b = active?.bulb; close(); b?.focus(); }
  });
  panel.addEventListener('pointerdown', () => panel.removeAttribute('data-keyboard'));
  function attach(mode) {
    const bulb = button('title', event => {
      if (active?.bulb === bulb) { close(); return; }
      close();
      const editor = mode.closest(boxSelector)?.querySelector(editorSelector);
      if (!editor) return;
      rememberCaret();
      active = {bulb, editor, caret: carets.get(editor)};
      bulb.setAttribute('aria-expanded', 'true');
      panel.toggleAttribute('data-keyboard', event.detail === 0);
      if (items && (!panel.querySelector('.agy-prompt-list') || panel.querySelector('[data-prompt-text="error"]'))) list();
      panel.showPopover({source: bulb});
      position();
      bindViewport();
      if (items) focusList();
      else refreshItems();
    }, 'bulb');
    bulb.className = 'agy-prompts-button';
    bulb.setAttribute('aria-haspopup', 'dialog');
    bulb.setAttribute('aria-controls', panel.id);
    bulb.setAttribute('aria-expanded', 'false');
    bulb.addEventListener('mousedown', e => { rememberCaret(); e.preventDefault(); });
    // Native light-dismiss treats the invoker as part of the open popover.
    bulb.popoverTargetElement = panel;
    bulb.addEventListener('click', e => e.preventDefault());
    translate(bulb);
    mode.before(bulb);
    return bulb;
  }
  function refresh() {
    if (document.hidden) return;
    for (const [mode, bulb] of buttons) if (!mode.isConnected || !bulb.isConnected) {
      if (active?.bulb === bulb) close();
      bulb.remove();
      buttons.delete(mode);
    }
    for (const mode of document.querySelectorAll(modeSelector)) if (!buttons.has(mode)) buttons.set(mode, attach(mode));
  }
  const onNavigate = () => { close(); refresh(); };
  refresh();
  const timer = setInterval(refresh, 1500);
  const language = new MutationObserver(localize);
  language.observe(document.documentElement, {attributes:true, attributeFilter:['lang']});
  window.addEventListener('agy-prompt-result', onResult);
  window.addEventListener('focus', refreshItems);
  document.addEventListener('visibilitychange', refresh);
  refreshItems();
  document.addEventListener('focusout', onFocusOut, true);
  window.navigation?.addEventListener('currententrychange', onNavigate);
  return () => {
    close();
    unbindViewport();
    clearTimeout(timeout);
    clearInterval(timer);
    language.disconnect();
    window.removeEventListener('agy-prompt-result', onResult);
    window.removeEventListener('focus', refreshItems);
    document.removeEventListener('visibilitychange', refresh);
    document.removeEventListener('focusout', onFocusOut, true);
    window.navigation?.removeEventListener('currententrychange', onNavigate);
    for (const bulb of buttons.values()) bulb.remove();
    panel.remove();
  };
}
