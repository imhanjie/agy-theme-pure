// Mounted inside the host settings dialog. The native sidebar and close button stay in place.
function createSettings(pluginVersion, palettes, getPreference, save, localize) {
  const t = (zh, en) => localize(getPreference().locale, zh, en);
  let view;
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
    const apply = status === 'available' && managed;
    view.action.disabled = busy || release.revision < 0;
    view.action.textContent = apply ? t('立即更新', 'Update now') : t('检查更新', 'Check for updates');
    const messages = {
      idle: justUpdated ? t('更新成功', 'Update complete') : '',
      checking: t('正在检查…', 'Checking…'),
      current: t('已是最新版本', 'Up to date'),
      unpublished: t('尚无可用的正式发布版', 'No published release available'),
      available: t('可升级到 v', 'Available: v') + version +
        (managed ? '' : t('（请在正式安装版中升级）', ' (install the service to update)')),
      installing: t('正在下载并安装…', 'Downloading and installing…'),
      restarting: t('正在重启插件…', 'Restarting the plugin…'),
      error: t('更新失败，可重新检查。', 'Update failed. Check again. ') + (localize(getPreference().locale, detail) || '')
    };
    view.status.textContent = messages[status] || '';
    view.notes.hidden = !notes;
    view.notes.querySelector('summary').textContent = t('查看更新说明', 'Release notes');
    view.notes.querySelector('div').textContent = notes || '';
  }

  function show(active) {
    view.content.toggleAttribute('data-agy-settings-active', active);
    view.sidebar.toggleAttribute('data-agy-settings-active', active);
    view.page.hidden = !active;
    if (active) {
      view.button.setAttribute('aria-current', 'page');
      view.page.querySelector('h2').focus({preventScroll: true});
    } else {
      view.button.removeAttribute('aria-current');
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
    const {locale, smoothing, palette, showContextUsage, showGeminiQuota, showOverviewUsage, audioVisualizer} = getPreference();
    view.page.querySelector('#agy-plugin-version-label').textContent = t('当前版本', 'Current version');
    view.page.querySelector('[for="agy-interface-language"]').textContent = t('界面语言', 'Display language');
    view.page.querySelector('[for="agy-font-smoothing"]').textContent = t('macOS 字体平滑', 'macOS font smoothing');
    view.page.querySelector('[for="agy-color-palette"]').textContent = t('配色方案', 'Color scheme');
    view.language.value = locale;
    view.smoothing.checked = smoothing;
    view.page.querySelector('[for="agy-show-context-usage"]').textContent = t('显示上下文使用情况', 'Show context usage');
    view.page.querySelector('[for="agy-show-gemini-quota"]').textContent = t('侧边显示 Gemini 剩余额度', 'Show remaining Gemini quota in sidebar');
    view.contextUsage.checked = showContextUsage;
    view.geminiQuota.checked = showGeminiQuota;
    view.overviewUsage.labels[0].textContent = t('悬浮上下文图标时显示会话用量', 'Show session usage when hovering over the context indicator');
    view.overviewUsage.checked = showOverviewUsage;
    view.audio.checked = audioVisualizer;
    view.audio.labels[0].textContent = t('音频可视化', 'Audio visualizer');
    const hint = {
      unsupported: t('需要 macOS 14.2 或更新版本。', 'Requires macOS 14.2 or later.'),
      unavailable: t('系统音频不可用。请检查系统音频录制权限，然后关闭并重新开启此项。', 'Check system audio recording permission, then toggle this setting to retry.'),
      'build-error': t('无法启动音频组件。源码安装请先安装 Xcode 命令行工具。', 'Could not start the audio helper. Source installations require Xcode Command Line Tools.'),
      starting: t('正在启动，请按 macOS 提示允许系统音频录制。', 'Starting. Allow system audio recording if macOS asks.')
    };
    view.audioHint.textContent = (audioVisualizer && hint[audioStatus]) ||
      t('让会话轨道随系统播放的声音跳动。音频仅在本机处理。', 'Animate conversation rails with playback audio, processed only on this Mac.');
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
    button.textContent = 'AGY Theme Pure';
    button.setAttribute('aria-controls', 'agy-plugin-settings-page');
    entry.append(button);

    const page = document.createElement('section');
    page.id = 'agy-plugin-settings-page';
    page.dataset.agyPluginSettings = '';
    page.hidden = true;
    page.setAttribute('aria-labelledby', 'agy-plugin-settings-heading');
    page.innerHTML = `<div class="mx-auto w-full max-w-2xl">
      <h2 id="agy-plugin-settings-heading" tabindex="-1">AGY Theme Pure</h2>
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
      <div class="agy-setting"><label for="agy-show-context-usage"></label>
        <input id="agy-show-context-usage" type="checkbox" role="switch"></div>
      <div class="agy-setting"><label for="agy-show-gemini-quota"></label>
        <input id="agy-show-gemini-quota" type="checkbox" role="switch"></div>
      <div class="agy-setting"><label for="agy-show-overview-usage"></label>
        <input id="agy-show-overview-usage" type="checkbox" role="switch"></div>
      <div class="agy-setting"><div><label for="agy-audio-visualizer"></label>
        <div id="agy-audio-hint" role="status"></div></div>
        <input id="agy-audio-visualizer" type="checkbox" role="switch" aria-describedby="agy-audio-hint"></div>
      <div class="agy-setting"><span id="agy-plugin-version-label"></span>
        <div class="agy-update-actions"><span id="agy-plugin-version"></span><button type="button" id="agy-update-action"></button></div></div>
      <div role="status" class="agy-update-status"></div>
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
      #agy-audio-hint { font-size: .85em; color: var(--muted-foreground); margin: .2rem 0 .4rem; }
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
    const audio = page.querySelector('#agy-audio-visualizer');
    const audioHint = page.querySelector('#agy-audio-hint');
    audio.addEventListener('change', () => save({audioVisualizer: audio.checked}));
    const language = page.querySelector('#agy-interface-language');
    const smoothing = page.querySelector('#agy-font-smoothing');
    const palette = page.querySelector('#agy-color-palette');
    for (const id of Object.keys(palettes)) palette.add(new Option(palettes[id].label.en, id));
    const contextUsage = page.querySelector('#agy-show-context-usage');
    const overviewUsage = page.querySelector('#agy-show-overview-usage');
    overviewUsage.addEventListener('change', () => save({showOverviewUsage: overviewUsage.checked}));
    const geminiQuota = page.querySelector('#agy-show-gemini-quota');
    language.addEventListener('change', () => save({locale: language.value}));
    smoothing.addEventListener('change', () => save({smoothing: smoothing.checked}));
    palette.addEventListener('change', () => save({palette: palette.value}));
    contextUsage.addEventListener('change', () => save({showContextUsage: contextUsage.checked}));
    geminiQuota.addEventListener('change', () => save({showGeminiQuota: geminiQuota.checked}));
    const onNavigate = event => {
      if (!page.hidden && !entry.contains(event.target) && event.target.closest('button, a, input')) show(false);
    };
    view = {sidebar, content, entry, button, page, style, language, smoothing, palette, contextUsage, geminiQuota, overviewUsage, audio, audioHint, action, status, notes, onNavigate};
    button.addEventListener('click', () => show(true));
    sidebar.addEventListener('click', onNavigate, true);
    document.head.append(style);
    anchor.parentElement.append(entry);
    content.append(page);
    update();
    if (justUpdated) show(true);
  }
  function setUpdateState(state) {
    release = state;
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
  return {mount, update, remove, setUpdateState, setAudioStatus, get revision() { return release.revision; }, detached: () => view && (!view.entry.isConnected || !view.page.isConnected)};
}
