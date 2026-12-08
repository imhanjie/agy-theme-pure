#!/usr/bin/env node
// Load the workbench theme and its local display-language preference.
import { mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import {portFile, launchAntigravity, listenPipe, ensurePlatformAndNode, samePath, windows} from './platform.mjs';
import {serveWindowsAgent, spawnWindowsAgent} from './windows-agent.mjs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

import WebSocket from 'ws';
import {fileURLToPath} from 'node:url';
import {appDir, installRoot, migratePreferences, preferencesPath} from './deployment.mjs';
import {applyRelease, automaticUpdateChecks, checkRelease} from './updater.mjs';
import {createPromptStore} from './prompt-store.mjs';
import {createSessionUsageReader} from './session-usage.mjs';
import {createAudioMeter} from './audio-meter.mjs';
import { normalizePreference, systemDefaultLocale } from './preferences.mjs';
import {locales, formatMessage} from './i18n.mjs';
import initialPalettes from './palettes.json' with {type: 'json'};
import { spinnerOptions, spinnerStyles } from './spinners.mjs';
import { themeWorkbenchResource } from './workbench-resource.mjs';
import { createReopenGuard } from './reopen.mjs';

const args = new Set(process.argv.slice(2));
if (args.has('--help') || args.has('-h')) {
  console.log([
    '用法：node theme.mjs [选项]',
    '',
    '选项：',
    '  --no-launch   不自动打开 Antigravity，仅等待并连接已开启调试端口的窗口',
    '  --no-watch    仅在启动时读取主题与词典文件，不持续轮询磁盘变更',
    '  -h, --help    显示帮助信息'
  ].join('\n'));
  process.exit(0);
}
ensurePlatformAndNode();
const autoLaunch = !args.has('--no-launch');
const watchFiles = !args.has('--no-watch');

const sessions = new Map();
const readSessionUsage = createSessionUsageReader();
let stopping = false;
let restartAfterUpdate = false;
let latestBands = null;
const audioMeter = createAudioMeter(bands => {
  latestBands = bands;
  for (const session of sessions.values()) if (session.audioWanted) session.sendAudio(bands);
});
const managed = args.has('--managed') && samePath(fileURLToPath(import.meta.url), join(appDir, 'theme.mjs'));
let updateState = {status: 'idle', revision: 0, managed};
let candidate;
function setUpdate(status, fields = {}) {
  updateState = {status, revision: updateState.revision + 1, managed, ...fields};
}

let checking = false;
let manualCheck = false;
const scheduleUpdates = automaticUpdateChecks(() => { void handleUpdate('check', true); });
async function handleUpdate(action, automatic = false) {
  if (['installing', 'restarting'].includes(updateState.status) || stopping) return;
  try {
    if (action === 'check') {
      if (!automatic) {
        manualCheck = true;
        setUpdate('checking');
      }
      if (checking) return;
      checking = true;
      try {
        const {pluginVersion} = await readAssets();
        const result = await checkRelease(pluginVersion);
        if (stopping || ['installing', 'restarting'].includes(updateState.status)) return;
        if (!manualCheck && !(preference.enabled && preference.autoCheckUpdates)) return;
        candidate = result.status === 'available' ? result : undefined;
        const status = manualCheck || candidate ? result.status : 'idle';
        setUpdate(status, {version: result.version, notes: result.notes});
      } catch (error) {
        // A transient background failure must not discard an already verified release.
        if (manualCheck) throw error;
      } finally {
        checking = false;
        manualCheck = false;
      }
    } else if (managed && candidate && action === 'apply:' + candidate.version) {
      const {version} = candidate;
      setUpdate('installing', {version});
      await applyRelease(installRoot, candidate);
      setUpdate('restarting', {version});
      restartAfterUpdate = windows;
      stop();
    }
  } catch (error) {
    candidate = undefined;
    setUpdate('error', {errorId: error.messageId, errorValues: error.messageValues, detail: error.cause?.code || error.message});
  }
}

async function pages() {
  const port = Number((await readFile(portFile, 'utf8')).split(/\r?\n/)[0]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('调试端口无效');
  const response = await fetch(`http://127.0.0.1:${port}/json/list`, {
    signal: AbortSignal.timeout(1800), redirect: 'error'
  });
  if (!response.ok) throw Error('调试端口尚未就绪');
  return (await response.json()).filter(page => {
    if (page.type !== 'page' || !page.webSocketDebuggerUrl) return false;
    const origin = new URL(page.url);
    const ws = new URL(page.webSocketDebuggerUrl);
    return origin.protocol === 'https:' && origin.hostname === '127.0.0.1' &&
      ws.protocol === 'ws:' && ['localhost', '127.0.0.1'].includes(ws.hostname) && +ws.port === port;
  });
}

async function renderer(page) {
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  const pending = new Map();
  const workbenchResource = new URL('/main.js', page.url).href;
  let workbenchResourceSeen = false;
  let themeEnabledAtLoad = preference.enabled;
  let next = 0;
  let mainContext;
  let frameId;
  const loadedLocales = new Set();
  let audioFlushTimer;
  let lastSentBands;
  function close() {
    clearTimeout(audioFlushTimer);
    audioFlushTimer = undefined;
    socket.close();
  }
  socket.addEventListener('close', () => {
    clearTimeout(audioFlushTimer);
    audioFlushTimer = undefined;
    for (const reject of pending.values()) reject(Error('窗口已关闭'));
    pending.clear();
  });
  socket.addEventListener('message', ({ data }) => {
    const msg = JSON.parse(data);
    const event = msg.params;
    if (msg.method === 'Fetch.requestPaused') {
      workbenchResourceSeen = true;
      themeEnabledAtLoad = preference.enabled;
      themeWorkbenchResource(command, event, workbenchResource, warning => console.warn(warning), preference.palette, palettes, preference.enabled)
        .catch(error => report('工作台默认配色和菜单翻译加载失败：' + error.message));
    }
    if (msg.method === 'Runtime.executionContextCreated' && event.context.auxData?.isDefault &&
        event.context.auxData.frameId === frameId && event.context.origin === new URL(page.url).origin)
      mainContext = event.context.id;
    if (msg.method === 'Runtime.executionContextsCleared' ||
        (msg.method === 'Runtime.executionContextDestroyed' && event.executionContextId === mainContext)) {
      mainContext = undefined;
      loadedLocales.clear();
      lastSentBands = undefined;
    }
    if (msg.method === 'Runtime.bindingCalled' && mainContext != null && event.executionContextId === mainContext &&
        event.name === '__agyPurePrompts' && preference.enabled) {
      void respondToPrompts(event);
    }
    if (msg.method === 'Runtime.bindingCalled' && event.executionContextId === mainContext &&
        event.name === '__agyPureSaveLanguage' && event.payload.length < 512) {
      try {
        const parsed = JSON.parse(event.payload);
        const normalized = normalizePreference(parsed, palettes);
        remember(parsed).catch(error => report('插件偏好暂未写入：' + error.message));
        if (normalized && normalized.locale !== 'en' && !loadedLocales.has(normalized.locale) && cachedAssets?.catalogJson?.[normalized.locale]) {
          void ensureCatalog(normalized.locale, cachedAssets).catch(() => {});
        }
      } catch { /* ignore non-preference payloads */ }
    }
    if (msg.method === 'Runtime.bindingCalled' && mainContext != null && event.executionContextId === mainContext &&
        event.name === '__agyPureUpdate' && typeof event.payload === 'string' && event.payload.length < 80) {
      void handleUpdate(event.payload);
    }
    pending.get(msg.id)?.(msg.error ? Error(msg.error.message) : null, msg.result);
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { reject(Error('连接超时')); close(); }, 3000);
    socket.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
    socket.addEventListener('error', () => { clearTimeout(timer); reject(Error('连接失败')); }, { once: true });
  });
  function command(method, params) {
    return new Promise((resolve, reject) => {
      const id = ++next;
      const timer = setTimeout(() => done(Error(method + ' 响应超时')), method.startsWith('Fetch.') ? 15000 : 4000);
      function done(error, value) {
        clearTimeout(timer);
        pending.delete(id);
        if (error) reject(error); else resolve(value);
      }
      pending.set(id, done);
      try { socket.send(JSON.stringify({ id, method, params })); } catch (error) { done(error); }
    });
  }
  async function evaluate(expression) {
    const reply = await command('Runtime.evaluate', { expression, returnByValue: true });
    if (reply.exceptionDetails) throw Error(reply.exceptionDetails.text);
    return reply.result.value;
  }
  async function respondToPrompts(event) {
    try {
      const {requestId, ...request} = JSON.parse(event.payload);
      if (typeof requestId !== 'string' || requestId.length !== 36) return;
      const reply = detail => command('Runtime.evaluate', {
        contextId: event.executionContextId,
        expression: `window.dispatchEvent(new CustomEvent('agy-prompt-result', {detail: ${JSON.stringify({requestId, ...detail})}}))`
      });
      await reply({received: true});
      const result = await promptStore(request).then(items => ({items}), () => ({error: true}));
      await reply(result);
    } catch { /* The document may have closed while the request was pending. */ }
  }
  try {
    await command('Fetch.enable', {patterns:[{urlPattern:workbenchResource, resourceType:'Script', requestStage:'Response'}]});
    frameId = (await command('Page.getFrameTree', {})).frameTree.frame.id;
    await command('Runtime.enable', {});
    await command('Runtime.addBinding', {name: '__agyPureSaveLanguage'});
    await command('Runtime.addBinding', {name: '__agyPureUpdate'});
    await command('Runtime.addBinding', {name: '__agyPurePrompts'});
  } catch (error) {
    close();
    throw error;
  }
  const AUDIO_FOCUSED_INTERVAL_MS = 50;
  const AUDIO_BACKGROUND_INTERVAL_MS = 66;
  const AUDIO_DELTA_THRESHOLD = 1;
  let sendingAudio = false;
  let pendingBands;
  let lastAudioSentAt = 0;
  let audioFocused = true;
  function sameAudioBands(a, b) {
    if (a === b) return true;
    if (!a || !b || a.length !== b.length) return false;
    const aZero = a.every(v => v === 0);
    const bZero = b.every(v => v === 0);
    if (aZero !== bZero) return false;
    if (aZero) return true;
    for (let i = 0; i < a.length; i++) {
      if (Math.abs(a[i] - b[i]) > AUDIO_DELTA_THRESHOLD) return false;
    }
    return true;
  }
  async function flushAudio() {
    if (sendingAudio || pendingBands === undefined || socket.readyState !== WebSocket.OPEN) return;
    sendingAudio = true;
    try {
      while (pendingBands !== undefined && socket.readyState === WebSocket.OPEN) {
        const frame = pendingBands;
        const immediate = frame === null || frame.every(v => v === 0);
        if (!immediate) {
          const minInterval = audioFocused ? AUDIO_FOCUSED_INTERVAL_MS : AUDIO_BACKGROUND_INTERVAL_MS;
          const wait = minInterval - (Date.now() - lastAudioSentAt);
          if (wait > 0) {
            clearTimeout(audioFlushTimer);
            audioFlushTimer = setTimeout(() => { audioFlushTimer = undefined; void flushAudio(); }, wait);
            return;
          }
        }
        pendingBands = undefined;
        if (sameAudioBands(frame, lastSentBands)) continue;
        lastAudioSentAt = Date.now();
        lastSentBands = frame ? [...frame] : null;
        await evaluate(`globalThis.__agyPureSidebar?.audioFrame?.(${JSON.stringify(frame)})`);
      }
    } catch { /* the window may navigate or close between frames */ }
    finally { sendingAudio = false; }
  }
  function sendAudio(bands) {
    pendingBands = bands;
    if (bands === null) {
      clearTimeout(audioFlushTimer);
      audioFlushTimer = undefined;
    }
    void flushAudio();
  }
  function setAudioFocused(focused) { audioFocused = Boolean(focused); }
  let readingUsage = false;
  async function refreshUsage(request) {
    if (!request?.id || readingUsage) return;
    const {id, answerStep} = request;
    readingUsage = true;
    try {
      const counts = await readSessionUsage(id, answerStep);
      if (socket.readyState === WebSocket.OPEN)
        await evaluate(`globalThis.__agyPureSidebar?.setCacheUsage?.(${JSON.stringify(id)}, ${JSON.stringify(counts)})`);
    } catch { /* the card or its window may have closed during the read */ }
    finally { readingUsage = false; }
  }
  async function ensureCatalog(locale, assets) {
    if (!locale || locale === 'en' || loadedLocales.has(locale) || !assets?.catalogJson?.[locale]) return;
    await evaluate(`if (globalThis.__agyPureLanguage && !globalThis.__agyPureLanguage.hasCatalog?.(${JSON.stringify(locale)})) globalThis.__agyPureLanguage.loadCatalog?.(${JSON.stringify(locale)}, ${assets.catalogJson[locale]})`);
    loadedLocales.add(locale);
  }
  return { socket, close, evaluate, sendAudio, setAudioFocused, refreshUsage, ensureCatalog,
    markCatalog(locale) { if (locale && locale !== 'en') loadedLocales.add(locale); },
    dropCatalog(locale) { loadedLocales.delete(locale); },
    resetCatalogs(locale) { loadedLocales.clear(); lastSentBands = undefined; if (locale && locale !== 'en') loadedLocales.add(locale); },
    audioWanted: false,
    async reloadIfThemeChanged(enabled) {
      if (themeEnabledAtLoad === enabled) return false;
      // Layout patches in the host module survive removal of our stylesheet.
      await command('Page.reload', {ignoreCache:true});
      themeEnabledAtLoad = enabled;
      return true;
    },
    async reloadNewWindow() {
      if (!workbenchResourceSeen) await command('Page.reload', {ignoreCache:true});
    }
  };
}

const preferenceDir = installRoot;
const preferenceFile = preferencesPath;
const promptStore = createPromptStore(join(preferenceDir, 'prompts.json'));
await migratePreferences();
const pidFile = join(preferenceDir, 'runner.pid');
let palettes = initialPalettes;
let preference;
try {
  preference = normalizePreference(JSON.parse(await readFile(preferenceFile, 'utf8')));
} catch (error) {
  if (error.code !== 'ENOENT') console.warn('插件偏好读取失败，暂用默认设置。');
}
preference ??= normalizePreference({locale: systemDefaultLocale(), time: 0});

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

async function acquireLock() {
  await mkdir(preferenceDir, {recursive: true});
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await writeFile(pidFile, String(process.pid), {flag: 'wx', mode: 0o600});
      return true;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const existing = Number((await readFile(pidFile, 'utf8').catch(() => '')).trim());
      if (existing && existing !== process.pid && isProcessAlive(existing)) {
        throw Error(`已有另一个 agy-theme-pure 实例正在运行（PID ${existing}）。如已安装后台服务，请先运行 node install.mjs uninstall，或直接运行 node install.mjs launch 打开 Antigravity。`);
      }
      await unlink(pidFile).catch(() => {});
    }
  }
  throw Error('无法获取运行锁，请稍后重试。');
}

