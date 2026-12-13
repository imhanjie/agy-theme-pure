// Mounted inside the host settings dialog. The native sidebar and close button stay in place.
function createSettings(pluginVersion, palettes, spinners, getPreference, save, localize) {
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
      view.closeSpinnerMenu?.();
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
    view.closeSpinnerMenu?.();
    document.removeEventListener('pointerdown', view.onDocumentPointerDown, true);
    document.removeEventListener('keydown', view.onDocumentKeyDown, true);
    view.sidebar.removeEventListener('click', view.onNavigate, true);
    view.entry.remove();
    view.page.remove();
    view.style.remove();
    view = undefined;
  }

  function update() {
    if (!view) return;
    const {enabled, locale, smoothing, palette, spinner, composerGlow, showContextUsage, showGeminiQuota, quotaStyle, audioVisualizer} = getPreference();
    const title = t('settings.menuLabel');
    view.button.textContent = title;
    view.page.querySelector('#agy-plugin-settings-heading').textContent = title;
    view.page.querySelector('#agy-plugin-version-label').textContent = t('settings.version');
    view.page.querySelector('[for="agy-interface-language"]').textContent = t('settings.displayLanguage');
    view.page.querySelector('[for="agy-font-smoothing"]').textContent = t('settings.fontSmoothing');
    view.page.querySelector('[for="agy-color-palette"]').textContent = t('settings.colorScheme');
    view.page.querySelector('#agy-tool-spinner-label').textContent = t('settings.toolSpinner');
    view.enabled.labels[0].textContent = t('settings.enablePure');
    view.enabled.checked = enabled;
    view.page.querySelector('#agy-reload-hint').textContent = t('settings.reloadHint');
    for (const control of [view.smoothing, view.palette, view.spinnerTrigger, view.glow, view.contextUsage, view.geminiQuota, view.audio, view.autoCheck])
      control.closest('.agy-setting').hidden = !enabled;
    if (!enabled) view.closeSpinnerMenu?.();
    view.language.value = locale;
    view.smoothing.checked = smoothing;
    view.glow.labels[0].textContent = t('settings.composerGlow');
    view.glow.checked = composerGlow;
    view.page.querySelector('[for="agy-show-context-usage"]').textContent = t('settings.contextUsage');
    view.page.querySelector('[for="agy-show-gemini-quota"]').textContent = t('settings.sidebarGeminiQuota');
    view.contextUsage.checked = showContextUsage;
    view.geminiQuota.checked = showGeminiQuota;
    view.quotaStyle.closest('.agy-setting').hidden = !enabled || !showGeminiQuota;
    view.quotaStyle.labels[0].textContent = t('settings.quotaStyle');
    view.quotaStyle.options[0].textContent = t('settings.quotaTicks');
    view.quotaStyle.options[1].textContent = t('settings.quotaLine');
    view.quotaStyle.value = quotaStyle;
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
    const currentSpinner = spinners[spinner] ? spinner : 'orb';
    view.spinnerPreview.dataset.spinner = currentSpinner;
    view.spinnerText.textContent = spinners[currentSpinner].label[locale] ?? spinners[currentSpinner].label.en;
    for (const option of view.spinnerOptions) {
      const id = option.dataset.value;
      const selected = id === currentSpinner;
      option.setAttribute('aria-selected', String(selected));
      option.querySelector('.agy-spinner-option-name').textContent = spinners[id].label[locale] ?? spinners[id].label.en;
    }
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
      <h2 id="agy-plugin-settings-heading" class="text-2xl font-semibold" tabindex="-1"></h2>
      <div class="agy-setting"><div><label for="agy-enable-pure"></label><div id="agy-reload-hint" class="text-sm text-muted-foreground"></div></div>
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
      <div class="agy-setting"><span id="agy-tool-spinner-label"></span>
        <div class="agy-spinner-picker">
          <button type="button" id="agy-tool-spinner" class="agy-spinner-trigger" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="agy-tool-spinner-label agy-tool-spinner-text">
            <span class="agy-spinner-preview" aria-hidden="true"></span>
            <span id="agy-tool-spinner-text" class="agy-spinner-label"></span>
            <svg class="agy-spinner-chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4.5 6.5 8 10l3.5-3.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
          <div id="agy-tool-spinner-menu" class="agy-spinner-menu" role="listbox" aria-labelledby="agy-tool-spinner-label" hidden></div>
        </div></div>
      <div class="agy-setting"><label for="agy-composer-glow"></label>
        <input id="agy-composer-glow" type="checkbox" role="switch"></div>
      <div class="agy-setting"><label for="agy-show-context-usage"></label>
        <input id="agy-show-context-usage" type="checkbox" role="switch"></div>
      <div class="agy-setting"><label for="agy-show-gemini-quota"></label>
        <input id="agy-show-gemini-quota" type="checkbox" role="switch"></div>
      <div class="agy-setting"><label for="agy-quota-style"></label>
        <select id="agy-quota-style"><option value="ticks"></option><option value="line"></option></select></div>
      <div class="agy-setting"><div><label for="agy-audio-visualizer"></label>
        <div id="agy-audio-hint" class="text-sm text-muted-foreground" role="status"></div></div>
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
      #agy-plugin-settings-heading { margin: 0 0 1rem; outline: none; }
      .agy-setting { display: flex; align-items: center; justify-content: space-between; gap: 1rem; min-height: 3.25rem; border-bottom: 1px solid var(--border); }
      .agy-setting[hidden] { display: none; }
      .agy-setting a { color: var(--link, currentColor); overflow-wrap: anywhere; text-decoration: underline; text-underline-offset: .15em; }
      #agy-reload-hint, #agy-audio-hint { margin: .2rem 0 .4rem; }
      .agy-update-actions { display: flex; align-items: center; gap: .75rem; }
      .agy-update-actions button { padding: .3rem .65rem; border: 1px solid var(--border); border-radius: .5rem; cursor: pointer; }
      .agy-update-actions button:disabled { opacity: .6; cursor: default; }
      .agy-update-status:not(:empty), .agy-update-notes { margin-top: .65rem; }
      .agy-update-notes div { white-space: pre-wrap; overflow-wrap: anywhere; }
      .agy-setting select { font: inherit; color: inherit; background: var(--card); border: 1px solid var(--border); border-radius: .5rem; padding: .3rem .6rem; }
      .agy-spinner-picker { position: relative; }
      .agy-spinner-trigger { display: inline-flex; align-items: center; gap: .5rem; min-width: 13rem; font: inherit; color: inherit; background: var(--card); border: 1px solid var(--border); border-radius: .5rem; padding: .3rem .6rem; cursor: pointer; }
      .agy-spinner-trigger:hover { background: var(--agy-hover, var(--muted)); }
      .agy-spinner-label { flex: 1; text-align: left; white-space: nowrap; }
      .agy-spinner-chevron { flex: none; opacity: .7; transition: transform 140ms ease; }
      .agy-spinner-trigger[aria-expanded="true"] .agy-spinner-chevron { transform: rotate(180deg); }
      .agy-spinner-preview { display: inline-flex; align-items: center; justify-content: center; width: 3.4em; height: 20px; flex: none; }
      .agy-spinner-preview[data-spinner="orb"]::before { content: ""; width: 18px; height: 18px; background-color: var(--agy-ink, currentColor); mask: var(--agy-planning-orb) left center / 14400% 100% no-repeat; animation: agy-planning-orb 5.71s steps(144, jump-none) infinite; transform: translateY(-0.75px); }
      .agy-spinner-preview[data-spinner]:not([data-spinner="orb"])::before { font: 400 14px/1 "Apple Braille", ui-monospace, "SF Mono", "Cascadia Mono", Menlo, Consolas, monospace; color: var(--agy-ink, currentColor); white-space: pre; letter-spacing: 0; }
      .agy-spinner-menu { position: absolute; right: 0; top: calc(100% + 4px); z-index: 40; min-width: max(100%, 15.5rem); max-height: 18.5rem; overflow-y: auto; padding: 4px; background: var(--agy-popover, var(--card)); border: 1px solid var(--border); border-radius: .65rem; box-shadow: 0 10px 28px rgb(0 0 0 / 18%); }
      .agy-spinner-menu[data-placement="top"] { top: auto; bottom: calc(100% + 4px); }
      .agy-spinner-menu[hidden] { display: none; }
      .agy-spinner-option { display: flex; align-items: center; gap: .55rem; width: 100%; padding: .4rem .55rem; border: 0; border-radius: .45rem; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
      .agy-spinner-option:hover, .agy-spinner-option:focus-visible { background: var(--agy-hover, var(--muted)); outline: none; }
      .agy-spinner-option[aria-selected="true"] { background: var(--agy-selected, var(--muted)); }
      .agy-spinner-option-name { flex: 1; white-space: nowrap; }
      .agy-spinner-check { flex: none; opacity: 0; }
      .agy-spinner-option[aria-selected="true"] .agy-spinner-check { opacity: 1; }
      .agy-setting input { appearance: none; display: inline-flex; align-items: center; width: 2.25rem; height: 1.35rem; padding: 2px; border: 1px solid var(--border); border-radius: 2rem; background: var(--muted); cursor: pointer; }
      .agy-setting input::before { content: ""; width: .95rem; height: .95rem; border-radius: 50%; background: var(--muted-foreground); }
      .agy-setting input:checked { justify-content: flex-end; background: var(--foreground); }
      .agy-setting input:checked::before { background: var(--background); }
      .agy-setting :is(input, select, .agy-spinner-trigger):focus-visible { outline: 2px solid var(--foreground); outline-offset: 2px; }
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
    const spinnerPicker = page.querySelector('.agy-spinner-picker');
    const spinnerTrigger = page.querySelector('#agy-tool-spinner');
    const spinnerPreview = spinnerTrigger.querySelector('.agy-spinner-preview');
    const spinnerText = page.querySelector('#agy-tool-spinner-text');
    const spinnerMenu = page.querySelector('#agy-tool-spinner-menu');
    const spinnerOptions = [];
    for (const id of Object.keys(spinners)) {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'agy-spinner-option';
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      option.dataset.value = id;
      option.innerHTML = `<span class="agy-spinner-preview" data-spinner="${id}" aria-hidden="true"></span><span class="agy-spinner-option-name"></span><svg class="agy-spinner-check" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m3 8.5 3.3 3.2L13 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      option.addEventListener('click', () => {
        save({spinner: id});
        closeSpinnerMenu(true);
      });
      spinnerMenu.append(option);
      spinnerOptions.push(option);
    }
    function closeSpinnerMenu(restoreFocus = false) {
      if (spinnerMenu.hidden) return;
      spinnerMenu.hidden = true;
      spinnerTrigger.setAttribute('aria-expanded', 'false');
      if (restoreFocus) spinnerTrigger.focus({preventScroll: true});
    }
    function openSpinnerMenu() {
      const rect = spinnerTrigger.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      spinnerMenu.dataset.placement = spaceBelow < 320 && rect.top > spaceBelow ? 'top' : 'bottom';
      spinnerMenu.hidden = false;
      spinnerTrigger.setAttribute('aria-expanded', 'true');
      const selected = spinnerMenu.querySelector('[aria-selected="true"]') ?? spinnerOptions[0];
      selected?.scrollIntoView({block: 'nearest'});
      selected?.focus({preventScroll: true});
    }
    spinnerTrigger.addEventListener('click', () => {
      if (spinnerMenu.hidden) openSpinnerMenu();
      else closeSpinnerMenu();
    });
    spinnerTrigger.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        openSpinnerMenu();
      }
    });
    spinnerMenu.addEventListener('keydown', event => {
      const index = spinnerOptions.indexOf(document.activeElement);
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        spinnerOptions[(index + 1) % spinnerOptions.length]?.focus();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        spinnerOptions[(index - 1 + spinnerOptions.length) % spinnerOptions.length]?.focus();
      } else if (event.key === 'Home') {
        event.preventDefault();
        spinnerOptions[0]?.focus();
      } else if (event.key === 'End') {
        event.preventDefault();
        spinnerOptions.at(-1)?.focus();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        closeSpinnerMenu(true);
      } else if (event.key === 'Tab') {
        closeSpinnerMenu();
      }
    });
    const onDocumentPointerDown = event => {
      if (!spinnerMenu.hidden && !spinnerPicker.contains(event.target)) closeSpinnerMenu();
    };
    const onDocumentKeyDown = event => {
      if (!spinnerMenu.hidden && event.key === 'Escape') {
        event.preventDefault();
        closeSpinnerMenu(true);
      }
    };
    document.addEventListener('pointerdown', onDocumentPointerDown, true);
    document.addEventListener('keydown', onDocumentKeyDown, true);
    const glow = page.querySelector('#agy-composer-glow');
    glow.addEventListener('change', () => save({composerGlow: glow.checked}));
    const contextUsage = page.querySelector('#agy-show-context-usage');
    const geminiQuota = page.querySelector('#agy-show-gemini-quota');
    const quotaStyle = page.querySelector('#agy-quota-style');
    quotaStyle.addEventListener('change', () => save({quotaStyle: quotaStyle.value}));
    language.addEventListener('change', () => save({locale: language.value}));
    smoothing.addEventListener('change', () => save({smoothing: smoothing.checked}));
    palette.addEventListener('change', () => save({palette: palette.value}));
    contextUsage.addEventListener('change', () => save({showContextUsage: contextUsage.checked}));
    geminiQuota.addEventListener('change', () => save({showGeminiQuota: geminiQuota.checked}));
    const onNavigate = event => {
      if (!page.hidden && !entry.contains(event.target) && event.target.closest('button, a, input')) show(false);
    };
    view = {sidebar, content, entry, button, page, style, enabled, language, smoothing, palette, spinnerTrigger, spinnerPreview, spinnerText, spinnerMenu, spinnerOptions, closeSpinnerMenu, onDocumentPointerDown, onDocumentKeyDown, glow, contextUsage, geminiQuota, quotaStyle, audio, audioHint, autoCheck, action, status, notes, onNavigate};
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
function mountWorkbench(preference, version, normalizePreference, palettes, spinners, pluginVersion, localize, createText, mountTheme, catalogs) {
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
  const themeAttributes = ['data-agy-palette', 'data-agy-spinner', 'data-agy-font-smoothing', 'data-agy-composer-glow',
    'data-agy-audio-visualizer', 'data-agy-context-usage', 'data-agy-gemini-quota', 'data-agy-quota-style'];
  const settings = createSettings(pluginVersion, palettes, spinners, () => pref, change => {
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
      root.dataset.agySpinner = value.spinner;
      root.dataset.agyFontSmoothing = value.smoothing ? 'on' : 'off';
      root.toggleAttribute('data-agy-composer-glow', value.composerGlow);
      root.toggleAttribute('data-agy-audio-visualizer', value.audioVisualizer);
      root.dataset.agyContextUsage = value.showContextUsage ? 'on' : 'off';
      root.dataset.agyGeminiQuota = value.showGeminiQuota ? 'on' : 'off';
      root.dataset.agyQuotaStyle = value.quotaStyle;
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
  const ignoredRoots = '[data-agy-plugin-settings],.prose,.markdown-body,.monaco-editor,.cm-editor,.xterm,.file-viewer-root,.code-line,[data-testid="tab-file-tree-sidebar"],[data-testid="autoscroll-viewport"],[data-testid="sidecar-logs-content"],[data-testid="terminal-surface"],[data-testid="terminal-active"]';
  let mountFrame = 0;
  function scheduleMount() {
    if (mountFrame) return;
    mountFrame = requestAnimationFrame(() => {
      mountFrame = 0;
      settings.mount();
    });
  }
  const observer = new MutationObserver(records => {
    if (mountFrame) return;
    if (settings.detached()) { scheduleMount(); return; }
    for (const record of records) {
      if (!record.addedNodes.length) continue;
      const target = record.target;
      if (target.nodeType === 1 && target.closest(ignoredRoots)) continue;
      // Settings may arrive as a whole dialog or in several React commits.
      if (target.closest('.settings-modal-container,[data-testid="settings-sidebar"]')) {
        scheduleMount();
        return;
      }
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1 || !node.isConnected) continue;
        if (node.matches('[data-testid="settings-sidebar"]') || node.querySelector('[data-testid="settings-sidebar"]')) {
          scheduleMount();
          return;
        }
      }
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
