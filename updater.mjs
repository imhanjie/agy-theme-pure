import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {readFile, writeFile} from 'node:fs/promises';
import {runFile, stageAndReplace, withInstallLock} from './deployment.mjs';

const repo = 'imhanjie/agy-theme-pure';
const maxBytes = 16 * 1024 * 1024;
const stableVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function newer(version, current) {
  if (!stableVersion.test(version) || !stableVersion.test(current)) throw new Error('无法识别正式版本号');
  const before = current.split('.').map(BigInt);
  for (const [i, part] of version.split('.').entries()) {
    const after = BigInt(part);
    if (after !== before[i]) return after > before[i];
  }
  return false;
}

// One schedule per loader, shared by every workbench window.
export function automaticUpdateChecks(check) {
  let timer;
  return function enable(enabled) {
    if (enabled === Boolean(timer)) return;
    if (enabled) {
      timer = setInterval(check, 60 * 60 * 1000);
      check();
    } else {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

export async function checkRelease(current, request = fetch) {
  const response = await request('https://api.github.com/repos/' + repo + '/releases/latest', {
    headers: {Accept: 'application/vnd.github+json'}, signal: AbortSignal.timeout(15000)
  });
  if (response.status === 404) return {status: 'unpublished'};
  if (!response.ok) throw Error('GitHub HTTP ' + response.status);
  const release = await response.json();
  const tag = release.tag_name ?? '';
  const version = tag.replace(/^v/, '');
  if (release.draft || release.prerelease) throw new Error('GitHub 未返回正式版本');
  if (!newer(version, current)) return {status: 'current'};
  const name = 'agy-theme-pure-' + version + '.tgz';
  const asset = release.assets?.find(item => item.name === name);
  if (!asset || !/^sha256:[a-f0-9]{64}$/.test(asset.digest)) throw new Error('Release 缺少安装包或 SHA-256 校验值');
  if (!Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size > maxBytes) throw new Error('安装包大小无效');
  const url = 'https://github.com/' + repo + '/releases/download/' + tag + '/' + name;
  return {status: 'available', version, notes: String(release.body || '').slice(0, 3000), url, digest: asset.digest, size: asset.size};
}

export async function applyRelease(root, release, request = fetch) {
  await withInstallLock(async () => {
    const current = JSON.parse(await readFile(join(root, 'app', 'package.json'), 'utf8'));
    if (!newer(release.version, current.version)) throw new Error('安装版本已经变化，请重新检查更新');
    await stageAndReplace(root, release.version, async (next, stage) => {
      const response = await request(release.url, {signal: AbortSignal.timeout(60000)});
      if (!response.ok) throw Error('GitHub HTTP ' + response.status);
      const chunks = [];
      let bytes = 0;
      for await (const chunk of response.body) {
        bytes += chunk.length;
        if (bytes > release.size) throw new Error('安装包超过预期大小');
        chunks.push(chunk);
      }
      const buffer = Buffer.concat(chunks);
      if (bytes !== release.size || 'sha256:' + createHash('sha256').update(buffer).digest('hex') !== release.digest)
        throw new Error('安装包 SHA-256 校验失败');
      const archive = join(stage, 'release.tgz');
      await writeFile(archive, buffer);
      // npm pack puts regular files under package/. Reject links and special entries.
      const tar = (...args) => runFile(process.platform === 'win32' ? join(process.env.SystemRoot, 'System32', 'tar.exe') : '/usr/bin/tar', args, {timeout: 15000, windowsHide: true});
      const {stdout: names} = await tar('-tzf', archive);
      const {stdout: types} = await tar('-tvzf', archive);
      if (!names.trimEnd().split(/\r?\n/).every(name => /^package\/(?:[\w.@-]+\/)*[\w.@-]+\/?$/.test(name) &&
          !name.split('/').some(part => part === '.' || part === '..')) ||
          !types.trimEnd().split(/\r?\n/).every(line => /^[-d]/.test(line))) throw new Error('安装包目录结构无效');
      await tar('-xzf', archive, '-C', next, '--strip-components', '1', '--no-same-owner', '--no-same-permissions');
    });
  }, root);
}
