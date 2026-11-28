// Invoked inside a verified Antigravity document by the local loader.
function mountSidebar(css, version, localize) {
  const navSelector = '[data-testid="sidebar-split"] [role="navigation"]';
  const nav = document.querySelector(navSelector);
  if (!nav?.closest('.agy-shell') && !document.querySelector('.settings-modal-container')) return null;
  const previous = globalThis.__agyPureSidebar;
  if (previous?.version === version && previous.nav === nav) return version;
  previous?.remove();
  const root = document.documentElement;
  const t = (zh, en) => localize(root.lang, zh, en);
  const style = document.createElement('style');
  style.id = 'agy-pure-sidebar-style';
  style.textContent = css;
  document.head.append(style);
  root.setAttribute('data-agy-pure-sidebar', '');
  if (!nav) {
    globalThis.__agyPureSidebar = {nav, version, remove() {
      style.remove();
      root.removeAttribute('data-agy-pure-sidebar');
      delete globalThis.__agyPureSidebar;
    }};
    return version;
  }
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
    panel.innerHTML = `<div class="agy-account-profile">
      <span class="agy-avatar"></span>
      <div class="agy-account-details">
        <span class="agy-account-name"></span>
        <span class="agy-account-email" data-agy-account-identity></span>
      </div>
    </div><button type="button" class="agy-account-settings" autofocus>Settings</button>`;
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
    const email = panel.querySelector('.agy-account-email');
    let previousName, previousEmail, previousPhoto;
    function renderAccount() {
      const user = store.getState().userStatus;
      const address = user?.email?.trim() || '';
      const label = user?.name?.trim() || address;
      const photo = user?.profilePictureUrl || '';
      if (label === previousName && address === previousEmail && photo === previousPhoto) return;
      previousName = label;
      previousEmail = address;
      previousPhoto = photo;
      name.toggleAttribute('data-agy-account-identity', !!label);
      name.textContent = label || 'Account';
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
    home.after(button, panel);
    return () => { unsubscribe(); panel.remove(); button.remove(); };
  }
  const removeAccountMenu = installAccountMenu();
  let removeQuota;
  function syncQuota() {
    if (root.dataset.agyGeminiQuota === 'on') {
      removeQuota ??= installQuota();
    } else if (removeQuota) {
      removeQuota();
      removeQuota = undefined;
    }
  }
  const quotaPreferenceObserver = new MutationObserver(syncQuota);
  quotaPreferenceObserver.observe(root, {attributes:true, attributeFilter:['data-agy-gemini-quota']});
  syncQuota();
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
      const localized = root.lang.startsWith('zh') || root.lang === 'ja' || root.lang === 'ko';
      const title = t('订阅额度', 'Subscription quota');
      const unavailable = t('暂无额度信息', 'Quota unavailable');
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
        const groupName = (isGemini && t('Gemini 模型', group.displayName)) || (isClaude && t('Claude 和 GPT 模型', group.displayName)) ||
          group.displayName || t('模型额度', 'Model quota');
        const groupTitle = document.createElement('h3');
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
          const windowName = {weekly:t('本周', 'This week'), '5h':t('5 小时', '5 hours')}[bucket.window] ||
            bucket.displayName || bucket.window || title;
          const fraction = bucket.remaining?.case === 'remainingFraction' ? bucket.remaining.value : undefined;
          const valid = !bucket.disabled && Number.isFinite(fraction) && fraction >= 0 && fraction <= 1;
          const percent = valid ? Math.round(fraction * 100) : null;
          if (isGemini && valid) geminiQuota.set(bucket.window, fraction);
          const row = document.createElement('div');
          row.className = 'agy-quota-row';
          row.dataset.window = bucket.window;
          const label = document.createElement('span'), amount = document.createElement('span');
          label.textContent = windowName;
          row.append(label, amount);
          if (valid) {
            const remaining = localized ? t('剩余 ') + percent + '%' : percent + '% left';
            let detail = '';
            const ms = Number(bucket.resetTime?.seconds) * 1000;
            if (fraction === 1) detail = t('可用', 'available');
            else if (Number.isFinite(ms) && ms > 0) {
              const weekly = bucket.window === 'weekly';
              let time = new Intl.DateTimeFormat(root.lang || 'en', {
                weekday: weekly && !localized ? 'short' : undefined, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
              }).format(ms);
              if (weekly && localized) time = new Intl.DateTimeFormat(root.lang, {weekday: 'short'}).format(ms) + ' ' + time;
              detail = localized ? time + t(' 重置') : 'resets ' + time;
              amount.title = new Date(ms).toLocaleString(root.lang || 'en');
            }
            amount.textContent = detail ? remaining + ' · ' + detail : remaining;
            const bar = document.createElement('progress');
            bar.max = 1;
            bar.value = fraction;
            bar.setAttribute('aria-label', groupName + ' · ' + windowName);
            bar.setAttribute('aria-valuetext', remaining);
            row.append(bar);
          } else {
            amount.textContent = bucket.disabled ? t('未启用', 'Disabled') : unavailable;
          }
          section.append(row);
        }
        panel.append(section);
      }
      const state = pending ? t('正在读取…', 'Loading…') : unavailable;
      if (!panel.querySelector('section')) {
        const empty = document.createElement('small');
        empty.textContent = state;
        panel.append(empty);
      }
      const lines = [t('Gemini 剩余额度', 'Gemini remaining quota')];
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
        const position = period.key === '5h' ? t('外环', 'Ring') : t('菱形', 'Diamond');
        lines.push(position + ' · ' + t(period.zh, period.en) + '  ' + value);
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
    const interval = setInterval(passiveRefresh, 10 * 60 * 1000);
    refresh(); render();
    return () => {
      generation++; clearInterval(interval); unsubscribe?.(); language.disconnect();
      document.removeEventListener('visibilitychange', passiveRefresh);
      panel.remove(); button.remove();
    };
  }

  function createContextCard() {
    const panel = document.createElement('section');
    panel.className = 'agy-context-card';
    panel.popover = 'auto';
    panel.id = 'agy-context-' + crypto.randomUUID();
    panel.setAttribute('role', 'dialog');
    document.body.append(panel);
    const heading = document.createElement('h3');
    panel.append(heading);
    function detail(parent = panel, className = 'agy-usage-detail') {
      const row = document.createElement('div');
      row.className = className;
      row.innerHTML = '<span></span><span></span>';
      parent.append(row);
      return (name, value) => {
        row.firstChild.textContent = name;
        row.lastChild.textContent = value;
      };
    }

    function metric() {
      const row = document.createElement('div');
      row.className = 'agy-usage-metric';
      row.innerHTML = '<div><span></span><strong></strong></div><progress max="100" value="0"></progress>';
      const [label, amount] = row.firstChild.children;
      const bar = row.lastChild;
      panel.append(row);
      return (name, ratio, prefix = '') => {
        const value = ratio === null ? null : Math.max(0, Math.min(100, ratio * 100));
        let text = t('暂无数据', 'No data');
        if (value !== null) text = prefix + value.toLocaleString(root.lang || 'en', {maximumFractionDigits: 1}) + '%';
        if (label.textContent !== name) label.textContent = name;
        if (amount.textContent !== text) amount.textContent = text;
        if (bar.value !== (value ?? 0)) bar.value = value ?? 0;
        bar.setAttribute('aria-label', name);
        bar.setAttribute('aria-valuetext', text);
        bar.setAttribute('aria-hidden', String(value === null));
      };
    }
    const context = metric();
    const breakdown = document.createElement('details');
    breakdown.className = 'agy-context-breakdown';
    breakdown.innerHTML = '<summary><span></span><span></span></summary><table><thead><tr><th scope="col"></th><th scope="col"></th><th scope="col"></th></tr></thead><tbody></tbody></table>';
    panel.append(breakdown);
    const [summary, table] = breakdown.children;
    const [detailsLabel, actionLabel] = summary.children;
    const groupLabels = new Map([
      ['System Prompt', '系统提示词'], ['Subagents', '子代理'], ['Skills', '技能'],
      ['Plugins', '插件'], ['Rules', '规则'], ['Tools', '工具'], ['Chat Messages', '聊天消息']
    ]);
    const compact = new Intl.NumberFormat('en', {notation: 'compact', maximumFractionDigits: 1});
    const modelRow = detail(), cache = detail(panel, 'agy-usage-detail agy-cache-rate');
    const answerSection = document.createElement('section');
    answerSection.className = 'agy-last-answer';
    const answerTitle = document.createElement('h4');
    answerSection.append(answerTitle);
    panel.append(answerSection);
    const outputRow = detail(answerSection), speedRow = detail(answerSection), firstTokenRow = detail(answerSection);
    const answerCache = detail(answerSection, 'agy-usage-detail agy-cache-rate');
    let id, usage, counts, modelName, answerTokens, answerStep;
    const visible = () => !document.hidden && root.dataset.agyOverviewUsage !== 'off' && panel.matches(':popover-open');
    let painted;
    function paint() {
      const groups = (usage?.tokenGroups ?? []).filter(g => g?.name && Number.isSafeInteger(g.numTokens) && g.numTokens >= 0);
      const answer = counts?.answer?.step === answerStep ? counts?.answer : null;
      const key = JSON.stringify([root.lang, usage?.estimatedTokensUsed, usage?.maxContextTokens,
        counts?.read, counts?.total, counts === undefined, modelName, answerTokens, answer, breakdown.open,
        groups.map(g => [g.name, g.numTokens])]);
      if (key === painted) return;
      painted = key;
      const name = t('本次会话', 'This session');
      heading.textContent = name;
      panel.setAttribute('aria-label', name);
      const prefix = usage ? compact.format(usage.estimatedTokensUsed) + ' / ' + compact.format(usage.maxContextTokens) + ' · ' : '';
      context(t('上下文', 'Context'), usage ? usage.estimatedTokensUsed / usage.maxContextTokens : null, prefix);
      breakdown.hidden = !groups.length;
      detailsLabel.textContent = t('明细', 'Details');
      actionLabel.textContent = breakdown.open ? t('收起', 'Collapse') : t('展开', 'Expand');
      if (breakdown.open) {
        const headers = table.tHead.rows[0].cells;
        headers[0].textContent = t('类别', 'Category');
        headers[1].textContent = t('用量', 'Usage');
        headers[2].textContent = t('占已用', '% of used');
        const locale = root.lang || 'en';
        const body = table.tBodies[0];
        body.replaceChildren();
        groups.sort((a, b) => b.numTokens - a.numTokens);
        for (const group of groups) {
          const row = body.insertRow();
          row.insertCell().textContent = t(groupLabels.get(group.name), group.name) || group.name;
          const thousands = group.numTokens / 1000;
          row.insertCell().textContent = thousands.toLocaleString(locale, {maximumFractionDigits: thousands < 1 ? 3 : 1}) + 'K';
          row.insertCell().textContent = usage.estimatedTokensUsed > 0
            ? (group.numTokens / usage.estimatedTokensUsed).toLocaleString(locale, {style: 'percent', maximumFractionDigits: 1}) : '—';
        }
      }
      modelRow(t('模型', 'Model'), modelName || '—');
      const cacheLabel = t('缓存命中率', 'Cache hit rate');
      const cachePercent = stats => stats?.total > 0
        ? (stats.read / stats.total).toLocaleString(root.lang || 'en', {style: 'percent', maximumFractionDigits: 1})
        : '—';
      cache(cacheLabel, cachePercent(counts));
      answerTitle.textContent = t('上次回答', 'Last answer');
      outputRow(t('正文用量', 'Response tokens'), answerTokens == null ? '—' : answerTokens.toLocaleString(root.lang || 'en') + ' tok');
      speedRow(t('生成速率', 'Generation speed'), answer?.tps == null ? '—' : answer.tps.toFixed(1) + ' TPS');
      firstTokenRow(t('首 Token 耗时', 'Time to first token'), answer?.ttft == null ? '—' : answer.ttft.toFixed(2) + ' s');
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
    const modelSelector = '[data-testid="agent-input-box"] .agy-composer-footer [data-testid="model-selector-trigger"]';
    function watchComposer(frame, agent, id) {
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
      let closeTimer;
      const cancelClose = () => clearTimeout(closeTimer);
      const scheduleClose = () => {
        cancelClose();
        closeTimer = setTimeout(() => {
          if (!button.matches(':hover, :focus') && !tip.matches(':hover, :focus-within') && tip.matches(':popover-open')) tip.hidePopover();
        }, 180);
      };
      function show() {
        cancelClose();
        if (root.dataset.agyOverviewUsage === 'off' || tip.matches(':popover-open')) return;
        tip.showPopover({source:button});
        refresh();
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
      return {
        card,
        update(used, total) {
          const enabled = root.dataset.agyOverviewUsage !== 'off';
          if (!enabled && tip.matches(':popover-open')) tip.hidePopover();
          const key = [root.lang, used, total, enabled].join('/');
          if (last === key) return;
          last = key;
          const locale = root.lang || 'en';
          const percent = Math.min(100, used / total * 100);
          const label = percent.toLocaleString(locale, {maximumFractionDigits:1}) + '%';
          button.setAttribute('aria-label', t('上下文使用情况 · ', 'Context usage · ') + label);
          button.title = enabled ? '' : used.toLocaleString(locale) + ' / ' + total.toLocaleString(locale) + ' · ' + label;
          arc.style.strokeDashoffset = String(100 - percent);
          arc.style.opacity = used === 0 ? '0' : '1';
        },
        remove() { cancelClose(); button.remove(); card.remove(); }
      };
    }

    function refresh() {
      const visible = new Set();
      const frames = new Set();
      if (!document.hidden) for (const model of document.querySelectorAll(modelSelector)) {
        const id = model.closest('[data-cascade-id]')?.dataset.cascadeId;
        if (!id) continue;
        // Read the same already-mounted agent state that the conversation receives as it streams.
        let agent;
        for (let fiber = model[fiberKey]; fiber; fiber = fiber.return) {
          const registry = fiber.memoizedProps?.value;
          if (registry?.getAgentStates && registry.peek) {
            agent = registry.peek(id);
            break;
          }
        }
        const frame = model.closest('.surface-composer');
        if (frame && agent?.onDidChange) {
          frames.add(frame);
          const previous = composerActivity.get(frame);
          if (previous?.agent !== agent || previous.id !== id) {
            previous?.remove();
            composerActivity.set(frame, watchComposer(frame, agent, id));
          }
        }
        const state = agent?.getState();
        const usage = state?.conversationId === id ? state.contextWindowUsage : null;
        const valid = Number.isSafeInteger(usage?.estimatedTokensUsed) && usage.estimatedTokensUsed >= 0 &&
          Number.isSafeInteger(usage.maxContextTokens) && usage.maxContextTokens > 0;
        if (!valid || root.dataset.agyContextUsage === 'off') continue;
        visible.add(model);
        if (!meters.has(model)) meters.set(model, createMeter(model));
        const meter = meters.get(model);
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
          meter.card.update(id, usage, model.innerText.trim(),
            Number.isSafeInteger(tokens) && tokens > 0 ? tokens : null, index >= 0 ? offset + index : null);
        }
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
    const timer = setInterval(refresh, 1000);
    const preferenceObserver = new MutationObserver(refresh);
    preferenceObserver.observe(root, {attributes: true, attributeFilter: ['data-agy-context-usage', 'data-agy-overview-usage']});
    document.addEventListener('visibilitychange', refresh);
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
        for (const meter of meters.values()) meter.remove();
        for (const watcher of composerActivity.values()) watcher.remove();
      }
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
  const railSelector = '[data-testid="conversation-navigator"]';
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  function wantsAudio() {
    return root.hasAttribute('data-agy-audio-visualizer') && !document.hidden && !reducedMotion.matches &&
      Array.from(document.querySelectorAll(railSelector)).some(rail => rail.getClientRects().length && rail.querySelector('li > button'));
  }
  function audioFrame(bands) {
    const peak = bands ? Math.max(...bands) : 0;
    for (const rail of document.querySelectorAll(railSelector)) {
      for (let i = 0; i < 8; i++) {
        const property = '--agy-audio-' + i;
        if (!peak) rail.style.removeProperty(property);
        else rail.style.setProperty(property, ((bands[i] * .82 + peak * .18) * .18).toFixed(1) + 'px');
      }
    }
  }
  globalThis.__agyPureSidebar = {
    nav, version, wantsAudio, audioFrame, usageRequest: usageUI.usageRequest, setCacheUsage: usageUI.receive,
    remove() {
      observer.disconnect();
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
      removeAccountMenu?.();
      quotaPreferenceObserver.disconnect();
      removeQuota?.();
      usageUI.remove();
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