async function releaseLock() {
  try {
    const current = Number((await readFile(pidFile, 'utf8')).trim());
    if (current === process.pid) await unlink(pidFile);
  } catch { /* ignore */ }
}

// Serialize simultaneous selections and keep the last completed preference across launches.
let saving = Promise.resolve();
function remember(value) {
  const saved = normalizePreference(value, palettes);
  if (!saved || saved.time <= preference.time) return saving;
  const write = saving.then(async () => {
    if (saved.time <= preference.time) return;
    await mkdir(preferenceDir, {recursive: true});
    const temp = preferenceFile + '.' + process.pid + '.tmp';
    await writeFile(temp, JSON.stringify(saved), {mode: 0o600});
    await rename(temp, preferenceFile);
    preference = saved;
    if (!stopping) scheduleUpdates(saved.enabled && saved.autoCheckUpdates);
  });
  saving = write.catch(() => {});
  return write;
}

let cachedAssets;
let cachedStamp;
const assetNames = ['sidebar.css', 'sidebar.js', 'language.js', 'settings.js', 'prompts.js', 'package.json', 'palettes.json', ...locales.map(locale => locale + '.json')];
const assetUrls = assetNames.map(file => new URL(file, import.meta.url));
function paletteStyles(themes) {
  function rule(selector, colors) {
    const declarations = Object.entries(colors).map(([name, value]) =>
      `--agy-${name}: ${Array.isArray(value) ? 'light-dark(' + value.join(', ') + ')' : value};`);
    return `${selector} { ${declarations.join(' ')} }`;
  }
  return Object.entries(themes).map(([id, theme]) => {
    const root = `:root[data-agy-palette=${JSON.stringify(id)}]`;
    const rules = [rule(root, theme.colors)];
    if (theme.navigation) rules.push(rule(root + ' [data-testid="sidebar-split"] [role="navigation"]', theme.navigation));
    if (theme.selectedConversation) rules.push(rule(root + ' .agy-sidebar-row[data-selected="true"]', theme.selectedConversation));
    return rules.join('\n');
  }).join('\n');
}
const planningOrb = await readFile(new URL('planning-orb.png', import.meta.url), 'base64');
const spinnerCss = spinnerStyles();
const spinnerOptionMap = spinnerOptions();
async function readAssets() {
  if (!watchFiles && cachedAssets) return cachedAssets;
  let stamp;
  if (watchFiles) {
    const stats = await Promise.all(assetUrls.map(url => stat(url)));
    stamp = stats.map(info => info.mtimeMs + ':' + info.size).join('|');
    if (cachedAssets && stamp === cachedStamp) return cachedAssets;
  }
  const [stylesheet, sidebar, language, settings, prompts, manifest, paletteSource, ...translations] = await Promise.all(
    assetUrls.map(url => readFile(url, 'utf8')));
  const {version: pluginVersion} = JSON.parse(manifest);
  palettes = JSON.parse(paletteSource);
  const options = Object.fromEntries(Object.entries(palettes).map(([id, {label, colors}]) => [id, {label, canvas: colors.canvas}]));
  const css = paletteStyles(palettes) + '\n' + stylesheet + '\n:root[data-agy-pure-sidebar]{--agy-planning-orb:url("data:image/png;base64,' + planningOrb + '")}\n' + spinnerCss;
  const hash = createHash('sha256').update(css).update(sidebar).update(language).update(settings).update(prompts)
    .update(paletteSource).update(JSON.stringify(spinnerOptionMap)).update(normalizePreference.toString()).update(formatMessage.toString()).update(pluginVersion);
  for (const translation of translations) hash.update(translation);
  const version = hash.digest('hex');
  cachedStamp = stamp;
  if (cachedAssets?.version === version) return cachedAssets;
  const catalogs = Object.fromEntries(locales.map((locale, i) => [locale, JSON.parse(translations[i])]));
  const catalogJson = Object.fromEntries(locales.map(locale => [locale, JSON.stringify(catalogs[locale])]));
  const enPluginJson = JSON.stringify({plugin: catalogs.en.plugin});
  cachedAssets = {css, sidebar, language, settings, prompts, catalogJson, enPluginJson, version, pluginVersion, options, spinners: spinnerOptionMap};
  return cachedAssets;
}

