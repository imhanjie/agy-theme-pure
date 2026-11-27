// Invoked inside a verified Antigravity document by the local loader.
function mountSidebar(css, version) {
  const navSelector = '[data-testid="sidebar-split"] [role="navigation"]';
  const nav = document.querySelector(navSelector);
  if (!nav || !nav.closest('.agy-shell')) return null;
  const previous = globalThis.__agyPureSidebar;
  if (previous?.version === version && previous.nav === nav) return version;
  previous?.remove();
  const root = document.documentElement;
  const style = document.createElement('style');
  style.id = 'agy-pure-sidebar-style';
  style.textContent = css;
  document.head.append(style);
  root.setAttribute('data-agy-pure-sidebar', '');
  const observer = new ResizeObserver(([entry]) => {
    const width = entry.borderBoxSize[0]?.inlineSize ?? nav.offsetWidth;
    root.style.setProperty('--agy-pure-width', width + 'px');
  });
  observer.observe(nav);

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
    list.classList.add('agy-project-folding');
    // Resolve the old transforms before React commits the new virtual positions.
    const anchor = headRow.getBoundingClientRect().bottom;
    const oldTops = before.map(row => row.getBoundingClientRect().top - anchor);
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
      const top = opening ? headRow.getBoundingClientRect().bottom : anchor;
      const offsets = rows.map(row => opening ? row.getBoundingClientRect().top - top : oldTops[before.indexOf(row)]);
      let layer;
      if (!opening) {
        layer = document.createElement('div');
        layer.className = 'agy-project-fold-exit';
        layer.inert = true;
        layer.setAttribute('aria-hidden', 'true');
        layer.style.top = (headRow.getBoundingClientRect().bottom - list.getBoundingClientRect().top) + 'px';
        list.append(layer);
      }
      const painted = rows.map((row, index) => {
        if (opening) return row;
        const copy = row.cloneNode(true);
        copy.removeAttribute('data-index');
        copy.style.transform = 'none';
        copy.style.top = offsets[index] + 'px';
        layer.append(copy);
        return copy;
      });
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

  const home = document.createElement('a');
  home.className = 'agy-pure-home';
  home.title = 'Return to current conversation';
  home.setAttribute('aria-label', 'Home, return to current conversation');
  function isChatLocation(url) {
    return url.origin === location.origin && url.searchParams.get('settingsOpen') !== 'true' &&
      (url.pathname === '/' || /^\/(c|battle|forked)\//.test(url.pathname));
  }
  const lastChatKey = 'agy-pure:last-chat';
  const savedChat = sessionStorage.getItem(lastChatKey);
  // A first install may find the user on a tools page with a chat already in this window's history.
  const recentChat = savedChat || window.navigation?.entries()
    .slice(0, window.navigation.currentEntry.index + 1).reverse()
    .find(entry => entry.url && isChatLocation(new URL(entry.url)))?.url;
  const initialChat = new URL(recentChat || '/', location.origin);
  home.href = isChatLocation(initialChat) ? initialChat.href : '/';
  home.addEventListener('click', event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (isChatLocation(new URL(location.href))) {
      event.preventDefault();
      return;
    }
    const router = window.__TSR_ROUTER__;
    if (typeof router?.navigate === 'function') {
      event.preventDefault();
      router.navigate({ href: home.pathname + home.search + home.hash });
    }
  });
  nav.firstElementChild.after(home);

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
    button.title = 'Account';
    button.setAttribute('aria-label', 'Account');
    const panel = document.createElement('div');
    panel.id = 'agy-account-popover';
    panel.popover = 'auto';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Account');
    button.popoverTargetElement = panel;
    button.setAttribute('aria-haspopup', 'dialog');
    panel.innerHTML = '<div class="agy-account-profile"><span class="agy-avatar"></span><span class="agy-account-name"></span></div><button type="button" class="agy-account-settings" autofocus>Settings</button>';
    const settings = panel.querySelector('.agy-account-settings');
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
    let previousName, previousPhoto;
    function renderAccount() {
      const user = store.getState().userStatus;
      const label = user?.name?.trim() || user?.email?.trim() || '';
      const photo = user?.profilePictureUrl || '';
      if (label === previousName && photo === previousPhoto) return;
      previousName = label;
      previousPhoto = photo;
      name.toggleAttribute('data-agy-account-identity', !!label);
      name.textContent = label || 'Account';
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
    home.after(button, panel);
    return () => { unsubscribe(); panel.remove(); button.remove(); };
  }
  const removeAccountMenu = installAccountMenu();
  const removeQuota = installQuota();
  function installQuota() {
    const button = document.createElement('button');
    button.className = 'agy-quota-button';
    button.type = 'button';
    button.setAttribute('aria-haspopup', 'dialog');
    const windows = [
      {key:'5h', zh:'5 小时', en:'5 hours'},
      {key:'weekly', zh:'每周', en:'Weekly'}
    ];
    button.innerHTML = `<svg class="agy-quota-gauge" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <defs><linearGradient id="agy-weekly-level" x1="0" y1="1" x2="0" y2="0">
        <stop class="agy-quota-ink"/><stop class="agy-quota-paper"/>
      </linearGradient></defs>
      <circle class="agy-quota-outline" cx="12" cy="12" r="11"/>
      <circle class="agy-quota-progress" cx="12" cy="12" r="11" pathLength="100" transform="rotate(-90 12 12)"/>
      <path class="agy-quota-diamond" fill="url(#agy-weekly-level)"
        d="M11 7.8q1-1 2 0l3.2 3.2q1 1 0 2L13 16.2q-1 1-2 0L7.8 13q-1-1 0-2Z"/>
    </svg>`;
    const progress = button.querySelector('.agy-quota-progress');
    const stops = button.querySelectorAll('#agy-weekly-level stop');
    const panel = document.createElement('div');
    panel.id = 'agy-quota-panel';
    panel.popover = 'auto';
    panel.setAttribute('role', 'dialog');
    button.popoverTargetElement = panel;
    nav.append(button, panel);

    let groups = [], pending = false, generation = 0, lastRead = 0;
    const account = () => store?.getState().userStatus?.email;
    let owner = account();
    function render() {
      const zh = root.lang.startsWith('zh');
      const title = zh ? '剩余额度' : 'Remaining quota';
      const unavailable = zh ? '暂无额度信息' : 'Quota unavailable';
      panel.setAttribute('aria-label', title);
      const heading = document.createElement('strong');
      heading.textContent = title;
      panel.replaceChildren(heading);
      const geminiQuota = new Map();
      for (const group of groups) {
        if (!group.buckets?.length) continue;
        const isGemini = /^gemini(?: models)?$/i.test(group.displayName?.trim() ?? '');
        const section = document.createElement('section');
        const groupLabels = {'Gemini Models':'Gemini 模型', 'Claude and GPT models':'Claude 和 GPT 模型'};
        const groupName = (zh && groupLabels[group.displayName]) || group.displayName || (zh ? '模型额度' : 'Model quota');
        const groupTitle = document.createElement('h3');
        groupTitle.textContent = groupName;
        section.append(groupTitle);
        for (const bucket of group.buckets) {
          const windowName = {weekly:zh ? '每周' : 'Weekly', '5h':zh ? '5 小时' : '5 hours'}[bucket.window] ||
            bucket.displayName || bucket.window || title;
          const fraction = bucket.remaining?.case === 'remainingFraction' ? bucket.remaining.value : undefined;
          const valid = !bucket.disabled && Number.isFinite(fraction) && fraction >= 0 && fraction <= 1;
          const percent = valid ? Math.round(fraction * 100) : null;
          if (isGemini && valid) geminiQuota.set(bucket.window, fraction);
          const row = document.createElement('div');
          row.className = 'agy-quota-row';
          row.dataset.window = bucket.window;
          const label = document.createElement('span'), amount = document.createElement('b');
          label.textContent = windowName;
          amount.textContent = valid ? percent + '%' : bucket.disabled ? (zh ? '未启用' : 'Disabled') : '—';
          row.append(label, amount);
          const ms = Number(bucket.resetTime?.seconds) * 1000;
          if (Number.isFinite(ms) && ms > 0) {
            const reset = document.createElement('small');
            const date = new Intl.DateTimeFormat(zh ? 'zh-CN' : 'en', {month:'short', day:'numeric', hour:'2-digit', minute:'2-digit'}).format(ms);
            reset.textContent = zh ? date + ' 重置' : 'Resets ' + date;
            row.append(reset);
          }
          section.append(row);
        }
        panel.append(section);
      }
      const state = pending ? (zh ? '正在读取…' : 'Loading…') : unavailable;
      if (!panel.querySelector('section')) {
        const empty = document.createElement('small');
        empty.textContent = state;
        panel.append(empty);
      }
      const lines = [zh ? 'Gemini 剩余额度' : 'Gemini remaining quota'];
      for (const period of windows) {
        const fraction = geminiQuota.get(period.key);
        const level = fraction ?? 0;
        if (period.key === '5h') {
          progress.style.strokeDasharray = level * 100 + ' 100';
          progress.style.visibility = level > 0 ? 'visible' : 'hidden';
          button.toggleAttribute('data-hour-unknown', fraction === undefined);
        } else {
          for (const stop of stops) stop.setAttribute('offset', level);
          button.toggleAttribute('data-week-unknown', fraction === undefined);
        }
        const value = fraction === undefined ? state : Math.round(fraction * 100) + '%';
        const position = period.key === '5h' ? (zh ? '外环' : 'Ring') : (zh ? '菱形' : 'Diamond');
        lines.push(position + ' · ' + (zh ? period.zh : period.en) + '  ' + value);
      }
      button.title = lines.join('\n');
      button.setAttribute('aria-label', lines.join('，'));
    }
    async function refresh(force = false) {
      if (!quotaService || pending || document.hidden || (!force && Date.now() - lastRead < 60000)) return;
      const ticket = ++generation;
      pending = true;
      lastRead = Date.now();
      try {
        const result = await quotaService.retrieveUserQuotaSummary(force);
        if (ticket === generation) groups = result?.response?.groups ?? [];
      } catch {
        if (ticket === generation) groups = [];
      } finally {
        if (ticket === generation) { pending = false; render(); }
      }
    }
    const passiveRefresh = () => refresh();
    const unsubscribe = store?.subscribe(() => {
      if (account() === owner) return;
      owner = account();
      generation++; pending = false; lastRead = 0; groups = [];
      refresh(); render();
    });
    panel.addEventListener('toggle', () => { if (panel.matches(':popover-open')) refresh(true); });
    const language = new MutationObserver(render);
    language.observe(root, {attributes:true, attributeFilter:['lang']});
    document.addEventListener('visibilitychange', passiveRefresh);
    const interval = setInterval(passiveRefresh, 300000);
    refresh(); render();
    return () => {
      generation++; clearInterval(interval); unsubscribe?.(); language.disconnect();
      document.removeEventListener('visibilitychange', passiveRefresh);
      panel.remove(); button.remove();
    };
  }

  const removeContextMeters = installContextMeters();
  function installContextMeters() {
    const meters = new Map();
    const modelSelector = '[data-testid="agent-input-box"] .agy-composer-footer [data-testid="model-selector-trigger"]';
    function createMeter(model) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'agy-context-meter';
      button.innerHTML = '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="6" cy="6" r="5" opacity=".16"/><circle cx="6" cy="6" r="5" pathLength="100" stroke-dasharray="100" stroke-linecap="round" transform="rotate(-90 6 6)"/></svg>';
      const arc = button.querySelector('circle:last-child');
      const tip = document.createElement('div');
      tip.className = 'agy-context-tip';
      tip.popover = 'manual';
      tip.id = 'agy-context-' + crypto.randomUUID();
      tip.setAttribute('role', 'tooltip');
      tip.innerHTML = '<span></span><strong></strong><span></span>';
      const [heading, status, counts] = tip.children;
      button.setAttribute('aria-describedby', tip.id);
      const show = () => { if (!tip.matches(':popover-open')) tip.showPopover({source:button}); };
      const hide = () => { if (tip.matches(':popover-open')) tip.hidePopover(); };
      button.addEventListener('pointerenter', show);
      button.addEventListener('pointerleave', () => { if (document.activeElement !== button) hide(); });
      button.addEventListener('focus', show);
      button.addEventListener('blur', hide);
      button.addEventListener('click', show);
      button.addEventListener('keydown', event => { if (event.key === 'Escape') hide(); });
      (model.closest('.no-focus-agent-input') || model).before(button);
      document.body.append(tip);
      let last;
      return {
        update(used, total) {
          const key = [root.lang, used, total].join('/');
          if (last === key) return;
          last = key;
          const zh = root.lang.startsWith('zh');
          const locale = zh ? 'zh-CN' : 'en';
          const percent = Math.min(100, used / total * 100);
          const label = percent.toLocaleString(locale, {maximumFractionDigits:1}) + '%';
          heading.textContent = zh ? '上下文窗口' : 'Context window';
          status.textContent = zh ? '已用约 ' + label : 'About ' + label + ' used';
          counts.textContent = used.toLocaleString(locale) + ' / ' + total.toLocaleString(locale) + ' tokens';
          button.setAttribute('aria-label', heading.textContent + ' · ' + status.textContent);
          arc.style.strokeDashoffset = String(100 - percent);
          arc.style.opacity = used === 0 ? '0' : '1';
        },
        remove() { button.remove(); tip.remove(); }
      };
    }

    function refresh() {
      const visible = new Set();
      if (!document.hidden) for (const model of document.querySelectorAll(modelSelector)) {
        const id = model.closest('[data-cascade-id]')?.dataset.cascadeId;
        if (!id) continue;
        // Read the same already-mounted agent state that the conversation receives as it streams.
        let state;
        for (let fiber = model[fiberKey]; fiber; fiber = fiber.return) {
          const registry = fiber.memoizedProps?.value;
          if (registry?.getAgentStates && registry.peek) {
            state = registry.peek(id)?.getState();
            break;
          }
        }
        if (state?.conversationId !== id) continue;
        const usage = state.contextWindowUsage;
        if (!Number.isSafeInteger(usage?.estimatedTokensUsed) || usage.estimatedTokensUsed < 0 ||
            !Number.isSafeInteger(usage.maxContextTokens) || usage.maxContextTokens <= 0) continue;
        visible.add(model);
        if (!meters.has(model)) meters.set(model, createMeter(model));
        meters.get(model).update(usage.estimatedTokensUsed, usage.maxContextTokens);
      }
      for (const [model, meter] of meters) if (!visible.has(model)) {
        meter.remove();
        meters.delete(model);
      }
    }
    refresh();
    const timer = setInterval(refresh, 1000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      for (const meter of meters.values()) meter.remove();
    };
  }

  // Project headers expose a group ID, while the active project comes from the native router.
  // A CSS rule works for virtualized rows as they enter and leave the viewport.
  const projectStyle = document.createElement('style');
  projectStyle.id = 'agy-pure-project-selection';
  document.head.append(projectStyle);
  function syncLocation() {
    const url = new URL(location.href);
    if (isChatLocation(url)) {
      home.setAttribute('aria-current', 'page');
      home.href = url.href;
      sessionStorage.setItem(lastChatKey, url.pathname + url.search + url.hash);
    } else {
      home.removeAttribute('aria-current');
    }
    const project = url.searchParams.get('project');
    projectStyle.textContent = project ? `@media (min-width: 760px) {
      ${navSelector}:not(:has(.agy-sidebar-row[data-selected="true"]))
      [data-sidebar-section-drop-id="${CSS.escape(project)}"] [data-testid="project-header"] {
        background-color: var(--agy-selected) !important;
        color: var(--agy-ink) !important;
      }
    }` : '';
  }
  syncLocation();
  window.navigation?.addEventListener('currententrychange', syncLocation);
  globalThis.__agyPureSidebar = {
    nav, version,
    remove() {
      observer.disconnect();
      for (const event of titleEvents) nav.removeEventListener(event, queueTitle);
      titleMotion.removeEventListener('change', queueTitle);
      titleChanges.disconnect();
      titleSize.disconnect();
      cancelAnimationFrame(titleFrame);
      titleAnimation?.cancel();
      nav.removeEventListener('click', animateProject, true);
      foldMotion.removeEventListener('change', clearProjectMotion);
      clearProjectMotion();
      window.navigation?.removeEventListener('currententrychange', syncLocation);
      removeAccountMenu?.();
      removeQuota();
      removeContextMeters();
      home.remove();
      projectStyle.remove();
      style.remove();
      root.removeAttribute('data-agy-pure-sidebar');
      root.style.removeProperty('--agy-pure-width');
      delete globalThis.__agyPureSidebar;
    }
  };
  return version;
}
