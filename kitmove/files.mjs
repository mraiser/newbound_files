// Files: what a person does on the page, as tasks Newbound's kit-move suite
// (mraiser/newbound tools/kitmove) clicks through. Each task names the ledger
// features it proves (ledgers/files.json, from docs/guide.md). Tasks find
// things by role and visible name, never by class, so they run unchanged
// before and after the move onto the kit: where the two pages differ (a row
// that was a <div> becomes a button, the browser's prompt becomes a popover),
// a task accepts both. A task that changes the device gets a group of its own
// (fresh sandboxes).
//
// Run from a Newbound checkout:
//   KITMOVE_APP_DIRS=<this folder> python3 tools/kitmove/kitmove.py run files

import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const core = process.env.KITMOVE_CORE_APPS;
const { themeGroups, themeTasks } = await import(pathToFileURL(join(core, 'themes.mjs')).href);

const CORE = ['app', 'dev', 'security'];
const P = { apps: CORE, peer: true };

export const groups = {
  main: { A: { apps: CORE } },
  // each of these changes the share, so it gets a device of its own
  browse: { A: { apps: CORE } },
  upload: { A: { apps: CORE } },
  icons: { A: { apps: CORE } },
  folders: { A: { apps: CORE } },
  remove: { A: { apps: CORE } },
  phone: { A: { apps: CORE } },
  // changes who the tester is (their groups), so it gets a device of its own
  who: { A: { apps: CORE } },
  // Security turned off: everyone may do everything
  nosec: { A: { apps: CORE, config: { security: 'off' } } },
  keys: { A: { apps: CORE } },
  // two devices, each an admin on the other (sandbox.pair)
  peers: { A: P, B: P, pair: [['A', 'B']] },
  offline: { A: P, B: P, pair: [['A', 'B']] },
  // B runs the other side of a check (--before): an old Files browsing a new
  // one, and a new one browsing an old one
  mixed: { A: P, B: { ...P, source: 'other' }, pair: [['A', 'B']] },
  // B lets A in with fewer groups than admin (letA changes them in a task)
  access1: { A: P, B: P, pair: [['A', 'B']] },
  access2: { A: P, B: P, pair: [['A', 'B']] },
  access3: { A: P, B: P, pair: [['A', 'B']] },
  // A shares folders with B (step 2: several shares)
  sharing1: { A: P, B: P, pair: [['A', 'B']] },
  sharing2: { A: P, B: P, pair: [['A', 'B']] },
  ...themeGroups,
};

const PAGE = '/files/index.html';

// The page is ready when its listing has said something: a count, an empty
// folder, or why it couldn't list.
const READY = /\d+ items?\b|folder is empty|Nothing to show|Can.t open|Couldn.t|UNAUTHORIZED/i;
const text = (t) => t.eval('document.body.innerText');

// On an older Newbound: the Files heading, the sentence and both ways out,
// in the page's own look (not bare text on white), and nothing else shown.
async function oldSaysSo(t) {
  await t.find('heading', 'Files');
  await t.find('link', 'Open Peers');
  await t.find('link', 'All apps');
  const look = await t.eval(`(()=>{const a=document.querySelector('[role=alert]');if(!a)return 'no alert';const bg=getComputedStyle(document.body).backgroundColor, ab=getComputedStyle(a).backgroundColor;return (ab==='rgba(0, 0, 0, 0)'?bg:ab)})()`);
  t.expect(look !== 'no alert', 'the message is not an alert');
  t.expect(look !== 'rgb(255, 255, 255)', 'the message is bare text on white');
  const shown = await t.eval(`[...document.querySelectorAll('button')].filter(b=>b.offsetParent).map(b=>b.innerText.trim()).filter(Boolean)`);
  t.expect(!shown.includes('New folder') && !shown.includes('Upload'), 'the page shows through the message: ' + shown.join(', '));
}

async function home(t, opts = {}) {
  await t.open(PAGE, { settle: 1500, ...opts });
  if (await t.has('button', 'Not now')) await t.click('button', 'Not now');
  await t.until(async () => READY.test(await text(t)), 'the listing to load');
}

// Put folders and files in the share of the device this page is on, the way
// a drive would: make_collection, and a PUT to /files/dav/ (setup only).
async function seed(t, folders, files) {
  const r = await t.eval(`(async()=>{
    const out=[];
    for (const p of ${JSON.stringify(folders)}) out.push((await fetch('/files/make_collection?path='+encodeURIComponent(p)).then(r=>r.json())).status);
    for (const [p, body] of ${JSON.stringify(Object.entries(files))}) out.push((await fetch('/files/dav/'+p.split('/').map(encodeURIComponent).join('/'),{method:'PUT',body,credentials:'same-origin'})).status);
    return out;
  })()`);
  t.expect(r.every((x) => x === 'ok' || (x >= 200 && x < 300)), 'setup: seeding the share failed: ' + JSON.stringify(r));
}

// The listing's entries in order, by name. On the kit the listing is a table
// (a list on phones): each row's first cell is the name. Before, every row had
// exactly one download link (get_file for a file, zip_dir for a folder).
const NAMES = `(()=>{const vis=(e)=>e.offsetParent!==null;
  if (document.querySelector('table, [role=list]')) return [...document.querySelectorAll('tbody tr, [role=listitem]')].filter(vis)
    .map((r)=>(r.cells ? r.cells[0].innerText : r.innerText).trim().split('\\n')[0].trim());
  return [...document.querySelectorAll('a[href*="get_file?path="],a[href*="zip_dir?path="]')].filter(vis)
    .map((a)=>decodeURIComponent(a.getAttribute('href').split('path=')[1]).split('/').pop());})()`;
const names = (t) => t.eval(NAMES);

// A row's action: its link in the row (before: "download", "zip", "✕"), or
// its ⋯ menu (after: "Download", "Download as zip", "Delete").
// (The row is the first box around the name that holds any link.)
const ROWLINK = (name, re) => `(()=>{const n=__km.byText(${JSON.stringify(name)},{exact:true})[0];
  for(let e=n;e;e=e.parentElement){const all=[...e.querySelectorAll('a,button')].filter(b=>b.offsetParent); if(!all.length) continue;
    const x=all.find(b=>${re}.test(b.innerText.trim())); return x ? __km.point(x) : null;} return null;})()`;