function initialCatalogSource(assets, locale) {
  if (locale && locale !== 'en' && assets.catalogJson[locale]) {
    return `{"en":${assets.enPluginJson},${JSON.stringify(locale)}:${assets.catalogJson[locale]}}`;
  }
  return `{"en":${assets.catalogJson.en}}`;
}

function bundle(assets, locale = preference.locale) {
  const { css, sidebar, language, settings, prompts, version, pluginVersion, options, spinners } = assets;
  const catalogSource = initialCatalogSource(assets, locale);
  const source = `(()=>{if (!document.body || !document.querySelector('.agy-shell,.settings-modal-container')) return null;
    const version = ${JSON.stringify(version)};
    const catalogs = ${catalogSource};
    const formatMessage = ${formatMessage};
    const localize = (locale, id, values) => formatMessage(catalogs[locale]?.plugin[id] ?? catalogs.en.plugin[id], values);
    ${settings}
    ${language}
    const mountTheme = ${preference.enabled ? `() => (${sidebar})(${JSON.stringify(css)}, version, localize, (${prompts}))` : 'null'};
    mountWorkbench(${JSON.stringify(preference)}, version, (${normalizePreference}), ${JSON.stringify(options)}, ${JSON.stringify(spinners)}, ${JSON.stringify(pluginVersion)},
      localize, themeEnabled => createWorkbenchText(catalogs, localize, formatMessage, themeEnabled), mountTheme, catalogs);
    return version;})()`;
  return source;
}

