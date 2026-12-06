// Mounted inside the host settings dialog. The native sidebar and close button stay in place.
function createSettings(pluginVersion, palettes, getPreference, save, localize) {
  const t = (id, values) => localize(getPreference().locale, id, values);
  let view;
  let openOnMount = false;
  let audioStatus = 'idle';
  let release = {status: 'idle', revision: -1};
  const pendingKey = 'agy-pure:pending-update';
  let justUpdated = false;
  try {
    justUpdated = sessionStorage.getItem(pendingKey) === pluginVersion;
    if (justUpdated) sessionStorage.removeItem(pendingKey);
  } catch {}

  function updateRelease() {
    const {status, version, notes, detail, managed} = release;
    const busy = ['checking', 'installing', 'restarting'].includes(status);
    const apply = status === 'available';
    view.action.disabled = busy || release.revision < 0 || (apply && !managed);
    view.action.textContent = apply ? t('update.install') : t('update.check');
    const messages = {
      idle: justUpdated ? t('update.complete') : '',
      checking: t('update.checking'),
      current: t('update.current'),
      unpublished: t('update.unpublished'),
      available: t('update.available', {version}) +
        (managed ? '' : t('update.managedOnly')),
      installing: t('update.installing'),
      restarting: t('update.restarting'),
      error: t('update.failed') + (release.errorId ? t(release.errorId, release.errorValues) : detail || '')
    };
    view.status.textContent = messages[status] || '';
    view.notes.hidden = !apply;
    view.notes.querySelector('summary').textContent = t('update.notes');
    view.notes.querySelector('div').textContent = notes || t('update.noNotes');
  }

  function show(active, fromAccount = false) {
    view.content.toggleAttribute('data-agy-settings-active', active);
    view.sidebar.toggleAttribute('data-agy-settings-active', active);
    view.page.hidden = !active;
    if (active) {
      view.button.setAttribute('aria-current', 'page');
      if (release.status === 'available') view.notes.open = true;
      if (fromAccount && release.status === 'available') {
        view.status.focus({preventScroll: true});
        view.action.scrollIntoView({block: 'center'});
      } else {
        view.page.querySelector('h2').focus({preventScroll: true});
      }
    } else {
      view.button.removeAttribute('aria-current');
    }
  }

  function open(nativeButton) {
    if (view?.page.isConnected) {
      show(true, true);
    } else if (nativeButton?.isConnected) {
      openOnMount = true;
      nativeButton.click();
    }
  }

  function remove() {
    if (!view) return;
    show(false);
    view.sidebar.removeEventListener('click', view.onNavigate, true);
    view.entry.remove();
    view.page.remove();
    view.style.remove();
    view = undefined;
  }

  function update() {
    if (!view) return;
    const {enabled, locale, smoothing, palette, composerGlow, showContextUsage, showGeminiQuota, audioVisualizer} = getPreference();
    const title = t('settings.menuLabel');
    view.button.textContent = title;
    view.page.querySelector('#agy-plugin-settings-heading').textContent = title;
    view.page.querySelector('#agy-plugin-version-label').textContent = t('settings.version');
    view.page.querySelector('[for="agy-interface-language"]').textContent = t('settings.displayLanguage');
    view.page.querySelector('[for="agy-font-smoothing"]').textContent = t('settings.fontSmoothing');
    view.page.querySelector('[for="agy-color-palette"]').textContent = t('settings.colorScheme');
    view.enabled.labels[0].textContent = t('settings.enablePure');
    view.enabled.checked = enabled;
    view.page.querySelector('#agy-reload-hint').textContent = t('settings.reloadHint');
    for (const control of [view.smoothing, view.palette, view.glow, view.contextUsage, view.geminiQuota, view.audio, view.autoCheck])
      control.closest('.agy-setting').hidden = !enabled;
    view.language.value = locale;
    view.smoothing.checked = smoothing;
    view.glow.labels[0].textContent = t('settings.composerGlow');
    view.glow.checked = composerGlow;
    view.page.querySelector('[for="agy-show-context-usage"]').textContent = t('settings.contextUsage');
    view.page.querySelector('[for="agy-show-gemini-quota"]').textContent = t('settings.sidebarGeminiQuota');
    view.contextUsage.checked = showContextUsage;
    view.geminiQuota.checked = showGeminiQuota;
    view.autoCheck.checked = getPreference().autoCheckUpdates;
    view.autoCheck.labels[0].textContent = t('settings.autoCheckUpdates');
    view.audio.checked = audioVisualizer;
    view.audio.labels[0].textContent = t('settings.audioVisualizer');
    const hint = {
      unsupported: t('audio.unsupported'),
      unavailable: t('audio.unavailable'),
      'build-error': t('audio.buildError'),
      starting: t('audio.starting')
    };
    if (/^Win/.test(navigator.platform)) {
      hint.starting = t('audio.windowsStarting');
      hint.unavailable = t('audio.windowsUnavailable');
      hint['build-error'] = t('audio.windowsBuildError');
    }
    view.audioHint.textContent = (audioVisualizer && hint[audioStatus]) ||
      t('audio.description');
    for (const option of view.palette.options) option.textContent = palettes[option.value].label[locale];
    view.palette.value = palette;
    updateRelease();
  }

  function mount() {
    const sidebar = document.querySelector('[data-testid="settings-sidebar"]');
    const anchor = sidebar?.querySelector('[data-testid="settings-nav-item-Appearance"]')?.parentElement;
    const content = sidebar?.closest('[data-split-root]')?.querySelector(':scope > [data-split-fill-edge]');
    if (view && view.sidebar === sidebar && view.content === content && view.entry.isConnected && view.page.isConnected) return;
    remove();
    if (!anchor || !content) return;

    const entry = document.createElement('div');
    entry.className = 'relative group/nav-item mx-2';
    entry.dataset.agyPluginSettings = '';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'w-full rounded-lg px-2 py-1 text-left text-secondary-foreground hover:bg-sidebar-muted';
    button.setAttribute('aria-controls', 'agy-plugin-settings-page');
    entry.append(button);

    const page = document.createElement('section');
    page.id = 'agy-plugin-settings-page';
    page.dataset.agyPluginSettings = '';
    page.hidden = true;
    page.setAttribute('aria-labelledby', 'agy-plugin-settings-heading');
    page.innerHTML = `<div class="mx-auto w-full max-w-2xl">
      <h2 id="agy-plugin-settings-heading" tabindex="-1"></h2>
      <div class="agy-setting"><div><label for="agy-enable-pure"></label><div id="agy-reload-hint"></div></div>
        <input id="agy-enable-pure" type="checkbox" role="switch" aria-describedby="agy-reload-hint"></div>
      <div class="agy-setting"><label for="agy-interface-language"></label>
        <select id="agy-interface-language">
          <option value="en" lang="en">English</option>
          <option value="zh-CN" lang="zh-CN">简体中文</option>
          <option value="zh-TW" lang="zh-TW">繁體中文</option>
          <option value="ja" lang="ja">日本語</option>
          <option value="ko" lang="ko">한국어</option>
        </select></div>
      <div class="agy-setting"><label for="agy-font-smoothing"></label>
        <input id="agy-font-smoothing" type="checkbox" role="switch"></div>
      <div class="agy-setting"><label for="agy-color-palette"></label>
        <select id="agy-color-palette"></select></div>
      <div class="agy-setting"><label for="agy-composer-glow"></label>
        <input id="agy-composer-glow" type="checkbox" role="switch"></div>
      <div class="agy-setting"><label for="agy-show-context-usage"></label>
        <input id="agy-show-context-usage" type="checkbox" role="switch"></div>
      <div class="agy-setting"><label for="agy-show-gemini-quota"></label>
        <input id="agy-show-gemini-quota" type="checkbox" role="switch"></div>
      <div class="agy-setting"><div><label for="agy-audio-visualizer"></label>
        <div id="agy-audio-hint" role="status"></div></div>
        <input id="agy-audio-visualizer" type="checkbox" role="switch" aria-describedby="agy-audio-hint"></div>
      <div class="agy-setting"><span>GitHub</span>
        <a href="https://github.com/imhanjie/agy-theme-pure" target="_blank" rel="noopener noreferrer">github.com/imhanjie/agy-theme-pure</a></div>
      <div class="agy-setting"><label for="agy-auto-check-updates"></label>
        <input id="agy-auto-check-updates" type="checkbox" role="switch"></div>
      <div class="agy-setting"><span id="agy-plugin-version-label"></span>
        <div class="agy-update-actions"><span id="agy-plugin-version"></span><button type="button" id="agy-update-action"></button></div></div>
      <div role="status" tabindex="-1" class="agy-update-status"></div>
      <details class="agy-update-notes" hidden><summary></summary><div></div></details>
    </div>`;
    page.querySelector('#agy-plugin-version').textContent = 'v' + pluginVersion;
    const style = document.createElement('style');
    style.textContent = `
      [data-agy-settings-active][data-split-fill-edge] > :not(#agy-plugin-settings-page) { display: none !important; }
      [data-testid="settings-sidebar"][data-agy-settings-active] [data-testid^="settings-nav-item-"].bg-sidebar-secondary { background: transparent; }
      [data-agy-plugin-settings] button[aria-current="page"] { background: var(--sidebar-secondary); color: var(--foreground); }
      #agy-plugin-settings-page { box-sizing: border-box; height: 100%; width: 100%; overflow: auto; padding: 2rem clamp(1rem, 4vw, 3rem); }
      #agy-plugin-settings-heading { margin: 0 0 1rem; font-size: 1.25rem; font-weight: 600; outline: none; }
      .agy-setting { display: flex; align-items: center; justify-content: space-between; gap: 1rem; min-height: 3.25rem; border-bottom: 1px solid var(--border); }
      .agy-setting[hidden] { display: none; }
      .agy-setting a { color: var(--link, currentColor); overflow-wrap: anywhere; text-decoration: underline; text-underline-offset: .15em; }
      #agy-reload-hint, #agy-audio-hint { font-size: .85em; color: var(--muted-foreground); margin: .2rem 0 .4rem; }
      .agy-update-actions { display: flex; align-items: center; gap: .75rem; }
      .agy-update-actions button { padding: .3rem .65rem; border: 1px solid var(--border); border-radius: .5rem; cursor: pointer; }
      .agy-update-actions button:disabled { opacity: .6; cursor: default; }
      .agy-update-status:not(:empty), .agy-update-notes { margin-top: .65rem; }
      .agy-update-notes div { white-space: pre-wrap; overflow-wrap: anywhere; }
      .agy-setting select { font: inherit; color: inherit; background: var(--card); border: 1px solid var(--border); border-radius: .5rem; padding: .3rem .6rem; }
      .agy-setting input { appearance: none; display: inline-flex; align-items: center; width: 2.25rem; height: 1.35rem; padding: 2px; border: 1px solid var(--border); border-radius: 2rem; background: var(--muted); cursor: pointer; }
      .agy-setting input::before { content: ""; width: .95rem; height: .95rem; border-radius: 50%; background: var(--muted-foreground); }
      .agy-setting input:checked { justify-content: flex-end; background: var(--foreground); }
      .agy-setting input:checked::before { background: var(--background); }
      .agy-setting :is(input, select):focus-visible { outline: 2px solid var(--foreground); outline-offset: 2px; }
    `;
    const action = page.querySelector('#agy-update-action');
    const status = page.querySelector('.agy-update-status');
    const notes = page.querySelector('.agy-update-notes');
    action.addEventListener('click', event => {
      if (!event.isTrusted || action.disabled) return;
      const apply = release.status === 'available' && release.managed;
      if (apply) {
        try { sessionStorage.setItem(pendingKey, release.version); } catch {}
      }
      justUpdated = false;
      window.__agyPureUpdate(apply ? 'apply:' + release.version : 'check');
      release = {...release, status: apply ? 'installing' : 'checking'};
      updateRelease();
    });
    const enabled = page.querySelector('#agy-enable-pure');
    enabled.addEventListener('change', () => {
      try { sessionStorage.setItem('agy-pure:reopen-settings', '1'); } catch {}
      save({enabled: enabled.checked});
    });
    const autoCheck = page.querySelector('#agy-auto-check-updates');
    autoCheck.addEventListener('change', () => save({autoCheckUpdates: autoCheck.checked}));
    const audio = page.querySelector('#agy-audio-visualizer');
    const audioHint = page.querySelector('#agy-audio-hint');
    audio.addEventListener('change', () => save({audioVisualizer: audio.checked}));
    const language = page.querySelector('#agy-interface-language');
    const smoothing = page.querySelector('#agy-font-smoothing');
    if (/^Win/.test(navigator.platform)) smoothing.closest('.agy-setting').style.display = 'none';
    const palette = page.querySelector('#agy-color-palette');
    for (const id of Object.keys(palettes)) palette.add(new Option(palettes[id].label.en, id));
    const glow = page.querySelector('#agy-composer-glow');
    glow.addEventListener('change', () => save({composerGlow: glow.checked}));
    const contextUsage = page.querySelector('#agy-show-context-usage');
    const geminiQuota = page.querySelector('#agy-show-gemini-quota');
    language.addEventListener('change', () => save({locale: language.value}));
    smoothing.addEventListener('change', () => save({smoothing: smoothing.checked}));
    palette.addEventListener('change', () => save({palette: palette.value}));
    contextUsage.addEventListener('change', () => save({showContextUsage: contextUsage.checked}));
    geminiQuota.addEventListener('change', () => save({showGeminiQuota: geminiQuota.checked}));
    const onNavigate = event => {
      if (!page.hidden && !entry.contains(event.target) && event.target.closest('button, a, input')) show(false);
    };
    view = {sidebar, content, entry, button, page, style, enabled, language, smoothing, palette, glow, contextUsage, geminiQuota, audio, audioHint, autoCheck, action, status, notes, onNavigate};
    button.addEventListener('click', () => show(true));
    sidebar.addEventListener('click', onNavigate, true);
    document.head.append(style);
    anchor.parentElement.append(entry);
    content.append(page);
    update();
    try {
      if (sessionStorage.getItem('agy-pure:reopen-settings')) {
        openOnMount = true;
        sessionStorage.removeItem('agy-pure:reopen-settings');
      }
    } catch {}
    if (openOnMount || justUpdated) show(true, openOnMount);
    openOnMount = false;
  }
  function setUpdateState(state) {
    const newVersion = state.status === 'available' && (release.status !== 'available' || release.version !== state.version);
    release = state;
    document.documentElement.toggleAttribute('data-agy-update-available', state.status === 'available');
    if (view && newVersion) view.notes.open = true;
    if (state.status === 'error') {
      try { sessionStorage.removeItem(pendingKey); } catch {}
    }
    if (view) updateRelease();
  }
  function setAudioStatus(value) {
    if (audioStatus === value) return;
    audioStatus = value;
    update();
  }
  return {mount, open, update, remove, setUpdateState, setAudioStatus, get revision() { return release.revision; }, detached: () => view && (!view.entry.isConnected || !view.page.isConnected)};
}

