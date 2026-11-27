// Keep the menu's action map and recursive serializer intact. Its minified
// function name changes between builds, but the label handoff is the same.
const serializer = '(a,b,c="cmi"){return a.map((d,f)=>{f=d.id||`${c}-${f}`;d.onClick&&b.set(f,d.onClick);var g={id:f,label:d.label,';
const localized = serializer.replace('label:d.label,', 'label:globalThis.__agyPureLanguage?.menuLabel(d.id,d.label)??d.label,');

// The picker reads the seed. The renderer filters out default-valued overrides
// before applying the palette, so both sites must match the same build.
const darkSeed = /(?<![\w$])(?<seed>[\w$]+)=\{background:"#070708",foreground:"#FFFFFF",primary:"#2F71E3"\}/g;
const palette = /(?<![\w$])(?<values>[\w$]+)=(?<isDefault>[\w$]+\[(?<mode>[\w$]+)\]\.includes\([\w$]+\[\k<mode>\]\?\?""\))\?[\w$]+\((?<custom>[\w$]+),\k<mode>\):\k<custom>\?\?\{\};(?<apply>[\w$]+\((?:[\w$]+,){3}\k<values>\);)/g;

function uniqueMatch(source, pattern) {
  const matches = source.matchAll(pattern);
  const first = matches.next().value;
  return first && matches.next().done ? first : undefined;
}

export function patchWorkbenchScript(source) {
  const seed = uniqueMatch(source, darkSeed);
  const renderer = uniqueMatch(source, palette);
  const darkPresetPatched = Boolean(seed && renderer);
  const menuPatched = source.includes(serializer) && source.indexOf(serializer) === source.lastIndexOf(serializer);
  let body = source;
  if (darkPresetPatched) {
    const {mode, isDefault, values, apply} = renderer.groups;
    const useSeed = `if(${mode}==="dark"&&${isDefault}&&!${values}.background)${values}={...${values},background:${seed.groups.seed}.background};`;
    body = body.replace(seed[0], () => seed[0].replace('#070708', '#181818'))
      .replace(renderer[0], () => renderer[0].slice(0, -apply.length) + useSeed + apply);
  }
  if (menuPatched) body = body.replace(serializer, () => localized);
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