async function rowAction(t, name, before, after) {
  if (await t.has('button', 'More for ' + name)) {
    await t.click('button', 'More for ' + name);
    await t.click('menuitem', after);
    return;
  }
  const pt = await t.eval(ROWLINK(name, before));
  t.expect(pt, 'no ' + before + ' for ' + name);
  await t.page.mouse(pt.x, pt.y);
  await t.page.idle(500);
}
// Does the row offer Delete? (A folder doesn't.)
async function canDelete(t, name) {
  if (await t.has('button', 'More for ' + name)) {
    await t.click('button', 'More for ' + name);
    const yes = await t.has('menuitem', 'Delete');
    await t.press('Escape');
    return yes;
  }
  return !!(await t.eval(ROWLINK(name, '/^✕$/')));
}
// What a download link the page clicked would save: its address and file
// name (the save itself is stopped, the task fetches the address instead).
const CATCH = `window.__kmSaved=[]; document.addEventListener('click',(e)=>{const a=e.target.closest&&e.target.closest('a[download]'); if(a){window.__kmSaved.push({href:a.getAttribute('href'),download:a.getAttribute('download')}); e.preventDefault();}},true), 0`;
async function saved(t, name, before, after) {
  await t.eval(CATCH);
  await rowAction(t, name, before, after);
  const s = await t.until(() => t.eval('window.__kmSaved[0]||null'), 'a download for ' + name, 5000);
  return s;
}

// Open a folder of the listing: its name is a link (after the move), or a row
// you click (before).
async function openFolder(t, name) {
  if (await t.has('link', name)) await t.click('link', name);
  else if (await t.has('button', name)) await t.click('button', name);
  else await t.clickText(name, { exact: true });
  await t.until(async () => READY.test(await text(t)), 'the folder to load');
}

// Pick a share in the side list: a button (after), a row (before).
async function pickShare(t, name) {
  const inList = `(()=>{const n=document.querySelector('nav[aria-label="Shares"],[aria-label="Whose share"]'); if(!n) return null;
    const el=[...n.querySelectorAll('*')].find(e=>e.offsetParent&&(e.getAttribute('aria-label')||e.innerText||'').trim().split('\\n')[0].trim()===${JSON.stringify(name)}&&(e.tagName==='BUTTON'||!e.querySelector('button'))&&e.children.length<4);
    return el ? __km.point(el.closest('button,[role=button]')||el) : null;})()`;
  const pt = await t.until(() => t.eval(inList), 'the share ' + name + ' in the side list');
  await t.page.mouse(pt.x, pt.y);
  await t.page.idle(500);
}

// A step of the folder path (the nav named "Path", on both pages).
async function crumb(t, label) {
  const pt = await t.until(() => t.eval(`(()=>{const n=document.querySelector('nav[aria-label="Path"]'); if(!n) return null;
    const el=[...n.querySelectorAll('a,button')].find(e=>e.offsetParent&&e.innerText.trim()===${JSON.stringify(label)}); return el ? __km.point(el) : null;})()`), 'the path step ' + label);
  await t.page.mouse(pt.x, pt.y);
  await t.page.idle(500);
  await t.until(async () => READY.test(await text(t)), 'the folder to load');
}

// The text of the folder path, as a person reads it.
const pathText = (t) => t.eval(`(()=>{const n=document.querySelector('nav[aria-label="Path"]'); return n ? n.innerText.replace(/\\s+/g,' ').trim() : '';})()`);

// The browser's own prompt and confirm boxes (before the move) answer what the
// task says; the page on the kit never calls them.
const answerPrompt = (t, v) => t.eval(`window.prompt=()=>${JSON.stringify(v)}, window.confirm=()=>true, 0`);

// New folder: the browser's prompt (before), or a popover with "Folder name"
// and Create folder (after).
async function newFolder(t, name) {
  await answerPrompt(t, name);
  await t.click('button', 'New folder');
  if (await t.has('textbox', 'Folder name')) {
    await t.fill('textbox', 'Folder name', name);
    await t.click('button', 'Create folder');
  }
}

// Delete a file: ✕ and the browser's confirm (before), or Delete, the typed
// name and "Delete file" (after).
async function deleteFile(t, name) {
  await answerPrompt(t, '');
  await rowAction(t, name, '/^✕$/', 'Delete');
  if (await t.has('textbox', /^Type/)) {
    await t.see('Delete ' + name + ' from My share?');
    await t.fill('textbox', /^Type/, name);
    await t.shot('confirm');
    // one Delete file: the confirm's (the button it stands in for is hidden)
    t.expect((await t.eval(`__km.all('button','Delete file').length`)) === 1, 'two Delete file buttons on screen');
    await t.click('button', 'Delete file');
  }
}

