// Invoked inside a verified Antigravity document by the local loader.
function mountSidebar(css, version, installPrompts) {
  const navSelector = '[data-testid="sidebar-split"] [role="navigation"]';
  const nav = document.querySelector(navSelector);
  if (!document.querySelector('.agy-shell,.settings-modal-container')) return null;
  const previous = globalThis.__agyPureSidebar;
  if (previous?.version === version && previous.nav === nav) return version;
  previous?.remove();
  const root = document.documentElement;
  const style = document.createElement('style');
  style.id = 'agy-pure-sidebar-style';
  style.textContent = css;
  document.head.append(style);
  root.setAttribute('data-agy-pure-sidebar', /^Win/.test(navigator.platform) ? 'windows' : '');
  // The host uses this attribute for Google Sans weights and variation axes as
  // well as the font family. Leave the saved typeface preference untouched.
  const body = document.body;
  let savedFont;
  function useSystemFont() {
    const font = body.dataset.agyFont;
    if (font !== 'google-sans' && font !== 'inter') return;
    savedFont = font;
    body.dataset.agyFont = 'system';
  }
  useSystemFont();
  const fontObserver = new MutationObserver(useSystemFont);
  fontObserver.observe(body, {attributes: true, attributeFilter: ['data-agy-font']});
  const removePrompts = installPrompts();
  const removeToolMotion = installToolMotion();
  function removeTheme() {
    fontObserver.disconnect();
    if (savedFont && body.dataset.agyFont === 'system') body.dataset.agyFont = savedFont;
    removePrompts();
    removeToolMotion();
    style.remove();
    root.removeAttribute('data-agy-pure-sidebar');
    delete globalThis.__agyPureSidebar;
  }
  if (!nav) {
    globalThis.__agyPureSidebar = {nav, version, remove: removeTheme};
    return version;
  }
  const wideViewport = matchMedia('(min-width: 760px)');

  function installToolMotion() {
    const toolSummary = '[data-testid=tool-group-collapsible],[data-testid=ephemeral-tool-status],[data-testid=agent-loading]';
    const toolLabel = `:is(${toolSummary}, [data-testid=idle-status-text]) > .animate-shimmer-text,
      [data-testid=worked-for-collapsible] > [data-agy-live-summary]`;
    const pendingLabels = new Set();
    const toolRows = new Map();
    // Remember the last rendered width, including intermediate frames during a transition.
    const labelWidths = new WeakMap();
    const labelSizes = new ResizeObserver(entries => {
      for (const entry of entries) labelWidths.set(entry.target, entry.borderBoxSize[0].inlineSize);
    });
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    let labelFrame = 0;

    function queueLabel(label) {
      pendingLabels.add(label);
      if (!labelFrame) labelFrame = requestAnimationFrame(() => refreshLabels(true));
    }

    // Measure the final caption after React finishes updating the row.
    function refreshLabels(animate) {
      cancelAnimationFrame(labelFrame);
      labelFrame = 0;
      const replaced = new Map();
      const updatedRows = new Set();
      for (const label of pendingLabels) updatedRows.add(label.parentElement);
      for (const [row, state] of toolRows) {
        // A new caption can replace the old span inside the same native button.
        if (row.isConnected && (updatedRows.has(row) || state.label.matches(toolLabel) && state.label.isConnected)) continue;
        if (!row.isConnected) replaced.set(state.parent, state);
        labelSizes.unobserve(state.label);
        state.stop?.();
        toolRows.delete(row);
      }
      const candidates = [];
      for (const label of pendingLabels) {
        if (!label.isConnected || !label.matches(toolLabel)) continue;
        const row = label.parentElement;
        const last = toolRows.get(row) ?? replaced.get(row.parentElement);
        const text = label.textContent.trim();
        if (last?.label === label && last.text === text) continue;
        const fromWidth = last && labelWidths.get(last.label);
        if (last && last.label !== label) labelSizes.unobserve(last.label);
        last?.stop?.();
        if (label.nextElementSibling) labelSizes.observe(label, {box: 'border-box'});
        const state = {label, text, parent: row.parentElement};
        toolRows.set(row, state);
        if (!animate || !text || text === last?.text || reducedMotion.matches) continue;
        candidates.push({label, row, last, fromWidth, state});
      }
      pendingLabels.clear();
      if (!candidates.length) return;
      // Batch layout reads before writing styles and starting animations to avoid layout thrashing.
      const measured = [];
      for (const item of candidates) {
        const labelRect = item.label.getBoundingClientRect();
        if (!labelRect.width) continue;
        const left = item.last?.text ? labelRect.left - item.row.getBoundingClientRect().left : 0;
        measured.push({...item, toWidth: labelRect.width, left});
      }
      const maskImage = 'linear-gradient(to right, #0005 50%, transparent 51.5%), ' +
        'linear-gradient(to right, black 50%, transparent 60.5%)';
      for (const {label, row, last, fromWidth, state, toWidth, left} of measured) {
        // Let flex layout carry the elapsed time and chevron together as the caption changes size.
        let resize;
        if (fromWidth > 0 && label.nextElementSibling && Math.abs(toWidth - fromWidth) >= 1) {
          resize = label.animate([{width: fromWidth + 'px'}, {width: toWidth + 'px'}],
            {duration: 480, easing: 'cubic-bezier(.25,.7,.25,1)'});
        }
        // In the recording, each glyph first appears faint, then a softer trailing edge fills it in.
        // Both gradients turn transparent halfway across a double-width image, plus their feather.
        // Use the final caption width so resizing the timer's flex sibling cannot speed up the sweep.
        const revealFrame = (leadingEdge, trailingEdge) => ({
          maskImage, maskSize: (2 * toWidth) + 'px 100%', maskRepeat: 'no-repeat',
          maskPosition: [leadingEdge, trailingEdge].map(edge => (edge - 1) * toWidth + 'px center').join(', ')
        });
        const reveal = label.animate([revealFrame(-0.10, -0.43), revealFrame(1.18, 1)],
          {duration: 560, easing: 'linear'});
        let fade;
        if (last?.text) {
          row.style.setProperty('--agy-tool-label-left', left + 'px');
          row.dataset.agyPreviousToolLabel = last.text;
          fade = row.animate([{opacity: 1}, {opacity: 0}], {
            pseudoElement: '::after', duration: 135, easing: 'cubic-bezier(.33,.67,.67,1)', fill: 'forwards'
          });
        }
        function clearFade() {
          fade?.cancel();
          delete row.dataset.agyPreviousToolLabel;
          row.style.removeProperty('--agy-tool-label-left');
        }
        if (fade) fade.onfinish = clearFade;
        state.stop = () => { resize?.cancel(); reveal.cancel(); clearFade(); };
      }
    }

    document.querySelectorAll(toolLabel).forEach(label => pendingLabels.add(label));
    refreshLabels(false);
    const observer = new MutationObserver(records => {
      for (const record of records) {
        const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
        if (!target?.isConnected || target.closest('.prose,.markdown-body,.monaco-editor,.cm-editor,.xterm,.code-line,[data-testid=terminal-surface]')) continue;
        const label = target.closest(toolLabel);
        if (label) queueLabel(label);
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1 || !node.isConnected) continue;
          if (node.matches(toolLabel)) queueLabel(node);
          if (node.firstElementChild) node.querySelectorAll(toolLabel).forEach(queueLabel);
        }
      }
      if (!labelFrame && toolRows.size) {
        for (const state of toolRows.values()) {
          if (!state.label.isConnected || !state.label.matches(toolLabel)) { refreshLabels(false); break; }
        }
      }
    });
    observer.observe(body, {subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ['data-agy-live-summary']});
    return () => {
      observer.disconnect();
      labelSizes.disconnect();
      cancelAnimationFrame(labelFrame);
      for (const state of toolRows.values()) state.stop?.();
    };
  }

  // Animate only the title under the pointer (or keyboard focus). Its available
  // width changes when actions appear, the sidebar resizes, or a row is recycled.
  const titleMotion = matchMedia('(min-width: 760px) and (prefers-reduced-motion: no-preference)');
  const titleSelector = 'span.truncate.inline-block.text-left';
  let activeRow, activeTitle, titleAnimation, titleFrame, measurement;
  const titleSize = new ResizeObserver(queueTitle);
  const titleChanges = new MutationObserver(queueTitle);
  function queueTitle() {
    if (!titleFrame) titleFrame = requestAnimationFrame(measureTitle);
  }
  function measureTitle() {
    titleFrame = 0;
    const row = titleMotion.matches && (nav.querySelector('.agy-sidebar-row:hover') ||
      nav.querySelector('.agy-sidebar-row:has(:focus-visible)'));
    if (row !== activeRow) {
      titleChanges.disconnect();
      activeRow = row;
      if (row) titleChanges.observe(row, {subtree:true, childList:true, characterData:true});
    }
    const title = row && row.querySelector(titleSelector);
    if (title !== activeTitle) {
      titleAnimation?.cancel();
      titleSize.disconnect();
      activeTitle = title;
      measurement = undefined;
      if (title) titleSize.observe(title);
    }
    if (!title) return;
    const range = document.createRange();
    range.selectNodeContents(title);
    const overflow = Math.max(0, range.getBoundingClientRect().width - title.clientWidth);
    const key = [row.dataset.cascadeId, title.textContent, Math.round(overflow)].join('/');
    if (key === measurement) return;
    measurement = key;
    titleAnimation?.cancel();
    if (overflow < 1) return;
    const speed = parseFloat(getComputedStyle(title).fontSize) * 2;
    titleAnimation = title.animate([{textIndent:'0px'}, {textIndent:-overflow + 'px'}], {
      delay:350, duration:overflow / speed * 1000, easing:'cubic-bezier(.49,.6,.7,1)', fill:'forwards'
    });
  }
  const titleEvents = ['pointerover', 'pointerout', 'focusin', 'focusout'];
  for (const event of titleEvents) nav.addEventListener(event, queueTitle);
  titleMotion.addEventListener('change', queueTitle);
  queueTitle();

  // Project children are virtual rows, positioned independently rather than in a
  // collapsible container. Clip them at one moving edge without changing their measurements.
  const foldMotion = matchMedia('(min-width: 760px) and (prefers-reduced-motion: no-preference)');
  const foldTiming = {duration: 300, easing: 'cubic-bezier(.19,1,.22,1)'};
  const folds = new Map();
  const movingLists = new Map();
  function animateProject(event) {
    const header = event.target.closest?.('[data-testid="project-header"]');
    if (!header || !foldMotion.matches) return;
    const headRow = header.closest('[data-index]');
    const list = headRow?.parentElement;
    if (!list) return;
    const expanded = () => header.getAttribute('aria-expanded') === 'true';
    const wasOpen = expanded();
    function children() {
      const rows = [];
      for (let row = headRow.nextElementSibling; row?.hasAttribute('data-index'); row = row.nextElementSibling) {
        if (row.querySelector('[data-testid="project-header"],[data-testid="section-header"]')) break;
        rows.push(row);
      }
      return rows;
    }
    const before = children();
    // Resolve the old transforms before mutating classes or React committing new virtual positions.
    const anchor = headRow.getBoundingClientRect().bottom;
    const oldTops = before.map(row => row.getBoundingClientRect().top - anchor);
    list.classList.add('agy-project-folding');
    clearTimeout(movingLists.get(list));
    movingLists.set(list, setTimeout(() => {
      list.classList.remove('agy-project-folding');
      movingLists.delete(list);
    }, foldTiming.duration + 80));

    requestAnimationFrame(() => {
      if (!header.isConnected || !style.isConnected || !foldMotion.matches || expanded() === wasOpen) return;
      const opening = !wasOpen;
      const previousFold = folds.get(header);
      const initial = previousFold ? previousFold.fraction() : Number(wasOpen);
      previousFold?.stop();
      const rows = opening ? children().filter(row => !before.includes(row)) : before.filter(row => !row.isConnected);
      if (!rows.length) return;
      const headBottom = headRow.getBoundingClientRect().bottom;
      const top = opening ? headBottom : anchor;
      const listTop = opening ? 0 : list.getBoundingClientRect().top;
      const offsets = rows.map(row => opening ? row.getBoundingClientRect().top - top : oldTops[before.indexOf(row)]);
      let layer;
      if (!opening) {
        layer = document.createElement('div');
        layer.className = 'agy-project-fold-exit';
        layer.inert = true;
        layer.setAttribute('aria-hidden', 'true');
        layer.style.top = (headBottom - listTop) + 'px';
        const fragment = document.createDocumentFragment();
        for (let index = 0; index < rows.length; index++) {
          const copy = rows[index].cloneNode(true);
          copy.removeAttribute('data-index');
          copy.style.transform = 'none';
          copy.style.top = offsets[index] + 'px';
          fragment.append(copy);
        }
        layer.append(fragment);
        list.append(layer);
      }
      const painted = opening ? rows : Array.from(layer.children);
      const bottoms = painted.map((row, index) => offsets[index] + row.offsetHeight);
      const height = Math.max(...bottoms);
      const end = Number(opening);
      const animations = painted.map((row, index) => row.animate([initial, end].map(fraction => ({
        clipPath: 'inset(0 0 ' + (bottoms[index] - height * fraction) + 'px 0)',
        opacity: fraction
      })), {...foldTiming, duration: foldTiming.duration * Math.abs(end - initial), fill: 'both'}));
      function stop() {
        animations[0].onfinish = null;
        for (const animation of animations) animation.cancel();
        layer?.remove();
        folds.delete(header);
      }
      folds.set(header, {stop, fraction: () =>
        initial + (end - initial) * (animations[0].effect.getComputedTiming().progress ?? 0)});
      animations[0].onfinish = stop;
    });
  }
  nav.addEventListener('click', animateProject, true);
  function clearProjectMotion() {
    for (const fold of folds.values()) fold.stop();
    for (const [list, timer] of movingLists) {
      clearTimeout(timer);
      list.classList.remove('agy-project-folding');
    }
    movingLists.clear();
  }
  foldMotion.addEventListener('change', clearProjectMotion);

  const footer = document.createElement('div');
  footer.className = 'agy-sidebar-footer';
  nav.append(footer);

  // Reuse the providers behind Settings > Account and the native View Usage menu.
  const fiberKey = Object.keys(nav).find(key => key.startsWith('__reactFiber$'));
  let store, quotaService;
  for (let fiber = nav[fiberKey]; fiber && !(store && quotaService); fiber = fiber.return) {
    const value = fiber.memoizedProps?.value;
    const provider = value?.store ?? fiber.memoizedProps?.store;
    if (!store && provider?.subscribe && provider.getState?.()?.userStatus !== undefined) store = provider;
    if (value?.core?.cloudCodeService?.retrieveUserQuotaSummary) quotaService = value.core.cloudCodeService;
  }

  function installAccountMenu() {
    const nativeSettings = () => nav.querySelector('[data-testid="settings-button"]');
    if (!store || !nativeSettings()) return;

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'agy-account-button';
    const panel = document.createElement('div');
    panel.id = 'agy-account-popover';
    panel.className = 'text-foreground';
    panel.popover = 'auto';
    panel.setAttribute('role', 'dialog');
    button.popoverTargetElement = panel;
    button.setAttribute('aria-haspopup', 'dialog');
    panel.innerHTML = `<div class="agy-account-profile">
      <span class="agy-avatar"></span>
      <div class="agy-account-details">
        <span class="agy-account-name font-medium"></span>
        <span class="agy-account-email text-sm text-muted-foreground"></span>
      </div>
    </div>
    <button type="button" class="agy-account-settings" data-action="theme-settings" autofocus>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M10.2 13.1 18.7 3a1.6 1.6 0 0 1 2.4 2.1l-7.9 10.7z"/>
        <path d="M10.2 13.1c-2.5-.7-4.5.8-4.6 3.2-.1 1.6-.9 2.6-2.4 3.1 2.1 1.3 5.1 1.6 7.4.2 1.6-1 2.5-2.4 2.6-3.8"/>
      </svg><span></span>
    </button>
    <button type="button" class="agy-account-settings" data-action="settings"><span></span></button>`;
    const themeSettings = panel.querySelector('[data-action="theme-settings"]');
    themeSettings.addEventListener('click', () => {
      panel.hidePopover();
      window.__agyPureSettings?.openThemeSettings(nativeSettings());
    });
    const settings = panel.querySelector('[data-action="settings"]');
    const gear = nativeSettings().querySelector('svg')?.cloneNode(true);
    if (gear) settings.prepend(gear);
    settings.addEventListener('click', () => {
      panel.hidePopover();
      nativeSettings()?.click();
    });
    const avatar = document.createElement('span');
    avatar.className = 'agy-avatar';
    button.append(avatar);
    const avatars = [avatar, panel.querySelector('.agy-avatar')];
    const name = panel.querySelector('.agy-account-name');
    const email = panel.querySelector('.agy-account-email');
    settings.querySelector('span').textContent = '设置';
    themeSettings.querySelector('span').textContent = '主题设置';
    button.title = '账户';
    panel.setAttribute('aria-label', button.title);
    let previousUser, previousName, previousEmail, previousPhoto;
    function renderAccount() {
      const user = store.getState().userStatus;
      if (previousName !== undefined && user === previousUser) return;
      previousUser = user;
      const address = user?.email?.trim() || '';
      const label = user?.name?.trim() || address;
      const photo = user?.profilePictureUrl || '';
      if (label === previousName && address === previousEmail && photo === previousPhoto) return;
      button.setAttribute('aria-label', label ? label + ', ' + button.title : button.title);
      previousName = label;
      previousEmail = address;
      previousPhoto = photo;
      name.textContent = label || button.title;
      name.title = label;
      email.textContent = address;
      email.title = address;
      email.hidden = !address || address === label;
      const initials = label.split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase() || '?';
      for (const target of avatars) {
        target.setAttribute('aria-hidden', 'true');
        target.textContent = initials;
        if (!photo) continue;
        const img = document.createElement('img');
        img.alt = '';
        img.draggable = false;
        img.addEventListener('error', () => img.remove(), {once:true});
        img.src = photo;
        target.append(img);
      }
    }
    renderAccount();
    const unsubscribe = store.subscribe(renderAccount);
    footer.append(button, panel);
    return {remove() { unsubscribe(); panel.remove(); button.remove(); }};
  }
  const accountMenu = installAccountMenu();
  let quotaController;
  function syncQuota() {
    if (root.dataset.agyGeminiQuota === 'on') {
      quotaController ??= installQuota();
    } else if (quotaController) {
      quotaController.remove();
      quotaController = undefined;
    }
  }
  const quotaPreferenceObserver = new MutationObserver(syncQuota);
  quotaPreferenceObserver.observe(root, {attributes:true, attributeFilter:['data-agy-gemini-quota']});
  syncQuota();
  function installQuota() {
    const button = document.createElement('button');
    button.className = 'agy-quota-button text-xs text-muted-foreground';
    button.type = 'button';
    button.setAttribute('aria-haspopup', 'dialog');
    // Match the workbench model picker, including its no-referrer policy.
    const icon = document.createElement('img');
    icon.alt = '';
    icon.width = icon.height = 14;
    icon.draggable = false;
    icon.referrerPolicy = 'no-referrer';
    icon.addEventListener('error', () => icon.remove(), {once:true});
    icon.src = 'https://www.gstatic.com/antigravity/logos/gemini-model-icon.png';
    button.append(icon);
    const periods = [
      {key:'5h', label:'5 小时'},
      {key:'weekly', label:'本周'}
    ].map(({key, label}) => {
      const group = document.createElement('span');
      const name = document.createElement('span');
      const amount = document.createElement('span');
      group.className = 'agy-quota-period';
      amount.className = 'text-foreground';
      group.append(name, amount);
      button.append(group);
      return {key, label, group, name, amount};
    });
    const panel = document.createElement('div');
    panel.id = 'agy-quota-panel';
    panel.className = 'text-foreground';
    panel.popover = 'auto';
    panel.setAttribute('role', 'dialog');
    button.popoverTargetElement = panel;
    footer.append(button, panel);

    let groups = [], pending = false, generation = 0, lastRead = 0;
    let deferredTimer = 0, deferredPending = false, resetTimer = 0;
    const TURN_SETTLE_MS = 3000;
    const MIN_REFRESH_GAP_MS = 60000;
    const FOCUS_REFRESH_GAP_MS = 120000;
    const POLL_INTERVAL_MS = 10 * 60 * 1000;
    const RESET_SETTLE_MS = 3000;
    const resetTime = new Intl.DateTimeFormat(undefined, {hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
    const resetDay = new Intl.DateTimeFormat(undefined, {weekday: 'short'});
    const account = () => store?.getState().userStatus?.email;
    let previousUser = store?.getState().userStatus;
    let owner = account();
    function updatePeriodTimes() {
      const active = !document.hidden && button.matches(':hover, :focus-visible');
      const now = Date.now();
      for (const {name, label, resetAt} of periods) {
        const remaining = resetAt - now;
        const counting = active && Number.isFinite(remaining) && remaining > 0;
        let text = label;
        if (counting) {
          const minutes = Math.ceil(remaining / 60000);
          const hours = Math.floor(minutes / 60);
          const days = Math.floor(hours / 24);
          const parts = days ? [days, '天'] : [];
          if (hours % 24) parts.push(hours % 24, '时');
          if (!days && minutes % 60) parts.push(minutes % 60, '分');
          text = parts.join(' ');
        }
        if (name.textContent !== text) name.textContent = text;
      }
    }
    for (const event of ['mouseenter', 'mouseleave', 'focus', 'blur']) button.addEventListener(event, updatePeriodTimes);
    document.addEventListener('visibilitychange', updatePeriodTimes);
    function render() {
      const title = '订阅额度';
      const unavailable = '暂无额度信息';
      panel.setAttribute('aria-label', title);
      const heading = document.createElement('strong');
      heading.textContent = title;
      panel.replaceChildren(heading);
      const geminiQuota = new Map();
      for (const group of groups) {
        if (!group.buckets?.length) continue;
        const isGemini = /^gemini(?: models)?$/i.test(group.displayName?.trim() ?? '');
        const section = document.createElement('section');
        const isClaude = /^claude and gpt models$/i.test(group.displayName?.trim() ?? '');
        const groupName = (isGemini && 'Gemini 模型') || (isClaude && 'Claude 和 GPT 模型') ||
          group.displayName || '模型额度';
        const groupTitle = document.createElement('h3');
        groupTitle.className = 'font-medium';
        groupTitle.textContent = groupName;
        if (isGemini || isClaude) {
          const icon = document.createElement('span');
          icon.className = isGemini ? 'agy-quota-gemini' : 'agy-quota-claude';
          icon.setAttribute('aria-hidden', 'true');
          icon.textContent = isGemini ? '✦' : '✺';
          groupTitle.prepend(icon);
        }
        section.append(groupTitle);
        const order = {'5h': 0, weekly: 1};
        const buckets = [...group.buckets].sort((a, b) => (order[a.window] ?? 2) - (order[b.window] ?? 2));
        for (const bucket of buckets) {
          const windowName = {weekly:'本周', '5h':'5 小时'}[bucket.window] ||
            bucket.displayName || bucket.window || title;
          const fraction = bucket.remaining?.case === 'remainingFraction' ? bucket.remaining.value : undefined;
          const valid = !bucket.disabled && Number.isFinite(fraction) && fraction >= 0 && fraction <= 1;
          const percent = valid ? Math.round(fraction * 100) : null;
          const row = document.createElement('div');
          row.className = 'agy-quota-row text-compact tabular-nums';
          row.dataset.window = bucket.window;
          const label = document.createElement('span'), amount = document.createElement('span');
          label.textContent = windowName;
          label.className = 'text-muted-foreground';
          row.append(label, amount);
          if (valid) {
            const remaining = `剩余 ${percent}%`;
            let detail = '';
            const ms = Number(bucket.resetTime?.seconds) * 1000;
            if (isGemini) geminiQuota.set(bucket.window, {fraction, resetAt: ms});
            if (fraction === 1) detail = '可用';
            else if (Number.isFinite(ms) && ms > 0) {
              const weekly = bucket.window === 'weekly';
              const time = (weekly ? resetDay.format(ms) + ' ' : '') + resetTime.format(ms);
              detail = `${time} 重置`;
              amount.title = new Date(ms).toLocaleString();
            }
            amount.textContent = detail ? remaining + ' · ' + detail : remaining;
            const bar = document.createElement('progress');
            bar.max = 1;
            bar.value = fraction;
            bar.setAttribute('aria-label', groupName + ' · ' + windowName);
            bar.setAttribute('aria-valuetext', remaining);
            row.append(bar);
          } else {
            amount.textContent = bucket.disabled ? '未启用' : unavailable;
          }
          section.append(row);
        }
        panel.append(section);
      }
      const state = pending ? '正在读取…' : unavailable;
      if (!panel.querySelector('section')) {
        const empty = document.createElement('small');
        empty.textContent = state;
        panel.append(empty);
      }
      const lines = ['Gemini 剩余额度'];
      for (const period of periods) {
        const {key, label, group, amount} = period;
        const quota = geminiQuota.get(key);
        const fraction = quota?.fraction;
        period.resetAt = quota?.resetAt;
        const percent = fraction === undefined ? null : Math.round(fraction * 100) + '%';
        amount.textContent = percent ?? '—';
        group.style.setProperty('--agy-quota-level', percent);
        lines.push(label + '  ' + (percent ?? state));
      }
      updatePeriodTimes();
      button.setAttribute('aria-label', lines.join('，'));
    }
    function scheduleResetRefresh() {
      clearTimeout(resetTimer);
      resetTimer = 0;
      const now = Date.now();
      let earliest = Infinity;
      for (const group of groups) {
        for (const bucket of group.buckets ?? []) {
          const fraction = bucket.remaining?.case === 'remainingFraction' ? bucket.remaining.value : undefined;
          const valid = !bucket.disabled && Number.isFinite(fraction) && fraction >= 0 && fraction < 1;
          if (!valid) continue;
          const ms = Number(bucket.resetTime?.seconds) * 1000;
          if (Number.isFinite(ms) && ms > now && ms < earliest) earliest = ms;
        }
      }
      if (!Number.isFinite(earliest)) return;
      const delay = earliest - now + RESET_SETTLE_MS;
      if (delay > 2147483647) return;
      resetTimer = setTimeout(() => {
        resetTimer = 0;
        if (document.hidden || pending) {
          deferredPending = true;
          return;
        }
        refresh({force: true, bypassCache: true});
      }, delay);
    }
    function scheduleTurnRefresh(delay = TURN_SETTLE_MS) {
      if (!quotaService || document.hidden || pending) return;
      const remaining = lastRead ? lastRead + MIN_REFRESH_GAP_MS - Date.now() : 0;
      const wait = Math.max(delay, remaining);
      clearTimeout(deferredTimer);
      deferredTimer = setTimeout(() => {
        deferredTimer = 0;
        if (!deferredPending || document.hidden || pending) return;
        if (lastRead && Date.now() - lastRead < MIN_REFRESH_GAP_MS) {
          scheduleTurnRefresh(0);
          return;
        }
        refresh({force: true, bypassCache: true});
      }, wait);
    }
    function notifyTurnComplete() {
      if (!quotaService) return;
      deferredPending = true;
      scheduleTurnRefresh(TURN_SETTLE_MS);
    }
    async function refresh({force = false, bypassCache = true, minGap = MIN_REFRESH_GAP_MS} = {}) {
      if (!quotaService || pending || document.hidden) return false;
      if (!force && lastRead && Date.now() - lastRead < minGap) return false;
      clearTimeout(deferredTimer);
      deferredTimer = 0;
      deferredPending = false;
      const ticket = ++generation;
      pending = true;
      lastRead = Date.now();
      try {
        const result = await quotaService.retrieveUserQuotaSummary(bypassCache);
        if (ticket === generation) groups = result?.response?.groups ?? [];
      } catch {
        if (ticket === generation) groups = [];
      } finally {
        if (ticket === generation) {
          pending = false;
          scheduleResetRefresh();
          render();
          if (deferredPending) scheduleTurnRefresh(TURN_SETTLE_MS);
        }
      }
      return true;
    }
    const pollRefresh = () => refresh({bypassCache: true, minGap: MIN_REFRESH_GAP_MS});
    const onForeground = () => {
      if (document.hidden) return;
      if (deferredPending) {
        scheduleTurnRefresh(0);
        return;
      }
      refresh({bypassCache: true, minGap: FOCUS_REFRESH_GAP_MS});
    };
    const unsubscribe = store?.subscribe(() => {
      const user = store.getState().userStatus;
      if (user === previousUser) return;
      previousUser = user;
      const next = user?.email;
      if (next === owner) return;
      owner = next;
      generation++;
      pending = false;
      lastRead = 0;
      deferredPending = false;
      clearTimeout(deferredTimer);
      deferredTimer = 0;
      clearTimeout(resetTimer);
      resetTimer = 0;
      groups = [];
      refresh({bypassCache: true});
      render();
    });
    panel.addEventListener('toggle', () => {
      if (panel.matches(':popover-open')) refresh({force: true, bypassCache: true});
    });
    document.addEventListener('visibilitychange', onForeground);
    window.addEventListener('focus', onForeground);
    const interval = setInterval(pollRefresh, POLL_INTERVAL_MS);
    refresh({bypassCache: false}); render();
    return {
      notifyTurnComplete,
      remove() {
        generation++;
        clearTimeout(deferredTimer);
        clearTimeout(resetTimer);
        clearInterval(interval);
        unsubscribe?.();
        document.removeEventListener('visibilitychange', updatePeriodTimes);
        document.removeEventListener('visibilitychange', onForeground);
        window.removeEventListener('focus', onForeground);
        panel.remove(); button.remove();
      }
    };
  }

  function createContextCard() {
    const panel = document.createElement('section');
    panel.className = 'agy-context-card text-compact text-foreground tabular-nums';
    panel.popover = 'auto';
    panel.id = 'agy-context-' + crypto.randomUUID();
    panel.setAttribute('role', 'dialog');
    document.body.append(panel);
    const heading = document.createElement('h3');
    heading.className = 'font-medium';
    panel.append(heading);
    function detail(parent = panel, className = 'agy-usage-detail') {
      const row = document.createElement('div');
      row.className = className;
      row.innerHTML = '<span class="text-muted-foreground"></span><span></span>';
      parent.append(row);
      return (name, value) => {
        row.firstChild.textContent = name;
        row.lastChild.textContent = value;
      };
    }

    function metric() {
      const row = document.createElement('div');
      row.className = 'agy-usage-metric';
      row.innerHTML = '<div><span class="text-muted-foreground"></span><strong></strong></div><progress max="100" value="0"></progress>';
      const [label, amount] = row.firstChild.children;
      const bar = row.lastChild;
      panel.append(row);
      return (name, ratio, prefix, groups) => {
        const value = ratio === null ? null : Math.max(0, Math.min(100, ratio * 100));
        let text = '暂无数据';
        if (value !== null) text = prefix + value.toLocaleString(undefined, {maximumFractionDigits: 1}) + '%';
        if (label.textContent !== name) label.textContent = name;
        if (amount.textContent !== text) amount.textContent = text;
        if (bar.value !== (value ?? 0)) bar.value = value ?? 0;
        const total = groups.reduce((sum, group) => sum + group.numTokens, 0);
        if (total > 0) {
          let end = 0;
          const stops = groups.filter(group => group.numTokens > 0).map(group => {
            const start = end;
            end += group.numTokens;
            return group.color + ' ' + (100 * start / total) + '% ' + (100 * end / total) + '%';
          });
          // A gradient needs at least two stops. One category uses its solid color.
          const fill = stops.length === 1 ? groups[0].color : 'linear-gradient(to right, ' + stops.join(', ') + ')';
          bar.style.setProperty('--agy-context-fill', fill);
        } else {
          bar.style.removeProperty('--agy-context-fill');
        }
        bar.setAttribute('aria-label', name);
        bar.setAttribute('aria-valuetext', text);
        bar.setAttribute('aria-hidden', String(value === null));
      };
    }
    const context = metric();
    const breakdown = document.createElement('details');
    breakdown.className = 'agy-context-breakdown text-sm';
    breakdown.innerHTML = '<summary><span>明细</span><span></span></summary><table><thead><tr><th scope="col">类别</th><th scope="col">用量</th><th scope="col">占已用</th></tr></thead><tbody></tbody></table>';
    panel.append(breakdown);
    const [summary, table] = breakdown.children;
    const actionLabel = summary.lastElementChild;
    const categories = new Map([
      ['System Prompt', ['系统提示词', 'light-dark(#8067b3, #b59cde)']],
      ['Subagents', ['子代理', 'light-dark(#ac5d88, #d795b9)']],
      ['Skills', ['技能', 'light-dark(#4c875c, #88be96)']],
      ['Plugins', ['插件', 'light-dark(#b46e39, #e2a474)']],
      ['Rules', ['规则', 'light-dark(#aa8734, #d7b560)']],
      ['Tools', ['工具', 'light-dark(#338987, #75bfbb)']],
      ['Chat Messages', ['聊天消息', 'light-dark(#537cc0, #91b3ed)']]
    ]);
    function category(name) {
      if (categories.has(name)) {
        const [label, color] = categories.get(name);
        return {label, color};
      }
      let hash = 0;
      for (const char of name) hash = (Math.imul(hash, 31) + char.codePointAt(0)) >>> 0;
      const hue = hash % 360;
      return {label: name, color: `light-dark(hsl(${hue} 43% 46%), hsl(${hue} 53% 69%))`};
    }
    const compact = new Intl.NumberFormat('en', {notation: 'compact', maximumFractionDigits: 1});
    const modelRow = detail(), cache = detail(panel, 'agy-usage-detail agy-cache-rate');
    const answerSection = document.createElement('section');
    answerSection.className = 'agy-last-answer';
    const answerTitle = document.createElement('h4');
    answerTitle.className = 'font-medium';
    answerSection.append(answerTitle);
    panel.append(answerSection);
    const outputRow = detail(answerSection), speedRow = detail(answerSection), firstTokenRow = detail(answerSection);
    const answerCache = detail(answerSection, 'agy-usage-detail agy-cache-rate');
    let id, usage, counts, modelName, answerTokens, answerStep;
    const visible = () => !document.hidden && panel.matches(':popover-open');
    let painted;
    function paint() {
      const reported = (usage?.tokenGroups ?? []).filter(g => typeof g?.name === 'string' && g.name && Number.isSafeInteger(g.numTokens) && g.numTokens >= 0);
      const answer = counts?.answer?.step === answerStep ? counts?.answer : null;
      const key = JSON.stringify([usage?.estimatedTokensUsed, usage?.maxContextTokens,
        counts?.read, counts?.total, counts === undefined, modelName, answerTokens, answer, breakdown.open,
        reported.map(g => [g.name, g.numTokens])]);
      if (key === painted) return;
      painted = key;
      const name = '本次会话';
      heading.textContent = name;
      panel.setAttribute('aria-label', name);
      const prefix = usage ? compact.format(usage.estimatedTokensUsed) + ' / ' + compact.format(usage.maxContextTokens) + ' · ' : '';
      const groups = reported.map(group => ({...category(group.name), numTokens: group.numTokens}));
      const accounted = groups.reduce((sum, group) => sum + group.numTokens, 0);
      if (groups.length && accounted < usage.estimatedTokensUsed) {
        groups.push({label: '未分类', color: 'light-dark(#89909c, #a5afbf)', numTokens: usage.estimatedTokensUsed - accounted});
      }
      groups.sort((a, b) => b.numTokens - a.numTokens);
      context('上下文', usage ? usage.estimatedTokensUsed / usage.maxContextTokens : null, prefix, groups);
      breakdown.hidden = !groups.length;
      actionLabel.textContent = breakdown.open ? '收起' : '展开';
      if (breakdown.open) {
        const body = table.tBodies[0];
        body.replaceChildren();
        for (const group of groups) {
          const row = body.insertRow();
          const label = row.insertCell();
          label.textContent = group.label;
          label.style.setProperty('--agy-category-color', group.color);
          const thousands = group.numTokens / 1000;
          row.insertCell().textContent = thousands.toLocaleString(undefined, {maximumFractionDigits: thousands < 1 ? 3 : 1}) + 'K';
          row.insertCell().textContent = usage.estimatedTokensUsed > 0
            ? (group.numTokens / usage.estimatedTokensUsed).toLocaleString(undefined, {style: 'percent', maximumFractionDigits: 1}) : '—';
        }
      }
      modelRow('模型', modelName || '—');
      const cacheLabel = '缓存命中率';
      const cachePercent = stats => stats?.total > 0
        ? (stats.read / stats.total).toLocaleString(undefined, {style: 'percent', maximumFractionDigits: 1})
        : '—';
      cache(cacheLabel, cachePercent(counts));
      answerTitle.textContent = '上次回答';
      outputRow('正文用量', answerTokens == null ? '—' : answerTokens.toLocaleString() + ' tok');
      speedRow('生成速率', answer?.tps == null ? '—' : answer.tps.toFixed(1) + ' TPS');
      firstTokenRow('首 Token 耗时', answer?.ttft == null ? '—' : answer.ttft.toFixed(2) + ' s');
      answerCache(cacheLabel, cachePercent(answer));
    }
    breakdown.addEventListener('toggle', paint);
    return {
      panel,
      usageRequest: () => visible() ? {id, answerStep} : null,
      update(nextId, nextUsage, nextModel, nextAnswer, nextStep) {
        if (nextId !== id) {
          counts = undefined;
          breakdown.open = false;
        }
        id = nextId;
        usage = nextUsage;
        modelName = nextModel;
        answerTokens = nextAnswer;
        answerStep = nextStep;
        paint();
      },
      receive(conversation, result) {
        if (id !== conversation || !visible()) return;
        counts = result;
        paint();
      },
      remove() { panel.remove(); }
    };
  }

  const usageUI = installContextMeters();
  function installContextMeters() {
    const meters = new Map();
    const composerActivity = new Map();
    const turnWatchers = new Map();
    const registries = new WeakMap();
    const modelSelector = '[data-testid="agent-input-box"] .agy-composer-footer [data-testid="model-selector-trigger"]';
    function resolveRegistry(model) {
      if (registries.has(model)) return registries.get(model);
      for (let fiber = model[fiberKey]; fiber; fiber = fiber.return) {
        const registry = fiber.memoizedProps?.value;
        if (registry?.getAgentStates && registry.peek) {
          registries.set(model, registry);
          return registry;
        }
      }
      return null;
    }
    function syncMeterFromAgent(model, meter, agent, id) {
      const state = agent?.getState();
      const usage = state?.conversationId === id ? state.contextWindowUsage : null;
      const valid = Number.isSafeInteger(usage?.estimatedTokensUsed) && usage.estimatedTokensUsed >= 0 &&
        Number.isSafeInteger(usage.maxContextTokens) && usage.maxContextTokens > 0;
      if (!valid) return false;
      meter.update(usage.estimatedTokensUsed, usage.maxContextTokens);
      if (meter.card.panel.matches(':popover-open')) {
        const trajectory = state?.conversationId === id ? state.trajectorySlice : null;
        const steps = trajectory?.stepsInSlice;
        const index = steps?.findLastIndex(step =>
          step?.step?.case === 'plannerResponse' && step.step.value?.response && step.metadata?.completedAt) ?? -1;
        const output = steps?.[index]?.metadata?.modelUsage?.responseOutputTokens;
        const start = trajectory?.stepsSlice?.startIndex ?? 0;
        const offset = start >= 0 ? start : Math.max(0, trajectory.totalStepsLength + start);
        const tokens = Number(output);
        meter.card.update(id, usage, model.textContent.replace(/\s+/g, ' ').trim(),
          Number.isSafeInteger(tokens) && tokens > 0 ? tokens : null, index >= 0 ? offset + index : null);
      }
      return true;
    }
    function watchTurn(registry, agent, id) {
      let wasRunning = false;
      const check = () => {
        const state = agent.getState();
        if (state?.conversationId !== id) return;
        // Native CascadeRunStatus values: RUNNING = 2, BUSY = 4.
        const running = state.status === 2 || state.status === 4;
        if (wasRunning && !running) quotaController?.notifyTurnComplete();
        wasRunning = running;
      };
      const listener = agent.onDidChange(check);
      check();
      return {
        registry,
        agent,
        id,
        isRunning: () => wasRunning,
        remove() { listener.dispose(); }
      };
    }
    function watchComposer(frame, agent, id) {
      let glowLayer = frame.querySelector(':scope > .agy-composer-glow-layer');
      if (!glowLayer) {
        glowLayer = document.createElement('div');
        glowLayer.className = 'agy-composer-glow-layer';
        glowLayer.setAttribute('aria-hidden', 'true');
        frame.append(glowLayer);
      }
      const update = () => {
        const state = agent.getState();
        // Native CascadeRunStatus values: RUNNING = 2, BUSY = 4.
        const running = state?.conversationId === id && (state.status === 2 || state.status === 4);
        frame.toggleAttribute('data-agy-processing', running);
      };
      const listener = agent.onDidChange(update);
      update();
      return {agent, id, remove() {
        listener.dispose();
        frame.removeAttribute('data-agy-processing');
        glowLayer.remove();
      }};
    }
    function createMeter(model) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'agy-context-meter';
      button.innerHTML = '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="6" cy="6" r="5" opacity=".16"/><circle cx="6" cy="6" r="5" pathLength="100" stroke-dasharray="100" stroke-linecap="round" transform="rotate(-90 6 6)"/></svg>';
      const arc = button.querySelector('circle:last-child');
      const card = createContextCard();
      const tip = card.panel;
      button.setAttribute('aria-controls', tip.id);
      button.setAttribute('aria-haspopup', 'dialog');
      button.setAttribute('aria-expanded', 'false');
      let closeTimer, boundAgent, boundId, agentListener, syncFrame = 0;
      const cancelClose = () => clearTimeout(closeTimer);
      const scheduleClose = () => {
        cancelClose();
        closeTimer = setTimeout(() => {
          if (!button.matches(':hover, :focus') && !tip.matches(':hover, :focus-within') && tip.matches(':popover-open')) tip.hidePopover();
        }, 180);
      };
      function show() {
        cancelClose();
        if (tip.matches(':popover-open')) return;
        tip.showPopover({source:button});
        if (boundAgent && boundId) syncMeterFromAgent(model, meter, boundAgent, boundId);
        else refresh();
      }
      button.addEventListener('pointerenter', show);
      button.addEventListener('pointerleave', scheduleClose);
      button.addEventListener('focus', show);
      button.addEventListener('blur', scheduleClose);
      button.addEventListener('click', event => {
        show();
        if (!event.detail && tip.matches(':popover-open')) tip.querySelector('summary')?.focus();
      });
      tip.addEventListener('pointerenter', cancelClose);
      tip.addEventListener('pointerleave', scheduleClose);
      tip.addEventListener('focusout', scheduleClose);
      tip.addEventListener('toggle', () => button.setAttribute('aria-expanded', String(tip.matches(':popover-open'))));
      (model.closest('.no-focus-agent-input') || model).before(button);
      let last;
      const meter = {
        card,
        bind(agent, id) {
          if (boundAgent === agent && boundId === id) return;
          agentListener?.dispose();
          cancelAnimationFrame(syncFrame);
          syncFrame = 0;
          boundAgent = agent;
          boundId = id;
          if (agent?.onDidChange) {
            agentListener = agent.onDidChange(() => {
              if (document.hidden || syncFrame) return;
              syncFrame = requestAnimationFrame(() => {
                syncFrame = 0;
                if (model.isConnected && boundAgent === agent && boundId === id) {
                  syncMeterFromAgent(model, meter, agent, id);
                }
              });
            });
          }
        },
        update(used, total) {
          const key = [used, total].join('/');
          if (last === key) return;
          last = key;
          const percent = Math.min(100, used / total * 100);
          const label = percent.toLocaleString(undefined, {maximumFractionDigits:1}) + '%';
          button.setAttribute('aria-label', `上下文使用情况 · ${label}`);
          arc.style.strokeDashoffset = String(100 - percent);
          arc.style.opacity = used === 0 ? '0' : '1';
        },
        remove() {
          cancelClose();
          cancelAnimationFrame(syncFrame);
          agentListener?.dispose();
          button.remove();
          card.remove();
        }
      };
      return meter;
    }

    function refresh() {
      if (document.hidden) return;
      const visible = new Set();
      const frames = new Set();
      const activeIds = new Set();
      const glowEnabled = root.hasAttribute('data-agy-composer-glow');
      const usageEnabled = root.dataset.agyContextUsage !== 'off';
      const quotaEnabled = root.dataset.agyGeminiQuota === 'on';
      for (const model of document.querySelectorAll(modelSelector)) {
        const id = model.closest('[data-cascade-id]')?.dataset.cascadeId;
        if (!id) continue;
        // Read the same already-mounted agent state that the conversation receives as it streams.
        const registry = resolveRegistry(model);
        const agent = registry?.peek(id);
        if (quotaEnabled && agent?.onDidChange) {
          activeIds.add(id);
          const previous = turnWatchers.get(id);
          if (previous?.agent !== agent) {
            previous?.remove();
            turnWatchers.set(id, watchTurn(registry, agent, id));
          }
        }
        const frame = glowEnabled ? model.closest('.surface-composer') : null;
        if (frame && agent?.onDidChange) {
          frames.add(frame);
          const previous = composerActivity.get(frame);
          if (previous?.agent !== agent || previous.id !== id) {
            previous?.remove();
            composerActivity.set(frame, watchComposer(frame, agent, id));
          }
        }
        if (!usageEnabled || !agent) continue;
        const state = agent.getState();
        const usage = state?.conversationId === id ? state.contextWindowUsage : null;
        const valid = Number.isSafeInteger(usage?.estimatedTokensUsed) && usage.estimatedTokensUsed >= 0 &&
          Number.isSafeInteger(usage.maxContextTokens) && usage.maxContextTokens > 0;
        if (!valid) continue;
        visible.add(model);
        if (!meters.has(model)) meters.set(model, createMeter(model));
        const meter = meters.get(model);
        meter.bind(agent, id);
        syncMeterFromAgent(model, meter, agent, id);
      }
      for (const [id, watcher] of turnWatchers) {
        if (quotaEnabled && (activeIds.has(id) || (watcher.isRunning() && watcher.registry.peek(id) === watcher.agent))) continue;
        watcher.remove();
        turnWatchers.delete(id);
      }
      for (const [frame, watcher] of composerActivity) if (!frames.has(frame)) {
        watcher.remove();
        composerActivity.delete(frame);
      }
      for (const [model, meter] of meters) if (!visible.has(model)) {
        meter.remove();
        meters.delete(model);
      }
    }
    refresh();
    const timer = setInterval(refresh, 2000);
    const preferenceObserver = new MutationObserver(refresh);
    preferenceObserver.observe(root, {attributes: true, attributeFilter: ['data-agy-context-usage', 'data-agy-composer-glow', 'data-agy-gemini-quota']});
    document.addEventListener('visibilitychange', refresh);
    window.navigation?.addEventListener('currententrychange', refresh);
    return {
      usageRequest() {
        for (const {card} of meters.values()) {
          const request = card.usageRequest();
          if (request) return request;
        }
        return null;
      },
      receive(id, result) {
        for (const {card} of meters.values()) card.receive(id, result);
      },
      remove() {
        clearInterval(timer);
        preferenceObserver.disconnect();
        document.removeEventListener('visibilitychange', refresh);
        window.navigation?.removeEventListener('currententrychange', refresh);
        for (const meter of meters.values()) meter.remove();
        for (const watcher of composerActivity.values()) watcher.remove();
        for (const watcher of turnWatchers.values()) watcher.remove();
      }
    };
  }

  // Project headers expose a group ID, while the active project comes from the native router.
  // A CSS rule works for virtualized rows as they enter and leave the viewport.
  const projectStyle = document.createElement('style');
  projectStyle.id = 'agy-pure-project-selection';
  document.head.append(projectStyle);
  let lastProject;
  function syncLocation() {
    const project = new URL(location.href).searchParams.get('project');
    if (project !== lastProject) {
      lastProject = project;
      projectStyle.textContent = project ? `@media (min-width: 760px) {
        ${navSelector}:not(:has(.agy-sidebar-row[data-selected="true"]))
        [data-sidebar-section-drop-id="${CSS.escape(project)}"] [data-testid="project-header"] {
          background-color: var(--agy-selected) !important;
        }
      }` : '';
    }
  }
  syncLocation();
  window.navigation?.addEventListener('currententrychange', syncLocation);
  const railSelector = '[data-testid="conversation-navigator"]';
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let cachedRails = [];
  // Read visibility after layout. Polling geometry from the loader or the audio
  // timer can force the workbench to finish layout in the middle of a panel split.
  const railSizes = new ResizeObserver(entries => {
    for (const {target, contentRect} of entries) {
      const entry = cachedRails.find(item => item.rail === target || item.ol === target);
      if (!entry) continue;
      if (target === entry.rail) entry.visible = contentRect.width > 0 && contentRect.height > 0;
      entry.measured = false;
    }
  });
  let audioSyncCounter = 0;
  let audioTickTimer = 0;
  function currentThemeKey() {
    return `${root.dataset.agyPalette || ''}|${root.className}`;
  }
  function destroyRailCanvas(entry) {
    railSizes.unobserve(entry.rail);
    if (entry.ol) railSizes.unobserve(entry.ol);
    entry.rail.removeAttribute('data-agy-audio-canvas');
    entry.canvas?.remove();
    entry.canvas = null;
    entry.ctx = null;
    entry.active = false;
  }
  function measureRail(entry) {
    const {rail, ticks, ol} = entry;
    if (!ol?.isConnected || !ticks.length) return false;
    const railRect = rail.getBoundingClientRect();
    const olRect = ol.getBoundingClientRect();
    if (!olRect.height) return false;
    const topOff = Math.floor(olRect.top - railRect.top);
    const height = Math.ceil(olRect.height) + 4;
    const dpr = window.devicePixelRatio || 1;
    const ys = entry.ys;
    let currentIndex = -1;
    let normalColor = '';
    let currentColor = '';
    for (let i = 0; i < ticks.length; i++) {
      const tick = ticks[i];
      ys[i] = tick.getBoundingClientRect().top - railRect.top - topOff;
      const isCurrent = tick.parentElement?.getAttribute('aria-current') === 'true';
      if (isCurrent) {
        currentIndex = i;
        if (!currentColor) currentColor = getComputedStyle(tick).backgroundColor;
      } else if (!normalColor) {
        normalColor = getComputedStyle(tick).backgroundColor;
      }
    }
    let canvas = entry.canvas;
    if (!canvas || !canvas.isConnected) {
      canvas = document.createElement('canvas');
      canvas.className = 'agy-audio-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      rail.appendChild(canvas);
      entry.canvas = canvas;
      entry.ctx = canvas.getContext('2d', {alpha: true, willReadFrequently: true});
    }
    if (entry.height !== height || entry.dpr !== dpr) {
      canvas.width = Math.round(26 * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = '26px';
      canvas.style.height = `${height}px`;
      entry.height = height;
      entry.dpr = dpr;
    }
    if (entry.topOff !== topOff) {
      canvas.style.top = `${topOff}px`;
      entry.topOff = topOff;
    }
    entry.currentIndex = currentIndex;
    entry.normalColor = normalColor || currentColor || 'rgba(128,128,128,0.5)';
    entry.currentColor = currentColor;
    entry.themeKey = currentThemeKey();
    entry.measured = true;
    return true;
  }
  function refreshRails() {
    const next = [];
    const seen = new Set();
    for (const rail of document.querySelectorAll(railSelector)) {
      const existing = cachedRails.find(entry => entry.rail === rail);
      const ol = rail.querySelector('ol');
      const ticks = Array.from(rail.querySelectorAll('li > button > span[aria-hidden]'));
      if (existing && existing.ol === ol && existing.ticks.length === ticks.length && existing.ticks.every((t, i) => t === ticks[i])) {
        seen.add(existing);
        next.push(existing);
      } else {
        if (existing) {
          destroyRailCanvas(existing);
          seen.add(existing);
        }
        railSizes.observe(rail);
        if (ol) railSizes.observe(ol);
        next.push({
          rail, ol, ticks, visible: existing?.visible ?? false,
          targets: new Float32Array(ticks.length),
          current: new Float32Array(ticks.length),
          ys: new Float32Array(ticks.length),
          canvas: null, ctx: null,
          height: 0, topOff: -1, dpr: 0,
          currentIndex: -1, normalColor: '', currentColor: '',
          themeKey: '', measured: false, active: false
        });
      }
    }
    for (const old of cachedRails) {
      if (!seen.has(old)) destroyRailCanvas(old);
    }
    cachedRails = next;
    return cachedRails;
  }
  function wantsAudio() {
    if (!root.hasAttribute('data-agy-audio-visualizer') || document.hidden || reducedMotion.matches) return false;
    return refreshRails().some(({visible, ticks}) => visible && ticks.length > 0);
  }
  function renderAudioStep() {
    audioTickTimer = 0;
    if (!root.hasAttribute('data-agy-audio-visualizer') || document.hidden || reducedMotion.matches) {
      audioFrame(null);
      return;
    }
    const focused = document.hasFocus();
    const interval = focused ? 33 : 50;
    const attack = focused ? 0.42 : 0.52;
    const release = focused ? 0.22 : 0.30;
    const themeKey = currentThemeKey();
    let keepRunning = false;
    for (const entry of cachedRails) {
      const {rail, ticks, targets, current, ys} = entry;
      const count = ticks.length;
      if (!count || !rail.isConnected) continue;
      let anyEnergy = false;
      let changed = !entry.active;
      for (let i = 0; i < count; i++) {
        const tgt = targets[i];
        const cur = current[i];
        const diff = tgt - cur;
        let next = cur;
        if (Math.abs(diff) < 0.004) {
          next = tgt;
        } else {
          next = cur + diff * (diff > 0 ? attack : release);
          if (tgt === 0 && next < 0.008) next = 0;
        }
        if (next !== cur) {
          current[i] = next;
          changed = true;
        }
        if (next > 0 || tgt > 0) anyEnergy = true;
      }
      if (!anyEnergy) {
        if (entry.active) {
          entry.active = false;
          rail.removeAttribute('data-agy-audio-canvas');
          entry.ctx?.clearRect(0, 0, 26, entry.height);
        }
        continue;
      }
      keepRunning = true;
      if (rail.matches(':hover, :focus-within')) continue;
      if (!entry.visible) continue;
      if (!entry.measured || !entry.canvas?.isConnected || entry.themeKey !== themeKey || entry.dpr !== window.devicePixelRatio) {
        if (!measureRail(entry)) continue;
        changed = true;
      } else {
        // Lightweight check for active-turn highlight movement.
        let activeIdx = -1;
        for (let i = 0; i < count; i++) {
          if (ticks[i].parentElement?.getAttribute('aria-current') === 'true') { activeIdx = i; break; }
        }
        if (activeIdx !== entry.currentIndex) {
          entry.currentIndex = activeIdx;
          if (activeIdx >= 0 && !entry.currentColor) {
            entry.currentColor = getComputedStyle(ticks[activeIdx]).backgroundColor || entry.normalColor;
          }
          changed = true;
        }
      }
      if (!entry.active) {
        entry.active = true;
        rail.setAttribute('data-agy-audio-canvas', '');
        changed = true;
      }
      if (!changed || !entry.ctx) continue;
      const ctx = entry.ctx;
      const dpr = entry.dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, 26, entry.height);
      ctx.fillStyle = entry.normalColor;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        if (i === entry.currentIndex) continue;
        const w = 6 + 20 * current[i];
        ctx.roundRect(0, ys[i], w, 2, 1);
      }
      ctx.fill();
      if (entry.currentIndex >= 0 && entry.currentIndex < count) {
        const i = entry.currentIndex;
        const w = 6 + 20 * current[i];
        ctx.fillStyle = entry.currentColor || entry.normalColor;
        ctx.beginPath();
        ctx.roundRect(0, ys[i], w, 2, 1);
        ctx.fill();
      }
    }
    if (keepRunning) {
      audioTickTimer = setTimeout(renderAudioStep, interval);
    }
  }
  function audioFrame(bands) {
    if (!bands) {
      if (audioTickTimer) {
        clearTimeout(audioTickTimer);
        audioTickTimer = 0;
      }
      for (const entry of cachedRails) destroyRailCanvas(entry);
      for (const rail of document.querySelectorAll(railSelector)) {
        rail.removeAttribute('data-agy-audio-canvas');
        rail.querySelector('.agy-audio-canvas')?.remove();
        for (const tick of rail.querySelectorAll('li > button > span[aria-hidden]')) {
          tick.style.removeProperty('--agy-audio-level');
        }
      }
      cachedRails = [];
      audioSyncCounter = 0;
      return;
    }
    if (!cachedRails.length || ++audioSyncCounter >= 60 ||
        cachedRails.some(({rail, ticks}) => !rail.isConnected || (ticks.length && !ticks[0].isConnected))) {
      audioSyncCounter = 0;
      refreshRails();
    }
    let hasWork = false;
    for (const entry of cachedRails) {
      const {ticks, targets, current} = entry;
      const count = ticks.length;
      if (!count) continue;
      for (let index = 0; index < count; index++) {
        // Each tick represents its own interval of the low-to-high spectrum.
        const start = Math.floor(index * bands.length / count);
        const end = Math.ceil((index + 1) * bands.length / count);
        let level = 0;
        for (let band = start; band < end; band++) level = Math.max(level, bands[band]);
        const normalized = level / 100;
        targets[index] = normalized;
        if (normalized > 0 || current[index] > 0) hasWork = true;
      }
    }
    if (hasWork && !audioTickTimer) {
      renderAudioStep();
    }
  }
  globalThis.__agyPureSidebar = {
    nav, version, wantsAudio, audioFrame, usageRequest: usageUI.usageRequest, setCacheUsage: usageUI.receive,
    get turnSpacing() { return wideViewport.matches ? 10 : 0; },
    remove() {
      railSizes.disconnect();
      for (const event of titleEvents) nav.removeEventListener(event, queueTitle);
      audioFrame(null);
      titleMotion.removeEventListener('change', queueTitle);
      titleChanges.disconnect();
      titleSize.disconnect();
      cancelAnimationFrame(titleFrame);
      titleAnimation?.cancel();
      nav.removeEventListener('click', animateProject, true);
      foldMotion.removeEventListener('change', clearProjectMotion);
      clearProjectMotion();
      window.navigation?.removeEventListener('currententrychange', syncLocation);
      accountMenu?.remove();
      quotaPreferenceObserver.disconnect();
      quotaController?.remove();
      quotaController = undefined;
      usageUI.remove();
      footer.remove();
      projectStyle.remove();
      removeTheme();
    }
  };
  return version;
}
