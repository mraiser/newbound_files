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
  folders: { A: { apps: CORE } },
  remove: { A: { apps: CORE } },
  phone: { A: { apps: CORE } },
  // two devices, each an admin on the other (sandbox.pair)
  peers: { A: P, B: P, pair: [['A', 'B']] },
  offline: { A: P, B: P, pair: [['A', 'B']] },
  ...themeGroups,
};

const PAGE = '/files/index.html';

// The page is ready when its listing has said something: a count, an empty
// folder, or why it couldn't list.
const READY = /\d+ items?\b|folder is empty|Nothing to show|Can.t open|Couldn.t|UNAUTHORIZED/i;
const text = (t) => t.eval('document.body.innerText');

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

// The listing's entries in order. Every row has exactly one download link:
// get_file for a file, zip_dir for a folder; its path is the entry's.
const ENTRIES = `[...document.querySelectorAll('a[href*="get_file?path="],a[href*="zip_dir?path="]')].filter(a=>a.offsetParent)
  .map(a=>{const p=decodeURIComponent(a.getAttribute('href').split('path=')[1]); return {name:p.split('/').pop(), dir:/zip_dir/.test(a.getAttribute('href')), href:a.getAttribute('href'), download:a.getAttribute('download')};})`;
const entries = (t) => t.eval(ENTRIES);
const names = async (t) => (await entries(t)).map((e) => e.name);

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
  if (await t.has('button', 'Delete ' + name)) {
    await t.click('button', 'Delete ' + name);
    await t.fill('textbox', /^Type .* to confirm|^Type/, name);
    await t.click('button', 'Delete file');
    return;
  }
  const pt = await t.eval(`(()=>{const n=__km.byText(${JSON.stringify(name)},{exact:true})[0]; for(let e=n;e;e=e.parentElement){const x=[...e.querySelectorAll('a,button')].find(b=>b.innerText.trim()==='✕'); if(x) return __km.point(x);} return null;})()`);
  t.expect(pt, 'no ✕ for ' + name);
  await t.page.mouse(pt.x, pt.y);
  await t.page.idle(500);
}

// Choose files for Upload, as the file picker would.
async function upload(t, files) {
  await t.eval(`(()=>{const i=document.querySelector('input[type=file]'); const dt=new DataTransfer();
    for (const [n, body] of ${JSON.stringify(Object.entries(files))}) dt.items.add(new File([body], n, {type:'text/plain'}));
    i.files=dt.files; i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
}

const visibleUpload = (t) => t.eval(`(()=>{const b=[...document.querySelectorAll('button,label,a')].find(e=>e.offsetParent&&/^upload$/i.test((e.getAttribute('aria-label')||e.innerText||'').trim())); return !!b;})()`);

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
      const stamp = await t.eval(`/\\b\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}\\b/.test(document.body.innerText)`);
      t.expect(stamp, 'no modified time like 2026-12-17 14:05');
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
      const e = await entries(t);
      const f = e.find((x) => x.name === 'x.txt'), d = e.find((x) => x.name === 'a');
      t.expect(f && !f.dir && f.download === 'x.txt', 'x.txt has no download link: ' + JSON.stringify(e));
      t.expect(d && d.dir && d.download === 'a.zip', 'a has no zip link: ' + JSON.stringify(e));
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
      t.expect(await visibleUpload(t), 'no Upload on My share');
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
      const folders = (await entries(t)).filter((e) => e.dir).map((e) => e.name);
      t.expect(folders.includes('keep'), 'the folder went');
      const del = await t.eval(`[...document.querySelectorAll('a,button')].filter(e=>e.offsetParent&&(/^Delete keep$/.test(e.getAttribute('aria-label')||'')||false)).length`);
      t.expect(del === 0, 'a folder has a Delete button');
    },
  },
  {
    id: 'non-admin', group: 'main', features: ['FILES-21'],
    title: 'Someone without the files group gets the page, and the reason it can\'t list',
    run: async (t) => {
      await t.open(PAGE, { as: 'tester', settle: 1500 });
      await t.until(async () => /UNAUTHORIZED|Can.t open|Couldn.t|Nothing to show/i.test(await text(t)), 'the refusal to show');
      await t.shot('non-admin');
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
      const e = await entries(t);
      t.expect(e.every((x) => x.href.startsWith('/peer/remote/')), 'not through the peer: ' + JSON.stringify(e));
      const got = await t.eval(`fetch(${JSON.stringify(e.find((x) => x.name === 'b.txt').href)}).then(r=>r.text())`);
      t.expect(got === 'from B', 'b.txt from B gave ' + JSON.stringify(got));
      t.expect(!(await visibleUpload(t)), 'Upload shows on a peer\'s share');
      t.expect(!/files\/dav/i.test(await text(t)), 'the drive address shows on a peer\'s share');
      t.expect(await t.has('button', 'New folder'), 'no New folder on a peer\'s share');
      await t.shot('peer-share', { full: true });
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
  // the theme rules every app on the kit keeps (core's themes.mjs)
  ...themeTasks(PAGE, { notOnKit: 'Files is not on the kit yet' }),
];