// Keep settings and shared preferences available even when the workbench is otherwise untouched.
function mountWorkbench(preference, version, normalizePreference, palettes, pluginVersion, localize, createText, mountTheme, catalogs) {
  const previous = window.__agyPureLanguage;
  if (previous?.version === version) {
    previous.sync(preference);
    return;
  }
  previous?.remove();
  const key = 'agy-pure:display-language';
  let pref = preference;
  try {
    const saved = normalizePreference(JSON.parse(localStorage.getItem(key)), palettes);
    if (saved && saved.time > pref.time) pref = saved;
  } catch {}
  let text, textUsesTheme;
  const root = document.documentElement;
  const themeAttributes = ['data-agy-palette', 'data-agy-font-smoothing', 'data-agy-composer-glow',
    'data-agy-audio-visualizer', 'data-agy-context-usage', 'data-agy-gemini-quota'];
  const settings = createSettings(pluginVersion, palettes, () => pref, change => {
    sync({...pref, ...change, time: Math.max(Date.now(), pref.time + 1)});
    window.__agyPureSaveLanguage?.(JSON.stringify(pref));
  }, localize);

  function sync(input) {
    const value = normalizePreference(input, palettes);
    if (!value || value.time < pref.time) return;
    pref = value;
    if (value.time) {
      try {
        const json = JSON.stringify(value);
        if (localStorage.getItem(key) !== json) localStorage.setItem(key, json);
      } catch {}
    }
    if (value.enabled) {
      root.dataset.agyPalette = value.palette;
      root.dataset.agyFontSmoothing = value.smoothing ? 'on' : 'off';
      root.toggleAttribute('data-agy-composer-glow', value.composerGlow);
      root.toggleAttribute('data-agy-audio-visualizer', value.audioVisualizer);
      root.dataset.agyContextUsage = value.showContextUsage ? 'on' : 'off';
      root.dataset.agyGeminiQuota = value.showGeminiQuota ? 'on' : 'off';
    } else {
      window.__agyPureSidebar?.remove();
      for (const attr of themeAttributes) root.removeAttribute(attr);
    }
    const translate = value.locale !== 'en';
    if (text && (textUsesTheme !== value.enabled || !value.enabled && !translate)) {
      text.remove();
      text = undefined;
    }
    if (value.enabled || translate) {
      textUsesTheme = value.enabled;
      text ??= createText(value.enabled);
      text.setLocale(translate ? value.locale : '');
    }
    if (value.enabled) mountTheme?.();
    settings.update();
  }

  const onStorage = event => {
    if (event.key === key && event.newValue) { try { sync(JSON.parse(event.newValue)); } catch {} }
  };
  window.addEventListener('storage', onStorage);
  sync(pref);
  settings.mount();
  const ignoredRoots = '[data-agy-plugin-settings],.prose,.markdown-body,.monaco-editor,.cm-editor,.xterm,[data-testid="autoscroll-viewport"],[data-testid="sidecar-logs-content"],[data-testid="terminal-surface"]';
  let mountFrame = 0;
  function scheduleMount() {
    if (mountFrame) return;
    mountFrame = requestAnimationFrame(() => {
      mountFrame = 0;
      if (settings.detached() || document.querySelector('[data-testid="settings-sidebar"]')) settings.mount();
    });
  }
  const observer = new MutationObserver(records => {
    if (settings.detached()) { scheduleMount(); return; }
    for (const record of records) {
      if (!record.addedNodes.length && !record.removedNodes.length) continue;
      const target = record.target;
      if (target.nodeType === 1 && target.closest(ignoredRoots)) continue;
      scheduleMount();
      return;
    }
  });
  observer.observe(document.body, {subtree:true, childList:true});
  window.__agyPureLanguage = {
    version, sync, get preference() { return pref; },
    get paletteCanvas() { return pref.enabled ? palettes[pref.palette].canvas : undefined; },
    hasCatalog: locale => !catalogs || locale === 'en' || Boolean(catalogs[locale]?.host),
    loadCatalog(locale, catalog) {
      if (!catalogs || !catalog) return;
      catalogs[locale] = catalog;
      text?.addCatalog?.(locale, catalog);
      if (pref.locale === locale) {
        if (locale !== 'en') {
          textUsesTheme = pref.enabled;
          text ??= createText(pref.enabled);
          text.setLocale(locale);
        }
        settings.update();
      }
    },
    menuLabel: (id, label) => text?.menuLabel(id, label) ?? label,
    openThemeSettings: settings.open, setUpdateState: settings.setUpdateState, setAudioStatus: settings.setAudioStatus,
    get updateRevision() { return settings.revision; },
    remove() {
      cancelAnimationFrame(mountFrame);
      observer.disconnect();
      window.removeEventListener('storage', onStorage);
      text?.remove();
      settings.remove();
      for (const attr of themeAttributes) root.removeAttribute(attr);
      root.removeAttribute('data-agy-update-available');
      delete window.__agyPureLanguage;
    }
  };
}
