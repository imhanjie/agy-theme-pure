// Antigravity 2.35.2–2.36.0 serializes its own labels before showing a native menu.
// Match the complete serializer prefix, leaving action IDs and dispatch intact.
const serializer = 'function ogb(a,b,c="cmi"){return a.map((d,f)=>{f=d.id||`${c}-${f}`;d.onClick&&b.set(f,d.onClick);var g={id:f,label:d.label,';
const localized = serializer.replace('label:d.label,', 'label:globalThis.__agyPureLanguage?.menuLabel(d.id,d.label)??d.label,');

// The picker reads a preset seed. The renderer normally drops that seed and
// paints the default from a separate fixed palette. Feed both the same seed.
const darkPreset = 'dlc={background:"#070708",foreground:"#FFFFFF",primary:"#2F71E3"}';
const applyPreset = 'n=elc[k].includes(j0[k]??"")?Ilc(b,k):b??{};$lc(h,a,p,n);';
const applyDarkSeed = applyPreset.replace('$lc(h,a,p,n);',
  'if(k==="dark"&&elc[k].includes(j0[k]??"")&&!n.background)n={...n,background:dlc.background};$lc(h,a,p,n);');

function occursOnce(source, fragment) {
  const index = source.indexOf(fragment);
  return index !== -1 && source.indexOf(fragment, index + fragment.length) === -1;
}

export function patchWorkbenchScript(source) {
  let body = source;
  let darkPresetPatched = false;
  let menuPatched = false;
  if (occursOnce(body, darkPreset) && occursOnce(body, applyPreset)) {
    body = body.replace(darkPreset, darkPreset.replace('#070708', '#181818'))
      .replace(applyPreset, () => applyDarkSeed);
    darkPresetPatched = true;
  }
  if (occursOnce(body, serializer)) {
    body = body.replace(serializer, () => localized);
    menuPatched = true;
  }
  return { body, darkPresetPatched, menuPatched };
}

export function themeWorkbenchScript(source) {
  return patchWorkbenchScript(source).body;
}

export async function themeWorkbenchResource(command, event, url, onWarning) {
  const id = {requestId: event.requestId};
  let supplied = false;
  try {
    if (event.request.url !== url || event.request.method !== 'GET' || event.responseStatusCode !== 200) return;
    const result = await command('Fetch.getResponseBody', id);
    const script = result.base64Encoded ? Buffer.from(result.body, 'base64').toString('utf8') : result.body;
    const { body, darkPresetPatched, menuPatched } = patchWorkbenchScript(script);
    if (!darkPresetPatched || !menuPatched) {
      const skipped = [!darkPresetPatched && '默认深色预设', !menuPatched && '原生右键菜单翻译'].filter(Boolean).join('、');
      onWarning?.(`当前 Antigravity 版本与已验证版本（2.35.2–2.36.0）的 /main.js 特征不完全匹配，已自动跳过：${skipped}。`);
    }
    if (body === script) return;
    const responseHeaders = event.responseHeaders.filter(({name}) => !/^(content-length|content-encoding|transfer-encoding|etag|content-md5|digest|cache-control)$/i.test(name));
    responseHeaders.push({name:'Cache-Control', value:'no-store'});
    await command('Fetch.fulfillRequest', {...id, responseCode:200, responseHeaders, body:Buffer.from(body).toString('base64')});
    supplied = true;
  } finally {
    if (!supplied) await command('Fetch.continueRequest', id);
  }
}