// Choose files for Upload, as the file picker would.
async function upload(t, files) {
  await t.eval(`(()=>{const i=document.querySelector('input[type=file]'); const dt=new DataTransfer();
    for (const [n, body] of ${JSON.stringify(Object.entries(files))}) dt.items.add(new File([body], n, {type:'text/plain'}));
    i.files=dt.files; i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
}

// On B, give device A these groups instead of admin (the pairing makes each
// an admin on the other), the way Security's Connected devices does.
async function letA(t, groups) {
  const a = await t.http('A', '/peer/info');
  t.expect(a && a.data && a.data.uuid, 'setup: no peer info for A: ' + JSON.stringify(a));
  const q = new URLSearchParams({ id: a.data.uuid, displayname: 'A', password: '', groups: JSON.stringify(groups),
    keepalive: 'null', address: 'null', port: 'null' });
  const r = await t.http('B', '/security/setuser?' + q);
  t.expect(r && r.status === 'ok', 'setup: B could not set A\'s groups: ' + JSON.stringify(r));
  const b = await t.http('B', '/peer/info');
  return b.data.uuid;
}
// On A, give device B these groups instead of admin
async function letB(t, groups) {
  const b = await t.http('B', '/peer/info');
  const q = new URLSearchParams({ id: b.data.uuid, displayname: 'B', password: '', groups: JSON.stringify(groups),
    keepalive: 'null', address: 'null', port: 'null' });
  const r = await t.http('A', '/security/setuser?' + q);
  t.expect(r && r.status === 'ok', 'setup: A could not set B\'s groups: ' + JSON.stringify(r));
  return b.data.uuid;
}
// B's groups on A, as Security has them
async function groupsOfB(t, bu) {
  const u = await t.http('A', '/security/users');
  return ((u && u.data && u.data[bu]) || {}).groups || [];
}
// Open A's shares on B's page
async function openA(t) {
  await home(t, { on: 'B' });
  await t.until(async () => /\bA\b/.test(await text(t)), 'A in the list', 30000);
  await pickShare(t, 'A');
}
// Open B's share on A's page, after B changed A's groups
async function openB(t) {
  await home(t, { on: 'A' });
  await t.until(async () => /\bB\b/.test(await text(t)), 'B in the list', 30000);
  await pickShare(t, 'B');
}

const visibleUpload = (t) => t.eval(`(()=>{const b=[...document.querySelectorAll('button,label,a')].find(e=>e.offsetParent&&/^upload$/i.test((e.getAttribute('aria-label')||e.innerText||'').trim())); return !!b;})()`);

// ⚙ Files settings ends with the kit's This app (DESIGN.md §X.12, v1.17) where
// the kit has it (ui.version 7); an older kit has none and the drawer works without
async function thisAppEnds(t) {
  const k = await t.eval(`(() => { const u = document.body.ui; return u ? { v: u.version || 0, has: !!u.thisApp } : null; })()`);
  t.expect(k, 'the page has no kit');
  if (k.v < 7) return;
  t.expect(k.has, 'the kit is ui.version ' + k.v + ' but has no ui.thisApp');
  await t.until(() => t.eval(`!!document.querySelector('.nb-drawer .nb-this .nb-this-kv')`), 'This app in Files settings', 10000);
  t.expect(await t.eval(`(() => { const s = document.querySelector('.nb-drawer .nb-this'); return !!s && !s.nextElementSibling; })()`), 'This app isn\'t the end of Files settings');
}

export const tasks = [
  {
    id: 'shares', group: 'main', features: ['FILES-01', 'FILES-04', 'FILES-07', 'FILES-17'],
    title: 'The list starts with My share; with no peers it says so; a new share is empty',
    run: async (t) => {
      await home(t);
      await t.see('My share');
      await t.see('No peers yet');
      t.expect(await t.has('link', 'Peers'), 'no link to the Peers app');
      await t.see('This folder is empty.');
      t.expect((await names(t)).length === 0, 'the new share lists something');
      await t.shot('empty', { full: true });
    },
  },
  {
    id: 'states', group: 'main', features: ['FILES-07'],
    title: 'Loading, and a listing that fails, say so in the page',
    run: async (t) => {
      await t.intercept([{ cmd: 'files.list_dir', action: 'hang' }]);
      await t.open(PAGE, { settle: 1500 });
      if (await t.has('button', 'Not now')) await t.click('button', 'Not now');
      await t.see('Loading');
      await t.shot('loading');
      await t.intercept([{ cmd: 'files.list_dir', action: 'fail', msg: 'kitmove: list failed' }]);
      await t.open(PAGE, { settle: 1500 });
      await t.until(async () => /kitmove: list failed|Couldn.t|Can.t open|Nothing to show/i.test(await text(t)), 'the failure to show');
      await t.shot('failed');
    },
  },
  {
    id: 'browse', group: 'browse', features: ['FILES-05', 'FILES-06', 'FILES-07', 'FILES-08'],
    title: 'Folders first, then files, by name; open a folder, go back by the path',
    run: async (t) => {
      await t.open(PAGE, { settle: 1500 });
      await seed(t, ['b', 'a', 'a/inner'], { 'y.txt': 'y', 'x.txt': 'x'.repeat(1536), 'a/one.txt': '1' });
      await home(t);
      const n = await names(t);
      t.expect(JSON.stringify(n) === JSON.stringify(['a', 'b', 'x.txt', 'y.txt']), 'the order is ' + JSON.stringify(n));
      await t.see('4 items');
      await t.see('1.5 KB');
      // before the move "2026-12-17 14:05"; on the kit its words, "Dec 17, 14:05"
      const stamp = await t.eval(`/\\b\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}\\b|\\b[A-Z][a-z]{2} \\d{1,2}(, \\d{4})?, \\d{2}:\\d{2}\\b/.test(document.body.innerText)`);
      t.expect(stamp, 'no modified time like 2026-12-17 14:05 or Dec 17, 14:05');
      await t.shot('top', { full: true });
      await openFolder(t, 'a');
      t.expect(JSON.stringify(await names(t)) === JSON.stringify(['inner', 'one.txt']), 'a lists ' + JSON.stringify(await names(t)));
      await t.see('2 items');
      t.expect(/a/.test(await pathText(t)), 'the path does not show a: ' + await pathText(t));
      await openFolder(t, 'inner');
      await t.see('This folder is empty.');
      t.expect(/inner/.test(await pathText(t)), 'the path does not show inner: ' + await pathText(t));
      await t.shot('deep', { full: true });
      await crumb(t, 'My share');
      t.expect(JSON.stringify(await names(t)) === JSON.stringify(['a', 'b', 'x.txt', 'y.txt']), 'the path step did not go back to the top');
    },
  },
  {
    id: 'download', group: 'browse', features: ['FILES-09', 'FILES-10'],
    title: 'Download saves a file under its name; a folder downloads as a zip',
    run: async (t) => {
      await t.open(PAGE, { settle: 1500 });
      await seed(t, ['a'], { 'x.txt': 'hello', 'a/one.txt': '1' });
      await home(t);
      const f = await saved(t, 'x.txt', '/^download$/i', 'Download');
      t.expect(f.download === 'x.txt' && /get_file\?path=x\.txt$/.test(f.href), 'x.txt saves as ' + JSON.stringify(f));
      const d = await saved(t, 'a', '/^zip$/i', 'Download as zip');
      t.expect(d.download === 'a.zip' && /zip_dir\?path=a$/.test(d.href), 'a saves as ' + JSON.stringify(d));
      t.expect(!(await canDelete(t, 'a')), 'a folder offers Delete');
      t.expect(await canDelete(t, 'x.txt'), 'a file has no Delete');
      const bytes = await t.eval(`fetch(${JSON.stringify(f.href)}).then(r=>r.text())`);
      t.expect(bytes === 'hello', 'download gave ' + JSON.stringify(bytes));
      const zip = await t.eval(`fetch(${JSON.stringify(d.href)}).then(async r=>{const b=new Uint8Array(await r.arrayBuffer()); return [r.status, b[0], b[1]];})`);
      t.expect(zip[0] === 200 && zip[1] === 0x50 && zip[2] === 0x4b, 'the zip is not a zip: ' + JSON.stringify(zip));
    },
  },
  {
    id: 'upload', group: 'upload', features: ['FILES-11', 'FILES-12'],
    title: 'Upload sends files into the open folder, and replaces a file of the same name',
    run: async (t) => {
      await t.open(PAGE, { settle: 1500 });
      await seed(t, ['a'], {});
      await home(t);
      await t.until(() => visibleUpload(t), 'Upload on My share');
      await openFolder(t, 'a');
      await upload(t, { 'one.txt': '1', 'two.txt': '22' });
      await t.see('Uploaded 2 files');
      await t.until(async () => JSON.stringify(await names(t)) === '["one.txt","two.txt"]', 'both files listed');
      await upload(t, { 'one.txt': 'replaced' });
      await t.see('Uploaded 1 file');
      const r = await t.eval(`fetch('/files/get_file?path=a%2Fone.txt').then(r=>r.text())`);
      t.expect(r === 'replaced', 'one.txt was not replaced: ' + r);
      await t.shot('uploaded', { full: true });
    },
  },
  {
    id: 'new-folder', group: 'folders', features: ['FILES-13', 'FILES-14'],
    title: 'New folder refuses a slash or a leading dot, and says when it exists',
    run: async (t) => {
      await home(t);
      await newFolder(t, 'a/b');
      await t.see('A folder name cannot contain a slash or start with a dot.');
      await t.shot('refused');
      if (await t.has('button', 'Cancel')) await t.click('button', 'Cancel');
      await newFolder(t, '.hidden');
      await t.see('A folder name cannot contain a slash or start with a dot.');
      if (await t.has('button', 'Cancel')) await t.click('button', 'Cancel');
      await newFolder(t, 'made');
      await t.until(async () => (await names(t)).includes('made'), 'the new folder listed');
      await newFolder(t, 'made');
      await t.see('made already exists');
      t.expect((await names(t)).filter((x) => x === 'made').length === 1, 'two folders named made');
    },
  },
  {
    id: 'delete', group: 'remove', features: ['FILES-15'],
    title: 'Deleting a file asks first, names the file and the share, then removes it',
    run: async (t) => {
      await t.open(PAGE, { settle: 1500 });
      await seed(t, ['keep'], { 'x.txt': 'x', 'y.txt': 'y' });
      await home(t);
      await deleteFile(t, 'x.txt');
      // before: the browser's confirm named the file and the share; after: the
      // inline confirm does, on screen
      await t.until(async () => !(await names(t)).includes('x.txt'), 'x.txt gone');
      t.expect((await names(t)).includes('y.txt'), 'y.txt went too');
      t.expect((await names(t)).includes('keep'), 'the folder went');
    },
  },
  {
    id: 'non-admin', group: 'main', features: ['FILES-21'],
    title: 'Someone without the files group gets the page, and the reason it can\'t list',
    run: async (t) => {
      await t.open(PAGE, { as: 'tester', settle: 1500 });
      await t.until(async () => /UNAUTHORIZED|Can.t open|Couldn.t|Nothing to show/i.test(await text(t)), 'the refusal to show');
      await t.shot('non-admin');
      await t.click('button', 'Settings');
      await t.see('Only an admin of this device can share folders.');
      await thisAppEnds(t);
    },
  },
  {
    id: 'signed-out', group: 'main', features: ['FILES-21'],
    title: 'Signed out: the page still opens (it is readable by anyone) and says why it can\'t list',
    run: async (t) => {
      await t.open(PAGE, { as: '', settle: 1500 });
      await t.until(async () => /UNAUTHORIZED|Can.t open|Couldn.t|Nothing to show/i.test(await text(t)), 'the refusal to show');
      t.expect(!(await t.has('button', /^You: /)), 'You shows with nobody signed in');
      await t.shot('signed-out');
    },
  },
  {
    id: 'phone', group: 'phone', features: ['FILES-30'], viewport: [390, 844, true],
    title: 'On a phone: the shares first, a share full screen, and the way back',
    run: async (t) => {
      await t.open(PAGE, { settle: 1500 });
      await seed(t, ['a'], { 'x.txt': 'x' });
      // on a phone the shares come first: the listing isn't on screen yet
      await t.open(PAGE, { settle: 1500 });
      if (await t.has('button', 'Not now')) await t.click('button', 'Not now');
      await t.see('My share');
      await t.shot('phone-shares');
      await pickShare(t, 'My share');
      await t.until(async () => (await names(t)).includes('x.txt'), 'the share open');
      const mod = await t.eval(`[...document.querySelectorAll('*')].some(e=>e.offsetParent&&e.children.length===0&&e.innerText.trim()==='Modified')`);
      t.expect(!mod, 'Modified shows on a phone');
      await t.shot('phone-share');
      if (await t.has('button', 'Back to shares')) await t.click('button', 'Back to shares');
      else await t.click('link', 'Files');
      await t.until(async () => (await names(t)).length === 0 || !(await t.eval(`[...document.querySelectorAll('a[href*="get_file"]')].some(a=>a.offsetParent)`)), 'back to the shares');
      await t.see('My share');
    },
  },
  {
    id: 'peer-share', group: 'peers', features: ['FILES-01', 'FILES-02', 'FILES-10', 'FILES-16'], timeout: 180,
    title: 'A peer\'s share: listed after My share, opens through the peer, no Upload or drive address',
    run: async (t) => {
      // B's share gets a folder and a file
      await t.open(PAGE, { on: 'B', settle: 1500 });
      await seed(t, ['docs'], { 'b.txt': 'from B' });
      await home(t, { on: 'A' });
      await t.until(async () => /\bB\b/.test(await text(t)), 'B in the list', 30000);
      await t.shot('peer-list');
      await pickShare(t, 'B');
      await t.until(async () => JSON.stringify(await names(t)) === '["docs","b.txt"]', "B's share listed", 30000);
      const e = await saved(t, 'b.txt', '/^download$/i', 'Download');
      const z = await saved(t, 'docs', '/^zip$/i', 'Download as zip');
      // through the peer: the peer proxy (before) or this device's drive adapter for the peer (after)
      const via = (h) => h.startsWith('/peer/remote/') || h.startsWith('/files/peerdav/');
      t.expect(via(e.href) && via(z.href), 'not through the peer: ' + JSON.stringify([e, z]));
      const got = await t.eval(`fetch(${JSON.stringify(e.href)}).then(r=>r.text())`);
      t.expect(got === 'from B', 'b.txt from B gave ' + JSON.stringify(got));
      t.expect(!(await visibleUpload(t)), 'Upload shows on a peer\'s share');
      t.expect(!/files\/dav/i.test(await text(t)), 'the drive address shows on a peer\'s share');
      t.expect(await t.has('button', 'New folder'), 'no New folder on a peer\'s share');
      await t.shot('peer-share', { full: true });
    },
  },
  {
    id: 'peer-mixed', group: 'mixed', features: ['FILES-01', 'FILES-05', 'FILES-09'], timeout: 180,
    title: 'A peer on the other version of Files: its share opens and downloads both ways',
    run: async (t) => {
      await t.open(PAGE, { on: 'B', settle: 1500 });
      await seed(t, ['old'], { 'b.txt': 'from B' });
      await home(t, { on: 'A' });
      await t.until(async () => /\bB\b/.test(await text(t)), 'B in the list', 30000);
      await pickShare(t, 'B');
      await t.until(async () => JSON.stringify(await names(t)) === '["old","b.txt"]', "B's share listed", 30000);
      const e = await saved(t, 'b.txt', '/^download$/i', 'Download');
      const got = await t.eval(`fetch(${JSON.stringify(e.href)}).then(r=>r.text())`);
      t.expect(got === 'from B', 'b.txt from B gave ' + JSON.stringify(got));
      await t.shot('peer-mixed');
    },
  },
  {
    id: 'peer-offline', group: 'offline', features: ['FILES-02', 'FILES-03'], timeout: 180,
    title: 'A peer that goes offline turns gray within 15 seconds and doesn\'t open',
    run: async (t) => {
      await home(t);
      await t.until(async () => /\bB\b/.test(await text(t)), 'B in the list', 30000);
      t.ctx.kill('B');
      await t.sleep(20000);
      await pickShare(t, 'B');
      await t.sleep(1500);
      // the offline peer didn't open: My share is still the one listed
      const p = await pathText(t);
      t.expect(/My share/.test(p) && !/\bB\b/.test(p), 'the offline peer opened: ' + p);
      await t.shot('peer-offline');
    },
  },
  // ---- a peer's share without being the peer's admin (new: they fail before) ----
  {
    id: 'peer-files-only', group: 'access1', features: ['FILES-01', 'FILES-09', 'FILES-24'], timeout: 240,
    title: 'A peer that gives this device only its files group: its share lists and downloads, a file and a zip, in the page and the drive',
    run: async (t) => {
      await t.open(PAGE, { on: 'B', settle: 1500 });
      await seed(t, ['docs'], { 'b.txt': 'from B', 'docs/d.txt': 'deep' });
      const bu = await letA(t, ['files']);
      await openB(t);
      await t.until(async () => JSON.stringify(await names(t)) === '["docs","b.txt"]', "B's share listed with the files group alone", 30000);
      await t.shot('files-only');
      const e = await saved(t, 'b.txt', '/^download$/i', 'Download');
      const got = await t.eval(`fetch(${JSON.stringify(e.href)}).then(r=>r.text())`);
      t.expect(got === 'from B', 'b.txt from B gave ' + JSON.stringify(got));
      const z = await saved(t, 'docs', '/^zip$/i', 'Download as zip');
      const pk = await t.eval(`fetch(${JSON.stringify(z.href)}).then(r=>r.arrayBuffer()).then(b=>String.fromCharCode(...new Uint8Array(b).slice(0,2)))`);
      t.expect(pk === 'PK', 'the zip of docs is not a zip: ' + JSON.stringify(pk));
      // the drive mount (rclone and the like) reads with the files group too
      const drive = await t.eval(`fetch('/files/peerdav/${bu}/docs/d.txt').then(r=>r.text())`);
      t.expect(drive === 'deep', 'the drive gave ' + JSON.stringify(drive));
      await openFolder(t, 'docs');
      await t.until(async () => JSON.stringify(await names(t)) === '["d.txt"]', 'docs listed', 15000);
    },
  },
  {
    id: 'peer-read-only', group: 'access1', features: ['FILES-14', 'FILES-15'], timeout: 180,
    title: 'Only the files group: a new folder or a delete on the peer\'s share is refused, and says why',
    run: async (t) => {
      const bu = await letA(t, ['files']);
      await openB(t);
      await t.until(async () => (await names(t)).includes('b.txt'), "B's share listed", 30000);
      await newFolder(t, 'nope');
      await t.until(async () => /not change it/.test(await text(t)), 'the refusal to say it can\'t change it');
      await t.shot('read-only-folder', { keepFocus: true });
      await t.press('Escape');
      await rowAction(t, 'b.txt', '/^✕$/', 'Delete');
      await t.fill('textbox', /^Type/, 'b.txt');
      await t.click('button', 'Delete file');
      await t.until(async () => /not change it/.test(await text(t)), 'the delete refusal to say it can\'t change it');
      const left = await t.eval(`fetch('/files/peerdav/${bu}/b.txt').then(r=>r.status)`);
      t.expect(left === 200, 'b.txt is gone from B (or unreadable): ' + left);
    },
  },
  {
    id: 'peer-files-write', group: 'access2', features: ['FILES-14', 'FILES-15'], timeout: 240,
    title: 'With files and files-write: a new folder and a delete on the peer\'s share work, without admin',
    run: async (t) => {
      await t.open(PAGE, { on: 'B', settle: 1500 });
      await seed(t, [], { 'b.txt': 'from B', 'c.txt': 'c' });
      await letA(t, ['files', 'files-write']);
      await openB(t);
      await t.until(async () => (await names(t)).includes('b.txt'), "B's share listed", 30000);
      await newFolder(t, 'made');
      await t.until(async () => (await names(t)).includes('made'), 'made on B');
      await rowAction(t, 'b.txt', '/^✕$/', 'Delete');
      await t.see('Delete b.txt from B?');
      await t.fill('textbox', /^Type/, 'b.txt');
      await t.click('button', 'Delete file');
      await t.until(async () => !(await names(t)).includes('b.txt'), 'b.txt gone from B');
      t.expect((await names(t)).includes('c.txt'), 'c.txt went too');
    },
  },
  {
    id: 'peer-not-shared', group: 'access3', features: ['FILES-01', 'FILES-02'], timeout: 180,
    title: 'A peer that gives this device no files group: its share says, in plain words, that it isn\'t shared with this device',
    run: async (t) => {
      await letA(t, ['update']);
      await openB(t);
      await t.see("B hasn’t shared a folder with this device.");
      t.expect((await names(t)).length === 0, 'files listed from a peer that shares nothing');
      t.expect(!(await t.has('button', 'New folder')), 'New folder shows on a share that didn\'t open');
      t.expect(!/Shared with you/.test(await text(t)), '"Shared with you" shows above "hasn\'t shared"');
      await t.shot('not-shared');
    },
  },
  // ---- several shares, each with who can open it (step 2: new, they fail before) ----
  {
    id: 'share-folder', group: 'sharing1', features: ['FILES-01', 'FILES-09', 'FILES-21', 'FILES-22'], timeout: 300,
    title: 'Share a folder with one peer: Share this folder…, add B, Can view; B sees only that folder, downloads, can\'t change it; Security shows the group',
    run: async (t) => {
      await t.open(PAGE, { settle: 1500 });
      await seed(t, ['photos', 'notes'], { 'photos/p.txt': 'pic', 'top.txt': 'top' });
      const bu = await letB(t, ['update']);
      await home(t);
      await t.click('button', 'More for photos');
      await t.click('menuitem', 'Share this folder…');
      await t.find('heading', 'Share a folder');
      await t.choose('Add someone', 'B');
      await t.see('Can view');
      await t.shot('drawer', { keepFocus: true });
      await t.click('button', 'Share folder');
      await t.see('photos is shared with B.');
      await t.until(async () => (await groupsOfB(t, bu)).includes('files_photos'), 'files_photos on B in Security');
      t.expect(!(await groupsOfB(t, bu)).includes('files'), 'B got My share too');
      await t.see('Shared with B.');
      await t.shot('shared');
      // on B: A shares one folder with it, so A opens on it
      await openA(t);
      await t.until(async () => JSON.stringify(await names(t)) === '["p.txt"]', "A's photos listed on B", 30000);
      await t.see('You can open and download.');
      const e = await saved(t, 'p.txt', '/^download$/i', 'Download');
      const got = await t.eval(`fetch(${JSON.stringify(e.href)}).then(r=>r.text())`);
      t.expect(got === 'pic', 'p.txt gave ' + JSON.stringify(got));
      await newFolder(t, 'nope');
      await t.until(async () => /not change it/.test(await text(t)), 'Can view refuses a new folder');
      await t.press('Escape');
      await t.shot('on-b');
    },
  },
  {
    id: 'share-edit-stop', group: 'sharing2', features: ['FILES-01', 'FILES-14', 'FILES-22'], timeout: 360,
    title: 'Two shares, one Can edit: B picks from A\'s list, makes a folder; A stops sharing from Files settings, typing the name; B loses it',
    run: async (t) => {
      await t.open(PAGE, { settle: 1500 });
      await seed(t, ['work'], { 'work/w.txt': 'w', 'top.txt': 'top' });
      const bu = await letB(t, ['files']);
      await home(t);
      await t.click('button', 'More for work');
      await t.click('menuitem', 'Share this folder…');
      await t.choose('Add someone', 'B');
      await t.choose('Access for B', 'Can edit');
      await t.see('B can also delete anything in work.');
      await t.click('button', 'Share folder');
      await t.see('work is shared with B.');
      await t.until(async () => (await groupsOfB(t, bu)).includes('files_work_edit'), 'files_work_edit on B');
      // on B: two shares from A, a list to pick from
      await openA(t);
      await t.see('Folders A shares with this device.');
      await t.see('Can edit');
      await t.shot('peer-list');
      await t.clickText('work', { exact: true });
      await t.until(async () => JSON.stringify(await names(t)) === '["w.txt"]', "A's work listed on B", 30000);
      await newFolder(t, 'from-b');
      await t.until(async () => (await names(t)).includes('from-b'), 'B made a folder in work');
      // on A: Files settings, Edit work, Stop sharing, typing the name
      await home(t);
      await t.click('button', 'Settings');
      await t.find('heading', 'Files settings');
      await t.click('button', 'Edit work');
      await t.click('button', 'Stop sharing');
      await t.fill('textbox', /^Type/, 'work');
      t.expect((await t.eval(`__km.all('button','Stop sharing').filter(b=>!b.disabled).length`)) === 1, 'Stop sharing is not the one live button');
      await t.shot('stop', { keepFocus: true });
      await t.click('button', 'Stop sharing');
      await t.see('Stopped sharing work.');
      await t.until(async () => !(await groupsOfB(t, bu)).some((g) => /^files_work/.test(g)), 'the work groups off B');
      // B: only My share now, which opens directly
      await openA(t);
      await t.until(async () => (await names(t)).includes('top.txt'), "A's My share on B", 30000);
      t.expect(!/Folders A shares/.test(await text(t)), 'the list of shares still shows');
    },
  },
  {
    id: 'share-picker', group: 'main', features: ['FILES-18'], timeout: 180,
    title: 'The folder picker: Files\' folder can\'t be shared itself, My share neither, and says why',
    run: async (t) => {
      await home(t);
      await t.click('button', 'Settings');
      await thisAppEnds(t);
      await t.shot('settings', { keepFocus: true });
      await t.click('button', 'Share a folder');
      await t.click('button', 'Pick');
      await t.see('Pick a folder');
      t.expect(await t.has('heading', 'Share a folder'), 'the picker closed the share drawer');
      await t.click('button', "Files' folder");
      await t.see('Files keeps its own things here.');
      t.expect(await t.eval(`__km.one('button','Use this folder').disabled`), 'Use this folder works on Files\' folder');
      await t.see("That's My share already.");
      await t.shot('picker', { keepFocus: true });
      await t.click('button', 'Cancel');
      t.expect(!(await t.has('button', 'Use this folder')), 'Cancel left the picker open');
    },
  },
  // ---- the kit's own: new with the move (they fail on the old page) ----
  {
    id: 'keyboard', group: 'keys', features: ['FILES-01', 'FILES-06', 'FILES-15'],
    title: 'Keyboard: pick a share, open a folder, go back by the path, a row\'s menu and the delete confirm',
    run: async (t) => {
      await t.open(PAGE, { settle: 1500 });
      await seed(t, ['a', 'a/in'], { 'x.txt': 'x' });
      await home(t);
      const focus = (js) => t.eval(`(()=>{const el=${js}; if(!el) return false; el.focus(); return document.activeElement===el;})()`);
      t.expect(await focus(`__km.one('button','My share')`), 'My share in the side list takes no focus');
      await t.press('Enter');
      t.expect(await focus(`[...document.querySelectorAll('tbody tr')].find((r)=>r.cells[0].innerText.trim()==='a')`), 'the row for a takes no focus');
      await t.press('Enter');
      await t.until(async () => JSON.stringify(await names(t)) === '["in"]', 'Enter opened a');
      await t.shot('ring-row', { keepFocus: true });
      t.expect(await focus(`[...document.querySelectorAll('nav[aria-label="Path"] button')].find((b)=>b.innerText.trim()==='My share')`), 'the path step takes no focus');
      await t.press('Enter');
      await t.until(async () => (await names(t)).includes('x.txt'), 'Enter on the path went back');
      t.expect(await focus(`__km.one('button','More for x.txt')`), 'the row menu takes no focus');
      await t.press('Enter');
      await t.find('menuitem', 'Delete');
      await t.press('ArrowDown');
      await t.press('Enter');
      await t.find('textbox', /^Type/);
      t.expect(await t.eval(`document.activeElement && document.activeElement.tagName==='INPUT'`), 'the confirm has no focus');
      await t.press('Escape');
      await t.gone('textbox', /^Type/);
      t.expect(await t.eval(`document.activeElement === __km.one('button','More for x.txt')`), 'Escape did not go back to the row menu');
      t.expect((await names(t)).includes('x.txt'), 'Escape deleted the file');
    },
  },
  {
    id: 'details', group: 'main', features: ['FILES-16', 'FILES-23'],
    title: 'Show details: the ⓘ by My share holds the drive address and the folder on disk',
    run: async (t) => {
      await home(t);
      t.expect(!(await t.has('button', 'About My share')), 'the ⓘ shows with Show details off');
      await t.click('switch', 'Show details');
      await t.click('button', 'About My share');
      await t.see('/files/dav/');
      await t.see('runtime/files/shared');
      await t.shot('details', { keepFocus: true });
      await t.press('Escape');
      await t.click('switch', 'Show details');
    },
  },
  {
    id: 'help', group: 'main', features: [],
    title: '? opens Files help on the right, and #help opens it too',
    run: async (t) => {
      await home(t);
      await t.click('link', 'Help');
      await t.find('heading', 'Files help');
      await t.see('work in progress');
      t.expect((await t.eval('location.hash')) === '#help', 'the address is not #help');
      await t.shot('help');
      await t.press('Escape');
      await t.gone('heading', 'Files help');
      await t.open(PAGE + '#help', { settle: 1500 });
      await t.find('heading', 'Files help');
    },
  },
  // ---------------------------------------------------------------- an older Newbound
  // The moved page on a device whose Newbound is older than the kit (kit v1
  // "Older peers"): it must say so clearly in its own look, with the way to
  // Peers (where Newbound is updated) and All apps, never a bare line or an
  // empty page. Faked in the page: app.ui's version is hidden (an app.ui
  // before ui.version), or app.ui never calls uiReady (older still). Before
  // the move the page doesn't use app.ui, so it simply works.
  {
    id: 'old-newbound', group: 'main', features: [],
    title: 'On an older Newbound (no ui.version), Files says it needs a newer one, with Peers and All apps',
    run: async (t) => {
      await t.beforeLoad(`(()=>{Object.defineProperty(HTMLBodyElement.prototype,'ui',{configurable:true,get(){return this.__kmui},set(v){Object.defineProperty(v,'version',{configurable:true,get(){return undefined},set(){}});this.__kmui=v;}});})()`);
      await t.open(PAGE, { settle: 2500 });
      const st = await t.until(async () => { const s = await text(t); return /needs a newer Newbound/.test(s) ? 'message' : (READY.test(s) ? 'works' : null); }, 'the page to draw', 15000);
      await t.shot('old-newbound');
      t.ctx.note = st === 'message' ? 'says it needs a newer Newbound' : 'works (not on the kit)';
      if (st === 'message') await oldSaysSo(t);
    },
  },
  {
    id: 'no-ui-ready', group: 'main', features: [],
    title: 'If app.ui never calls uiReady, Files says it needs a newer Newbound within 10 seconds, never an empty page',
    run: async (t) => {
      await t.beforeLoad(`(()=>{Object.defineProperty(HTMLBodyElement.prototype,'ui',{configurable:true,get(){return this.__kmui},set(v){Object.defineProperty(v,'ready',{configurable:true,get(){return function(){}},set(){}});this.__kmui=v;}});})()`);
      await t.open(PAGE, { settle: 1500 });
      let st = null;
      try { st = await t.until(async () => { const s = await text(t); return /needs a newer Newbound/.test(s) ? 'message' : (READY.test(s) ? 'works' : null); }, 'something on the page', 12000); }
      finally { await t.shot('no-ui-ready'); }
      t.ctx.note = st;
      if (st === 'message') await oldSaysSo(t);
    },
  },
  {
    id: 'kit-v4', group: 'main', features: [],
    title: 'On a Newbound whose kit is older than this page needs (ui.version 4), Files says it needs a newer one',
    run: async (t) => {
      await t.beforeLoad(`(()=>{Object.defineProperty(HTMLBodyElement.prototype,'ui',{configurable:true,get(){return this.__kmui},set(v){Object.defineProperty(v,'version',{configurable:true,get(){return 4},set(){}});this.__kmui=v;}});})()`);
      await t.open(PAGE, { settle: 2500 });
      const st = await t.until(async () => { const s = await text(t); return /needs a newer Newbound/.test(s) ? 'message' : (READY.test(s) ? 'works' : null); }, 'the page to draw', 15000);
      await t.shot('kit-v4');
      t.ctx.note = st === 'message' ? 'says it needs a newer Newbound' : 'works';
      if (st === 'message') await oldSaysSo(t);
    },
  },
  // ---------------------------------------------------------------- the kit's v5 pieces
  {
    id: 'icons', group: 'icons', features: ['FILES-05'],
    title: 'Folders and files each have their own icon, 16 px, before the name',
    run: async (t) => {
      await t.open(PAGE, { settle: 1500 });
      await seed(t, ['docs'], { 'notes.txt': 'n' });
      await home(t);
      const ic = await t.eval(`(()=>{const out={};
        for (const n of ['docs','notes.txt']) { const c=__km.byText(n,{exact:true})[0]; let r=c; while(r&&r.tagName!=='TR'&&r.getAttribute('role')!=='button') r=r.parentElement;
          const im=r?[...r.querySelectorAll('img,svg')].find(e=>e.offsetParent):null;
          out[n]=im?{src:im.getAttribute('src')||'svg',w:Math.round(im.getBoundingClientRect().width),gap:Math.round(c.getBoundingClientRect().left-im.getBoundingClientRect().right)}:null; }
        return out;})()`);
      t.expect(ic.docs && /folder/.test(ic.docs.src), 'no folder icon on docs: ' + JSON.stringify(ic.docs));
      t.expect(ic['notes.txt'] && !/folder/.test(ic['notes.txt'].src), 'no file icon on notes.txt: ' + JSON.stringify(ic['notes.txt']));
      for (const n of ['docs', 'notes.txt']) if (ic[n]) {
        t.expect(ic[n].w === 16, n + '\'s icon is ' + ic[n].w + ' px, not 16');
        t.expect(ic[n].gap === 12, n + '\'s icon is ' + ic[n].gap + ' px from the name, not 12');
      }
      await t.shot('icons');
    },
  },
  {
    id: 'dates', group: 'main', features: ['FILES-05'],
    title: 'Modified says when, with the year for a file from another year',
    run: async (t) => {
      const now = new Date(), y = now.getFullYear() - 2;
      const old = new Date(y, 5, 3, 9, 5).getTime(), recent = new Date(now.getFullYear(), now.getMonth(), 1, 10, 2).getTime();
      await t.intercept([{ cmd: 'files.list_dir', action: 'fulfill', body: { status: 'ok', data: { path: '', entries: [
        { name: 'old.txt', path: 'old.txt', isdir: false, size: 10, mtime: old },
        { name: 'new.txt', path: 'new.txt', isdir: false, size: 10, mtime: recent }] } } }]);
      await home(t);
      const s = await text(t);
      // the kit's words ("Jun 3, 2024, 09:05"), or before the move "2024-06-03 09:05"
      const yr = new RegExp('Jun 3, ' + y + ', 09:05|' + y + '-06-03 09:05');
      t.expect(yr.test(s), 'the old file doesn\'t show ' + y + ', Jun 3, 09:05');
      const mon = now.toLocaleString('en-US', { month: 'short' }), mm = String(now.getMonth() + 1).padStart(2, '0');
      const cur = new RegExp(mon + ' 1, 10:02|' + now.getFullYear() + '-' + mm + '-01 10:02');
      t.expect(cur.test(s), 'this year\'s file doesn\'t show ' + mon + ' 1, 10:02');
      t.ctx.note = /Jun 3, /.test(s) ? 'the kit\'s words' : 'year-month-day';
      await t.shot('dates');
    },
  },
  {
    id: 'upload-busy', group: 'upload', features: ['FILES-11'],
    title: 'While files go up, Upload says "Uploading…" and is never shown disabled',
    run: async (t) => {
      await home(t);
      await t.eval(`(()=>{window.__kmBusy=[]; new MutationObserver((ms)=>{for(const m of ms){const b=m.target; if(b.tagName!=='BUTTON') continue;
        const n=(b.getAttribute('aria-label')||b.innerText||'').trim(); if(!/^Upload/.test(n)) continue;
        window.__kmBusy.push({attr:m.attributeName, busy:b.getAttribute('aria-busy'), disabled:b.disabled, name:n});}})
        .observe(document.body,{subtree:true,attributes:true,attributeFilter:['aria-busy','disabled','aria-label']}); return 0;})()`);
      await upload(t, { 'busy.txt': 'b'.repeat(200000) });
      await t.see('Uploaded 1 file');
      const log = await t.eval('window.__kmBusy');
      t.expect(log.some((x) => x.busy === 'true' && /^Uploading/.test(x.name)), 'Upload never said Uploading…: ' + JSON.stringify(log));
      t.expect(!log.some((x) => x.disabled), 'Upload was shown disabled: ' + JSON.stringify(log));
      const after = await t.eval(`(()=>{const b=[...document.querySelectorAll('button')].find(e=>e.offsetParent&&/^Upload$/.test((e.getAttribute('aria-label')||e.innerText||'').trim())); return b ? {busy:b.getAttribute('aria-busy'), disabled:b.disabled} : null;})()`);
      t.expect(after && after.busy !== 'true' && !after.disabled, 'Upload didn\'t come back: ' + JSON.stringify(after));
      await t.shot('uploaded');
    },
  },
  {
    id: 'upload-who', group: 'who', features: ['FILES-11', 'FILES-21'],
    title: 'Upload shows only to someone the drive takes files from: an admin (files.dav has no other readers)',
    run: async (t) => {
      // Ask the drive itself who may write: the answer the page has to match.
      const PUT = `fetch('/files/dav/who.txt',{method:'PUT',body:'x',credentials:'same-origin'}).then(r=>r.status)`;
      const settled = async () => { await t.until(async () => READY.test(await text(t)), 'the page to say something'); await t.sleep(1500); };
      // someone outside the files groups
      await t.open(PAGE, { as: 'tester', settle: 1500 });
      await settled();
      t.expect((await t.eval(PUT)) === 403, 'the drive took a file from someone outside the files groups');
      t.expect(!(await visibleUpload(t)), 'Upload shows to someone the drive refuses (not in the files groups)');
      await t.shot('outside');
      // in files and files-write, but not an admin: the drive still refuses
      // them (it has no readers but admins)
      const set = await t.http('A', '/security/setuser?id=tester&displayname=Test%20User&password=&groups=' + encodeURIComponent('["testers","files","files-write"]') + '&keepalive=null&address=null&port=null');
      t.expect(set && set.status === 'ok', 'setup: putting the tester in files-write failed: ' + JSON.stringify(set));
      await t.open(PAGE, { as: 'tester', settle: 1500 });
      await settled();
      const who = await t.eval(`fetch('../security/current_user').then(r=>r.json()).then(r=>r.data.groups.join(','))`);
      t.expect(who === 'testers,files,files-write', 'setup: the tester\'s groups are ' + who);
      t.expect((await t.eval(PUT)) === 403, 'the drive took a file from a files-write member who isn\'t an admin');
      t.expect(!(await visibleUpload(t)), 'Upload shows to a files-write member the drive refuses');
      await t.shot('files-write');
      // signed out
      await t.open(PAGE, { as: '', settle: 1500 });
      await settled();
      t.expect(!(await visibleUpload(t)), 'Upload shows with nobody signed in');
      // an admin still gets it
      await home(t);
      await t.until(() => visibleUpload(t), 'Upload for an admin');
      t.expect((await t.eval(PUT)) === 201, 'setup: the drive refused an admin');
    },
  },
  {
    id: 'upload-security-off', group: 'nosec', features: ['FILES-11'],
    title: 'With Security turned off, anyone sees Upload (Security doesn\'t answer who they are)',
    run: async (t) => {
      await t.open(PAGE, { as: '', settle: 1500 });
      if (await t.has('button', 'Not now')) await t.click('button', 'Not now');
      await t.until(async () => READY.test(await text(t)), 'the listing to load');
      await t.until(() => visibleUpload(t), 'Upload with Security off');
      await t.shot('security-off');
    },
  },
  // the theme rules every app on the kit keeps (core's themes.mjs)
  ...themeTasks(PAGE),
];