const reopenGuard = managed
  ? createReopenGuard(preferenceDir, { onReopened: () => { launchedHere = true; } })
  : null;
function stop() { stopping = true; scheduleUpdates(false); reopenGuard?.stop(); }
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
let closeRunner;
if (windows) {
  try { closeRunner = await listenPipe(preferenceDir, 'runner', socket => socket.destroy()); }
  catch (error) {
    if (error.code !== 'EADDRINUSE') throw error;
    throw Error('已有主题加载器运行中。开发调试前可用 node install.mjs stop 暂停后台服务。');
  }
  await writeFile(pidFile, String(process.pid));
} else {
  await acquireLock();
}
let launchedHere = false;
let closeAgent;
if (autoLaunch) {
  try { await pages(); } catch {
    try { await launchAntigravity(); } catch (error) {
      await releaseLock();
      await closeRunner?.();
      throw error;
    }
    launchedHere = true;
  }
}
let status = '';
function report(message) {
  if (message !== status) console.log(message);
  status = message;
}
try {
  if (managed && windows) closeAgent = await serveWindowsAgent(stop, () => { launchedHere = true; });
  scheduleUpdates(preference.enabled && preference.autoCheckUpdates);
  while (!stopping) {
    try {
      const targets = await pages().catch(async error => {
        await reopenGuard?.check();
        throw error;
      });
      if (targets.length) await reopenGuard?.connected();
      const assets = await readAssets();
      const urls = new Set(targets.map(page => page.webSocketDebuggerUrl));
      for (const [url, session] of sessions) {
        if (!urls.has(url) || session.socket.readyState !== WebSocket.OPEN) {
          session.close();
          sessions.delete(url);
        }
      }
      let count = 0;
      for (const page of targets) {
        const url = page.webSocketDebuggerUrl;
        if (!sessions.has(url)) {
          const session = await renderer(page);
          sessions.set(url, session);
          if (launchedHere) {
            launchedHere = false;
            await session.reloadNewWindow();
          }
        }
        const session = sessions.get(url);
        const state = await session.evaluate(`(()=>{
          const lang = globalThis.__agyPureLanguage, theme = globalThis.__agyPureSidebar;
          return {version: lang?.version, preference: lang?.preference, updateRevision: lang?.updateRevision,
            hasCatalog: lang?.hasCatalog?.(lang?.preference?.locale),
            wantsAudio: theme?.wantsAudio?.(), focused: document.hasFocus(), usageRequest: theme?.usageRequest?.(),
            sidebarReady: lang?.preference.enabled === false || theme?.nav?.isConnected || !document.querySelector('[data-testid="sidebar-split"] [role=navigation]')};
        })()`);
        await remember(state.preference);
        if (await session.reloadIfThemeChanged(preference.enabled)) continue;
        if (state.version !== assets.version || !state.sidebarReady) {
          if (!await session.evaluate(bundle(assets, preference.locale))) continue;
          session.resetCatalogs(preference.locale);
        } else {
          if (state.hasCatalog) session.markCatalog(state.preference?.locale);
          else if (state.preference?.locale) session.dropCatalog(state.preference.locale);
          const needsSync = state.preference?.time < preference.time || (state.preference?.time === preference.time &&
            ['enabled', 'locale', 'palette', 'spinner', 'smoothing', 'composerGlow', 'showContextUsage', 'showGeminiQuota', 'audioVisualizer', 'autoCheckUpdates'].some(key => state.preference[key] !== preference[key]));
          const targetLocale = preference.locale;
          if (targetLocale !== 'en' && (!state.hasCatalog || (needsSync && state.preference?.locale !== targetLocale))) {
            await session.ensureCatalog(targetLocale, assets);
          }
          if (needsSync) {
            await session.evaluate(`globalThis.__agyPureLanguage.sync(${JSON.stringify(preference)})`);
          }
        }
        if (state.updateRevision !== updateState.revision || state.version !== assets.version || !state.sidebarReady) {
          await session.evaluate(`globalThis.__agyPureLanguage?.setUpdateState(${JSON.stringify(updateState)})`);
        }
        const wantsAudio = Boolean(preference.enabled && state.wantsAudio && preference.audioVisualizer);
        session.setAudioFocused(state.focused);
        if (session.audioWanted !== wantsAudio || state.version !== assets.version) {
          session.audioWanted = wantsAudio;
          void session.sendAudio(wantsAudio ? latestBands : null);
        }
        if (session.audioStatus !== audioMeter.status || state.version !== assets.version) {
          session.audioStatus = audioMeter.status;
          await session.evaluate(`globalThis.__agyPureLanguage?.setAudioStatus?.(${JSON.stringify(session.audioStatus)})`);
        }
        if (preference.enabled) void session.refreshUsage(state.usageRequest);
        count++;
      }
      audioMeter.sync(preference.enabled && preference.audioVisualizer, [...sessions.values()].some(s => s.audioWanted));
      report(count
        ? `已加载工作台主题和语言设置（${count} 个窗口）${watchFiles ? '，正在监听文件变化。' : '。'}`
        : '等待 Antigravity 工作台打开…');
    } catch (error) {
      audioMeter.sync(preference.audioVisualizer, false);
      report(`等待 Antigravity 的本机调试连接（${error.code ?? error.message}）。`);
    }
    if (!stopping) await delay(1000);
  }
} finally {
  reopenGuard?.stop();
  scheduleUpdates(false);
  audioMeter.sync(false, false);
  await Promise.allSettled([...sessions.values()].map(async session => {
    try { await session.evaluate('globalThis.__agyPureLanguage?.remove(); globalThis.__agyPureSidebar?.remove()'); }
    finally { session.close(); }
  }));
  await saving;
  await releaseLock();
  await closeRunner?.();
  await closeAgent?.();
  if (restartAfterUpdate) await spawnWindowsAgent();
}
