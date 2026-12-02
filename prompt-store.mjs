import {randomUUID} from 'node:crypto';
import {readFile, rename, writeFile} from 'node:fs/promises';

// All windows use the same loader. Serialize read-modify-write operations across them.
export function createPromptStore(file) {
  let pending = Promise.resolve();
  async function apply({action, id, previous, text}) {
    let items;
    try { items = JSON.parse(await readFile(file, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; items = []; }
    if (!Array.isArray(items) || !items.every(item => typeof item?.id === 'string' && typeof item.text === 'string')) {
      throw Error('Invalid prompt library');
    }
    if (action === 'list') return items;
    if (action !== 'delete' && (typeof text !== 'string' || !text.trim())) throw Error('Empty prompt');
    if (action === 'add') items.push({id: randomUUID(), text});
    else {
      const index = items.findIndex(item => item.id === id);
      if (index < 0 || items[index].text !== previous) throw Error('Prompt changed');
      if (action === 'edit') items[index].text = text;
      else if (action === 'delete') items.splice(index, 1);
      else throw Error('Unknown prompt action');
    }
    const temp = file + '.' + process.pid + '.tmp';
    await writeFile(temp, JSON.stringify(items), {mode: 0o600});
    await rename(temp, file);
    return items;
  }
  return request => {
    const write = pending.then(() => apply(request));
    pending = write.catch(() => {});
    return write;
  };
}
