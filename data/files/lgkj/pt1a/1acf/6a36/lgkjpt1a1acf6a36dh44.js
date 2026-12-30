var me = this;
var ME = $('#' + me.UUID)[0];

// Files on the kit (DESIGN.md v1.15, the Files rollout design with Alex's
// Dec 20 and Dec 22 answers): the shared header with Upload as the page
// action, the shares in the kit's side list, the folder path as a row above
// the kit's table (folders and files each with their icon), New folder in a
// popover, Delete as a type-the-name confirm, and the states, toasts and
// banner from app.ui. The commands and what they're sent are the same as
// before.
// On an older Newbound, whose app.ui lacks the parts this page uses (it needs
// ui.version 5), the page says so in its own look, with Peers (where Newbound
// is updated) and All apps one click away (docs/kit.md).
function tooOld(){
  if (ME.querySelector('.fb-old')) return;
  ME.querySelector('.fb').hidden = true;
  var d = document.createElement('div');
  d.className = 'fb-old';
  d.setAttribute('role', 'alert');
  d.innerHTML = '<h1>Files</h1><p>This app needs a newer Newbound on this device. Update Newbound in Peers.</p>'
    + '<p><a href="../peer/index.html">Open Peers</a> · <a href="../app/index.html">All apps</a></p>';
  ME.appendChild(d);
}
// A Newbound so old that its app.ui never calls uiReady: say so after 8 s
// rather than leave the page empty (and start anyway if it comes later).
me.ready = function(){ setTimeout(function(){ if (!me.ui) tooOld(); }, 8000); };
me.uiReady = function(ui){
  if (!(ui.version >= 5)) { tooOld(); return; }
  if (me.ui) return;
  me.ui = ui;
  var old = ME.querySelector('.fb-old'); if (old) old.remove();

  // peer '' = this instance's own share; otherwise the uuid of the peer being browsed
  // peer '' = this device; share '' = My share, else a share's id (its paths are
  // "@<id>/…"); peerShares: the shares a peer opens to this device; peerList: a
  // peer with several is open on the list of them
  var state = { path: '', peer: '', share: '', peers: [], uploading: false, mine: [], all: [], users: null, groups: [],
                peerShares: null, peerList: false, admin: false };

  var app     = ME.querySelector('.fb');
  var hdrEl   = ME.querySelector('.fb-hdr');
  var pathEl  = ME.querySelector('.fb-path');
  var countEl = ME.querySelector('.fb-count');
  var listEl  = ME.querySelector('.fb-list');
  var waitEl  = ME.querySelector('.fb-wait');
  var delEl   = ME.querySelector('.fb-del');
  var phEl    = ME.querySelector('.fb-ph');
  var mkdirEl = ME.querySelector('.fb-mkdir');
  var fileEl  = ME.querySelector('.fb-file');
  var bannersEl = ME.querySelector('.fb-banners');
  app.hidden = false;

  // Your own share: the files commands on this device.
  function base(){ return '/files/'; }

  // A peer's share goes through this device's drive adapter for it
  // (files.peerdav, /files/peerdav/<peer>/), which calls the peer's own Files
  // commands over the encrypted peer channel. The peer lets this device read
  // with its files group and change things with its files-write group; its
  // admin group isn't needed (the peer proxy, /peer/remote/, needed it).
  function peerUrl(path){
    return '/files/peerdav/' + state.peer + '/' + qual(path).split('/').filter(Boolean).map(encodeURIComponent).join('/');
  }
  // A PROPFIND answer as list_dir's entries: folders first, then files, by name
  function davEntries(xml, dir){
    var doc = new DOMParser().parseFromString(xml, 'application/xml');
    var pre = '/files/peerdav/' + state.peer + '/', here = cleanPath(dir), out = [];
    Array.prototype.forEach.call(doc.getElementsByTagNameNS('DAV:', 'response'), function(r){
      var one = function(n){ var x = r.getElementsByTagNameNS('DAV:', n)[0]; return x ? x.textContent : ''; };
      var href = one('href'), rel;
      if (href.indexOf(pre) !== 0) return;
      try { rel = unq(decodeURIComponent(href.slice(pre.length))); } catch (x) { return; }
      if (rel === here) return;   // the folder itself
      var isdir = r.getElementsByTagNameNS('DAV:', 'collection').length > 0;
      var t = Date.parse(one('getlastmodified'));
      out.push({ name: rel.split('/').pop(), path: rel, isdir: isdir,
                 size: isdir ? 0 : (parseInt(one('getcontentlength'), 10) || 0), mtime: isNaN(t) ? 0 : t });
    });
    out.sort(function(a, b){ return a.isdir !== b.isdir ? (a.isdir ? -1 : 1) : (a.name < b.name ? -1 : a.name > b.name ? 1 : 0); });
    return out;
  }
  // The drive adapter answers with an HTTP status and a line of text
  function peerAsk(method, path, extra){
    var o = { method: method, credentials: 'same-origin', headers: {} };
    for (var k in (extra || {})) o.headers[k] = extra[k];
    return fetch(peerUrl(path), o).then(function(r){
      return r.text().then(function(t){ return { code: r.status, text: (t || '').trim() }; });
    }, function(){ return { code: 0, text: 'No answer from this device.' }; });
  }

  function listDir(path, cb){
    // this device: the files command over HTTP (core names the caller from the cookie)
    if (!state.peer) {
      $.getJSON(base() + 'list_dir', { path: qual(path) }).done(cb).fail(function(x){ cb({ status: 'err', msg: (x && x.responseText) || 'No answer' }); });
      return;
    }
    peerAsk('PROPFIND', path, { Depth: '1' }).then(function(a){
      if (a.code !== 207) return cb({ status: 'err', code: a.code, msg: a.text || ('HTTP ' + a.code) });
      cb({ status: 'ok', data: { path: cleanPath(path), entries: davEntries(a.text, path) } });
    });
  }
  // What a refused change on a peer's share says
  function peerWhy(a){
    if (a.code === 403) return shareName() + ' lets this device open this folder, not change it';
    if (a.code === 0 || a.code === 502 || a.code === 504) return shareName() + ' didn’t answer';
    return a.text || ('HTTP ' + a.code);
  }

  function findShare(list, id){ for (var i = 0; i < (list || []).length; i++) if (list[i].id === id) return list[i]; return null; }
  function peerName(){
    for (var i = 0; i < state.peers.length; i++) if (state.peers[i].id === state.peer) return state.peers[i].name || state.peer;
    return state.peer;
  }
  // The open share's name: yours, or a peer's (the peer's own name when it opens one share to you)
  function shareName(){
    if (!state.peer) { var m = findShare(state.mine, state.share); return m ? m.name : 'My share'; }
    if (state.peerList) return peerName();
    var s = findShare(state.peerShares, state.share);
    return state.peerShares && state.peerShares.length > 1 && s ? s.name : peerName();
  }
  // A path in the open share as the commands take it ("@photos/2024"), and back
  function qual(p){ p = cleanPath(p); return state.share ? '@' + state.share + (p ? '/' + p : '') : p; }
  function unq(p){
    p = cleanPath(p);
    var pre = state.share ? '@' + state.share : '';
    if (pre && p === pre) return '';
    if (pre && p.indexOf(pre + '/') === 0) return p.slice(pre.length + 1);
    return p;
  }

  // ---- the header: ⌂ Files ▸ <share> (Alex, Dec 20: call 1 A) ----
  // On a phone the shares are the first page: there the title is last, and
  // once a share is open, "Files" is the way back (§X.4).
  // Upload is for your own share only (as before); while files go up it says
  // "Uploading…" (§X.2: busy, never a disabled look).
  // It shows only to someone who may upload. Files go up through your share's
  // drive (files.dav, /files/dav/), which takes them from an admin only: it
  // has no readers of its own, so even the files-write group can't (put_file
  // alone would let them). Or from anyone, when Security is turned off on
  // this device. So Upload shows once Security says you're an admin; with
  // nobody signed in, once app.settings says Security is off (it answers only
  // an admin, or anyone when Security is off). The drive still checks every file.
  var UPLOAD = { label: 'Upload', icon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M4 16v5h16v-5"/></svg>' };
  var shown = { action: 'none', busy: false };
  var mayUpload = false;
  function letUpload(){ mayUpload = true; renderHeader(); }
  $.getJSON('../security/current_user').done(function(r){
    var u = r && r.status == 'ok' && r.data && typeof r.data == 'object' ? r.data : null;
    if (!u) { letUpload(); return; }   // Security didn't answer: the drive decides, as before
    var groups = Array.isArray(u.groups) ? u.groups : String(u.groups || '').split(',');
    if (groups.indexOf('admin') > -1) { state.admin = true; letUpload(); loadMine(); return; }
    if (String(u.username || u.id || '') !== 'anonymous') return;   // signed in, not an admin
    $.getJSON('../app/settings', { settings: '{}' }).done(function(s){
      var c = s && s.status == 'ok' && s.data && typeof s.data == 'object' ? s.data : null;
      var on = c ? c.security : true;
      if (c && (on === false || on === 'off' || on === 'false')) { state.admin = true; letUpload(); loadMine(); }
    });
  }).fail(letUpload);
  function renderHeader(){
    var h = hdrEl.api;
    if (!h) return;
    var open = !ui.phone.matches || app.classList.contains('open');
    var several = state.peer && state.peerShares && state.peerShares.length > 1 && !state.peerList;
    h.setPath(!open ? [] : several ? [{ label: peerName() }, { label: shareName() }] : [{ label: shareName() }]);
    var action = state.peer || state.peerList || !mayUpload ? 'none' : 'upload';
    if (action !== shown.action) { shown.action = action; shown.busy = false; h.setAction(action === 'upload' ? UPLOAD : null); }
    var busy = action === 'upload' && state.uploading;
    if (busy !== shown.busy) { shown.busy = busy; h.setBusy(busy ? 'Uploading…' : false); }
  }
  // uiReady comes once the header is in; if it didn't make it in 3 s, the
  // header catches up when it does
  document.addEventListener('nb-header-ready', renderHeader);
  hdrEl.addEventListener('nb-header-title', function(){
    if (ui.phone.matches) { app.classList.remove('open'); renderHeader(); var b = side.el.querySelector('.nb-row.on .nb-row-b'); if (b) b.focus(); }
    else pick('s:');
  });
  // a peer's name before its share's: back to the list of its shares
  hdrEl.addEventListener('nb-header-step', function(){ if (state.peer && state.peerShares && state.peerShares.length > 1) showPeerList(); });
  hdrEl.addEventListener('nb-header-action', function(){
    if (state.peer || state.uploading || !mayUpload) return;
    fileEl.click();
  });
  ui.phone.addEventListener('change', function(){ renderHeader(); renderPath(); });

  // ---- shares: mine, then every peer (§X.4; Alex, Dec 20: call 3 A) ----
  var side = ui.side(ME.querySelector('.fb-side'), {
    label: 'Shares',
    sections: [],
    selected: '',
    onSelect: function(r){
      // an offline peer doesn't open: the picked row stays where it was
      if (r.off) { side.select(rowId()); return; }
      pick(r.id);
    }
  });
  var noneEl = document.createElement('p');
  noneEl.className = 'fb-none';
  noneEl.innerHTML = 'No peers yet. Connect to one in the <a href="../peer/index.html">Peers</a> app.';

  // side list rows: "s:<share>" for this device's shares, "p:<uuid>" for a peer
  function rowId(){ return state.peer ? 'p:' + state.peer : 's:' + state.share; }
  var drawn = null;
  function renderPeers(){
    var rows = state.peers.map(function(p){
      var on = !!p.connected;
      return { id: 'p:' + p.id, title: p.name || p.id, dot: on ? 'ok' : 'off', time: on ? '' : 'offline', off: !on };
    });
    var mineRows = (state.mine.length ? state.mine : [{ id: '', name: 'My share' }]).map(function(s){ return { id: 's:' + s.id, title: s.name, dot: 'ok' }; });
    var key = JSON.stringify([mineRows, rows]);
    if (key === drawn) return;
    drawn = key;
    // the list redraws only when a peer changed, and keeps the keyboard on its row
    var f = document.activeElement, keep = null;
    if (f && side.el.contains(f) && f.closest('.nb-row')) keep = Array.prototype.indexOf.call(side.el.querySelectorAll('.nb-row-b'), f);
    var sections = [{ label: 'This device', rows: mineRows }];
    if (rows.length) sections.push({ label: 'Peers', rows: rows });
    side.set(sections);
    side.select(rowId());
    var btns = side.el.querySelectorAll('.nb-row-b');
    rows.forEach(function(r, i){ if (r.off) btns[i + mineRows.length].setAttribute('aria-disabled', 'true'); });
    noneEl.hidden = rows.length > 0;
    side.list.appendChild(noneEl);
    if (keep !== null && keep >= 0 && btns[keep]) btns[keep].focus();
  }

  function loadPeers(){
    $.getJSON('/peer/peers').done(function(r){
      var peers = Array.isArray(r) ? r : (r && Array.isArray(r.data) ? r.data : []);
      peers.sort(function(a, b){
        return (!!b.connected - !!a.connected) || String(a.name || a.id).localeCompare(String(b.name || b.id));
      });
      state.peers = peers;
      renderPeers();
      renderPath();   // the path's first step carries the peer's name
      renderHeading();
      renderHeader();
    });
  }

  function pick(id){
    app.classList.add('open');
    side.select(id);
    closeDelete();
    if (id.indexOf('p:') === 0) { openPeer(id.slice(2)); return; }
    state.peer = ''; state.share = id.slice(2); state.peerShares = null; state.peerList = false;
    renderHeader();
    go('');
  }

  function fmtSize(n){
    if (n === null || n === undefined) return '';
    if (n < 1024) return n + ' B';
    var u = ['KB','MB','GB','TB'], i = -1, v = n;
    do { v = v / 1024; i++; } while (v >= 1024 && i < u.length - 1);
    return (v < 10 ? v.toFixed(1) : Math.round(v)) + ' ' + u[i];
  }

  function joinPath(dir, name){
    if (!dir) return name;
    return dir.replace(/\/+$/, '') + '/' + name;
  }

  // The backend answers paths like "./agent"; strip the leading "./" so the
  // path shows "share / agent" and not "share / . / agent".
  function cleanPath(p){
    var s = String(p || '').replace(/\\/g, '/');
    while (s.indexOf('./') === 0) s = s.slice(2);
    s = s.replace(/^\/+/, '').replace(/\/+$/, '');
    return s === '.' ? '' : s;
  }

  // ---- the page heading, on a share's top folder only (§X.5) ----
  // Yours: who can open it, Who can open it (admins), and the ⓘ with the drive
  // address, the folder on disk and the groups. A peer's: what you can do there.
  function renderHeading(){
    var top = state.path === '' || state.peerList;
    phEl.hidden = !top;
    if (!top) return;
    var p = ME.querySelector('.fb-ph-p'), spot = ME.querySelector('.fb-ph-i'), whoBtn = ME.querySelector('.fb-whobtn');
    ME.querySelector('.fb-ph-t').textContent = state.peerList ? peerName() : shareName();
    spot.replaceChildren();
    whoBtn.hidden = true;
    if (state.peerList) { p.textContent = 'Folders ' + peerName() + ' shares with this device.'; return; }
    if (state.peer) {
      var s = findShare(state.peerShares, state.share), a = s ? s.access : 'unknown';
      p.textContent = 'Shared with you by ' + peerName() + '.' + (a === 'edit' ? ' You can add, change and delete files here.' : a === 'view' ? ' You can open and download.' : '');
      return;
    }
    var all = findShare(state.all, state.share);
    p.textContent = all && state.users ? whoLine(all) : !state.share ? 'Your shared folder on this device. Peers you allow in Security can open it.' : 'A shared folder on this device.';
    whoBtn.hidden = !state.admin;
    var at = state.share ? '@' + state.share + '/' : '';
    spot.appendChild(ui.infoButton({
      name: shareName(),
      text: ['Open this share as a drive in a WebDAV program, like rclone or your file manager, with the drive address.',
             'Only an admin of this device can open it as a drive.'],
      details: [{ title: 'Drive address', value: location.origin + '/files/dav/' + at },
                { title: 'Folder on disk', value: all ? all.path : 'runtime/files/shared' }]
        .concat(all ? [{ title: 'Groups', value: all.view[0] + ' (view), ' + all.edit[0] + ' (edit)' }] : [])
    }));
  }
  ME.querySelector('.fb-whobtn').addEventListener('click', function(){ openShareById(state.share); });

  // ---- the folder path: the share, then each folder; a long one keeps the
  // share and the folder you're in, and folds the middle into "…" ----
  function renderPath(){
    var parts = cleanPath(state.path).split('/').filter(function(s){ return s.length; });
    var draw = function(fold){
      pathEl.replaceChildren();
      var steps = [{ label: shareName(), target: '' }], acc = '';
      parts.forEach(function(seg){ acc = acc ? acc + '/' + seg : seg; steps.push({ label: seg, target: acc }); });
      var shown = steps;
      if (fold && steps.length > 2) shown = [steps[0], { more: steps.slice(1, -1) }, steps[steps.length - 1]];
      shown.forEach(function(s, i){
        if (i > 0) {
          var sep = document.createElement('span');
          sep.className = 'fb-sep';
          sep.setAttribute('aria-hidden', 'true');
          sep.textContent = '/';
          pathEl.appendChild(sep);
        }
        var el;
        if (s.more) {
          el = document.createElement('button');
          el.type = 'button';
          el.className = 'fb-step';
          el.textContent = '…';
          el.setAttribute('aria-label', 'More folders');
          el.addEventListener('click', function(){
            ui.rowMenu(el, s.more.map(function(m){ return { label: m.label, onClick: function(){ go(m.target); } }; }));
          });
        }
        else if (i === shown.length - 1) {
          el = document.createElement('span');
          el.className = 'fb-here';
          el.setAttribute('aria-current', 'location');
          el.textContent = s.label;
        }
        else {
          el = document.createElement('button');
          el.type = 'button';
          el.className = 'fb-step';
          el.textContent = s.label;
          el.addEventListener('click', function(){ go(s.target); });
        }
        pathEl.appendChild(el);
      });
    };
    draw(false);
    if (pathEl.scrollWidth > pathEl.clientWidth + 1) draw(true);
  }
  window.addEventListener('resize', renderPath);

  // ---- the listing: the kit's table (§X.22) ----
  // Folders and files are different kinds, so each row has its icon: the
  // kit's folder, and a page for a file (the kit has no file icon yet).
  var FILE_IC = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#d8dee6" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><title>File</title><path d="M6 3h8l4 4v14H6Z"/><path d="M14 3v4h4"/></svg>'); // design-ok: an <img> can't take currentColor; the kit's folder.svg stroke
  var table = ui.table(listEl, {
    name: 'files-list',
    icon: function(e){ return e.isdir ? 'folder' : FILE_IC; },
    columns: [
      { id: 'name', label: 'Name' },
      // a folder says so in words, where a file has its size
      { id: 'size', label: 'Size', num: true, width: '120px', text: function(e){ return e.isdir ? 'Folder' : fmtSize(e.size); } },
      // hidden on phones, as before (FILES-30)
      // the kit's words for a time: "Dec 27, 10:02", with the year when it isn't this one
      { id: 'mtime', label: 'Modified', num: true, width: '160px', text: function(e){ return ui.phone.matches || !e.mtime ? '' : ui.when(e.mtime); } }
    ],
    key: 'path',
    rows: [],
    open: function(e){ if (e.isdir) go(e.path); },
    actions: function(e){
      // an admin can share a folder of their own share as a share of its own
      if (e.isdir) return [{ label: 'Download as zip', onClick: function(){ zip(e); } }]
        .concat(state.admin && !state.peer ? [{ label: 'Share this folder…', onClick: function(){ shareSub(e); } }] : []);
      return [{ label: 'Download', onClick: function(){ download(e); } },
              { label: 'Delete', danger: true, onClick: function(){ askDelete(e); } }];
    }
  });

  function save(href, name){
    var a = document.createElement('a');
    a.href = href;
    a.download = name;
    a.hidden = true;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  function download(e){ save(state.peer ? peerUrl(e.path) : base() + 'get_file?path=' + encodeURIComponent(qual(e.path)), e.name); }
  // the archive is built on the sharing machine, then downloaded like any file
  function zip(e){
    save(state.peer ? peerUrl(e.path) + '?zip=1' : base() + 'zip_dir?path=' + encodeURIComponent(qual(e.path)), e.name + '.zip');
    ui.toast('Zipping ' + e.name + '. The download starts when the archive is ready.');
  }

  var waiting = null;
  function go(p){
    var peer = state.peer;
    state.path = cleanPath(p);
    closeDelete();
    renderPath();
    renderHeading();
    countEl.textContent = '';
    listEl.hidden = true;
    state.peerList = false;
    peersEl.hidden = true;
    ME.querySelector('.fb-pathrow').hidden = false;
    if (waiting) waiting.done();
    waiting = ui.loading(waitEl, 'Loading ' + shareName() + '…', { retry: function(){ go(state.path); } });
    listDir(state.path, function(result){
      if (peer !== state.peer) return; // another share was picked while this was in flight
      if (waiting) { waiting.done(); waiting = null; }
      listEl.hidden = false;
      // a refusal comes back as the command's own answer ({status: err}) since
      // each share's groups decide inside the command (files.allow)
      if (result && result.status === 'ok' && result.data && result.data.status === 'err') result = { status: 'err', code: result.data.code, msg: result.data.msg };
      if (!result || result.status !== 'ok'){
        var why = (result && result.msg) || 'Could not list this folder.';
        table.setRows([]);
        // a peer's share that didn't open: nothing to make a folder in, and
        // no "Shared with you" line above "hasn't shared its folder"
        if (peer) mkdirEl.hidden = true;
        if (peer && result.code === 403) ME.querySelector('.fb-ph-p').textContent = '';
        // a peer that answered "no" says so; one that didn't answer is the kit's peer state
        table.state(peer && result.code === 403 ? {
          kind: 'error', text: shareName() + ' hasn’t shared a folder with this device.',
          help: 'Whoever looks after ' + shareName() + ' can share it: in Security there, this device needs the files group.',
          details: [{ title: 'Command', value: 'files.peerdav PROPFIND' }, { title: 'Answer', value: why }, { title: 'Time', value: ui.when(Date.now()) }],
          retry: function(){ go(state.path); }
        } : peer ? {
          kind: 'peer', peer: shareName(), text: 'Can’t open ' + shareName() + '’s share.',
          help: shareName() + ' may be offline or may not have Files.',
          details: [{ title: 'Command', value: 'files.peerdav PROPFIND' }, { title: 'Answer', value: why }, { title: 'Time', value: ui.when(Date.now()) }],
          retry: function(){ go(state.path); }
        } : {
          kind: 'error', text: 'Couldn’t open My share.',
          help: why === 'UNAUTHORIZED' || /UNAUTHORIZED/.test(why) ? 'Your account isn’t in the files group on this device. Ask your Newbound admin.' : why,
          details: [{ title: 'Command', value: 'files.list_dir' }, { title: 'Answer', value: why }, { title: 'Time', value: ui.when(Date.now()) }],
          retry: function(){ go(state.path); }
        });
        return;
      }
      mkdirEl.hidden = false;
      var data = result.data || {};
      var entries = data.entries || [];
      entries.forEach(function(e){ e.path = unq(e.path); });
      state.path = unq(data.path || state.path);
      renderPath();
      renderHeading();
      table.setRows(entries);
      if (!entries.length) table.state({ kind: 'empty', text: 'This folder is empty.',
        help: state.peer ? 'Nothing has been put here yet.' : 'Upload files or make a folder here.' });
      countEl.textContent = entries.length + (entries.length === 1 ? ' item' : ' items');
    });
  }

  // ---- Delete: a type-the-name confirm above the table (bench §5.6) ----
  // A peer's share needs its "files-write" group.
  var delFrom = null;
  function closeDelete(){
    delEl.hidden = true;
    delEl.replaceChildren();
    delFrom = null;
  }
  function askDelete(e){
    closeDelete();
    var peer = state.peer, directory = state.path, share = shareName();
    delFrom = ME.querySelector('[aria-label="More for ' + CSS.escape(e.name) + '"]');
    var q = document.createElement('p');
    q.textContent = 'Delete ' + e.name + ' from ' + share + '? This can’t be undone.';
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'nb-btn danger';
    b.textContent = 'Delete file';
    delEl.append(q, b);
    delEl.hidden = false;
    ui.confirmDelete(b, { name: e.name, label: 'Delete file', onDelete: function(done){
      var gone = function(){
        done();
        closeDelete();
        ui.toast('Deleted ' + e.name + '.');
        if (peer === state.peer) go(directory);
      };
      if (peer) {
        peerAsk('DELETE', e.path).then(function(a){
          if (a.code >= 200 && a.code < 300) gone();
          else done('Could not delete ' + e.name + ': ' + peerWhy(a));
        });
        return;
      }
      $.getJSON(base() + 'delete_path', { path: qual(e.path) }).done(function(r){
        var d = (r && r.data) || {};
        if (!r || r.status !== 'ok' || d.status === 'err'){
          var why = d.msg || (r && r.msg) || 'refused';
          if (why === 'UNAUTHORIZED') why = peer ? 'this peer has not put you in its "files-write" group' : 'not allowed';
          done('Could not delete ' + e.name + ': ' + why);
        }
        else {
          done();
          closeDelete();
          ui.toast('Deleted ' + e.name + '.');
          if (peer === state.peer) go(directory);
        }
      }).fail(function(){
        done('Could not delete ' + e.name + ': ' + (peer ? 'the peer is offline or has not put you in its "files-write" group' : 'request failed'));
      });
    } });
    // Cancel or Escape brings the button back: then the whole confirm goes,
    // and the keyboard goes back to the row's ⋯
    new MutationObserver(function(){
      if (!b.hidden && b.isConnected) { var from = delFrom; closeDelete(); if (from && from.isConnected) from.focus(); }
    }).observe(b, { attributes: true, attributeFilter: ['hidden'] });
  }

  // ---- New folder: a popover with the name rule always shown (§X.11, §X.12) ----
  // A peer's share needs its "files-write" group.
  var RULE = 'No / or \\, and not starting with a dot.';
  mkdirEl.addEventListener('click', function(){
    var peer = state.peer, directory = state.path;
    var body = document.createElement('div');
    var where = document.createElement('p');
    where.className = 'fb-where';
    where.textContent = 'In ' + (directory ? shareName() + ' / ' + directory.split('/').join(' / ') : shareName()) + '.';
    var f = ui.field({ label: 'Folder name', help: RULE, autocomplete: 'off' });
    body.append(where, f);
    var input = f.input, busy = false;
    var create = function(close){
      if (busy) return;
      var name = input.value.trim();
      if (!name) { ui.fieldError(input, 'Type a name for the folder.'); return; }
      if (/[\/\\]/.test(name) || name.charAt(0) === '.'){
        ui.fieldError(input, 'A folder name cannot contain a slash or start with a dot.');
        return;
      }
      busy = true;
      ui.clearFieldError(input);
      if (peer) {
        peerAsk('MKCOL', joinPath(directory, name)).then(function(a){
          busy = false;
          if (a.code === 201) { close(); ui.toast('Created folder ' + name + '.'); if (peer === state.peer) go(directory); }
          else if (a.code === 405) ui.fieldError(input, name + ' already exists');
          else ui.fieldError(input, 'Could not create ' + name + ': ' + peerWhy(a));
        });
        return;
      }
      $.getJSON(base() + 'make_collection', { path: qual(joinPath(directory, name)) }).done(function(r){
        busy = false;
        var d = (r && r.data) || {};
        if (!r || r.status !== 'ok' || d.status === 'err'){
          var why = d.msg || (r && r.msg) || 'refused';
          if (why === 'UNAUTHORIZED') why = peer ? 'this peer has not put you in its "files-write" group' : 'not allowed';
          ui.fieldError(input, 'Could not create ' + name + ': ' + why);
        }
        else if (d.created === false) ui.fieldError(input, name + ' already exists');
        else {
          close();
          ui.toast('Created folder ' + name + '.');
          if (peer === state.peer) go(directory);
        }
      }).fail(function(){
        busy = false;
        ui.fieldError(input, 'Could not create ' + name + ': ' + (peer ? 'the peer is offline or has not put you in its "files-write" group' : 'request failed'));
      });
    };
    var pop = ui.pop(mkdirEl, { title: 'New folder', body: body, foot: [
      { label: 'Cancel', kind: 'quiet' },
      { label: 'Create folder', kind: 'main', onClick: function(close){ create(close); } }
    ] });
    if (!pop) return;
    input.addEventListener('keydown', function(ev){
      if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); create(pop.close); }
    });
    input.focus();
  });

  // ---- Upload: into the open folder of your own share (§X.12: a banner in
  // the page while it runs, what failed stays there until you dismiss it) ----
  async function uploadFile(file, directory){
    var relative = qual(joinPath(directory, file.name));
    var url = '/files/dav/' + relative.split('/').map(encodeURIComponent).join('/');
    var response = await fetch(url, {
      method: 'PUT',
      body: file,
      credentials: 'same-origin',
      headers: { 'Content-Type': file.type || 'application/octet-stream' }
    });
    if (!response.ok){
      var message = await response.text();
      throw new Error(message || ('Upload failed: HTTP ' + response.status));
    }
  }

  var upBanner = null;
  fileEl.addEventListener('change', async function(){
    var files = Array.prototype.slice.call(fileEl.files || []);
    if (!files.length || state.peer || !mayUpload) return;
    var directory = state.path;
    var errors = [];
    var uploaded = 0;
    state.uploading = true;
    renderHeader();
    if (upBanner) upBanner.close();
    upBanner = ui.banner(bannersEl, { text: '' });
    try {
      for (var i = 0; i < files.length; i++){
        var file = files[i];
        upBanner.set('Uploading ' + (i + 1) + ' of ' + files.length + ' · ' + file.name, 'run');
        try {
          await uploadFile(file, directory);
          uploaded++;
        }
        catch (err) {
          errors.push(file.name + ': ' + err.message);
        }
      }
    }
    finally {
      state.uploading = false;
      fileEl.value = '';
      renderHeader();
    }
    if (errors.length){
      var b = upBanner;
      b.set(uploaded + ' of ' + files.length + ' uploaded. ' + errors.join(' | '), 'bad');
      b.actions([{ label: 'Dismiss', kind: 'quiet', onClick: function(){ b.close(); if (upBanner === b) upBanner = null; } }]);
    }
    else {
      upBanner.close();
      upBanner = null;
      ui.toast('Uploaded ' + uploaded + (uploaded === 1 ? ' file.' : ' files.'));
    }
    if (!state.peer && state.path === directory) go(directory);
  });


  // ---- Sharing (step 2): several shares, each with who can open it ----
  // A share is a folder and its two Security groups: files_<id> (Can view) and
  // files_<id>_edit (Can edit, which includes view); My share keeps files and
  // files-write. Who is in them is set here, on the people's and devices' own
  // records in Security (security.setuser), so Security shows the same groups.
  // Only an admin of this device shares folders (share_get, share_save,
  // share_remove, folders and Security's users are admin only).
  function getJSON(url, data){
    return new Promise(function(ok){
      $.getJSON(url, data || {}).done(function(r){ ok(r); }).fail(function(x){ ok({ status: 'err', msg: (x && x.responseText) || 'No answer' }); });
    });
  }
  function okData(r){ return r && r.status === 'ok' && r.data && r.data.status !== 'err' ? r.data : null; }
  function why(r){ var d = r && r.data; return (d && d.msg) || (r && r.msg) || 'refused'; }
  var WORDS = { view: 'Can view', edit: 'Can edit' };
  var SYSTEM_GROUPS = ['admin', 'anonymous', 'update', 'status', 'files', 'files-write'];
  function andList(n){ return n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1]; }
  function isDevice(id){ return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id); }

  // Everything the drawer needs: the shares with their groups, the people and
  // devices on this device, and the groups people made
  function loadAll(){
    return Promise.all([getJSON('/files/share_get'), getJSON('../security/users'), getJSON('../security/groups')]).then(function(rs){
      var s = okData(rs[0]);
      state.all = s ? s.shares : [];
      var u = rs[1] && rs[1].status === 'ok' ? rs[1].data : null;
      state.users = [];
      if (u && typeof u === 'object') Object.keys(u).forEach(function(id){
        var x = u[id] || {};
        if (id === 'anonymous') return;
        var groups = Array.isArray(x.groups) ? x.groups : [];
        var peer = state.peers.filter(function(p){ return p.id === id; })[0];
        state.users.push({ id: id, name: (peer && peer.name) || x.displayname || id, groups: groups,
          kind: isDevice(id) ? 'peer' : 'person', online: peer ? !!peer.connected : true, admin: groups.indexOf('admin') > -1, rec: x });
      });
      state.users.sort(function(a, b){ return a.name.localeCompare(b.name); });
      var g = rs[2] && rs[2].status === 'ok' && Array.isArray(rs[2].data) ? rs[2].data : [];
      state.groups = g.filter(function(x){ return SYSTEM_GROUPS.indexOf(x) < 0 && !/^files_/.test(x); }).sort();
    });
  }
  // Who can open a share: people and devices in its own groups, and groups added to it
  function whoOf(s){
    var ownV = s.view[0], ownE = s.edit[0], who = [];
    state.users.forEach(function(u){
      if (u.admin) return;
      var a = u.groups.indexOf(ownE) > -1 ? 'edit' : u.groups.indexOf(ownV) > -1 ? 'view' : null;
      if (a) who.push({ id: u.id, kind: u.kind, name: u.name, a: a });
    });
    s.edit.slice(1).forEach(function(g){ who.push({ id: 'g:' + g, kind: 'group', name: g, a: 'edit' }); });
    s.view.slice(1).forEach(function(g){ if (s.edit.indexOf(g) < 0) who.push({ id: 'g:' + g, kind: 'group', name: g, a: 'view' }); });
    return who;
  }
  function whoLine(s){
    var w = whoOf(s);
    if (!w.length) return 'Only admins of this device can open it.';
    var n = w.map(function(x){ return x.name; });
    return 'Shared with ' + (n.length > 3 ? n.slice(0, 3).join(', ') + ' and ' + (n.length - 3) + ' more' : andList(n)) + '.';
  }

  // Put a person's or device's own groups for one share right, in Security
  function setAccess(u, ownV, ownE, a){
    var groups = u.groups.filter(function(g){ return g !== ownV && g !== ownE; });
    if (a === 'view') groups.push(ownV);
    if (a === 'edit') groups.push(ownE);
    if (groups.join(',') === u.groups.join(',')) return Promise.resolve(null);
    return getJSON('../security/setuser', { id: u.id, displayname: u.rec.displayname || u.name, password: '',
      groups: JSON.stringify(groups), keepalive: 'null', address: 'null', port: 'null' }).then(function(r){
      if (!r || r.status !== 'ok') return u.name + ': ' + why(r);
      u.groups = groups;
      return null;
    });
  }

  var shareDrawer = null;
  // The share drawer: a new share (s null; pre: {path, name}) or one that exists
  function openShare(s, pre){
    if (shareDrawer) shareDrawer.close();
    var isNew = !s, mine = s && s.builtin;
    var draft = { id: s ? s.id : '', name: s ? s.name : (pre && pre.name) || '', path: s ? s.path : (pre && pre.path) || '', who: s ? whoOf(s) : [] };
    var start = JSON.stringify(draft.who);
    var body = document.createElement('div');
    var folder = ui.field({ label: 'Folder', value: draft.path, placeholder: 'No folder picked',
      help: 'Everything inside is shared, folders too. Links that lead out of it are never followed.',
      info: { text: 'The folder on this device that gets shared. Files never reaches outside it.', details: draft.path ? [{ title: 'Folder on disk', value: draft.path }] : [] } });
    folder.input.readOnly = true;
    folder.input.classList.add('fb-mono');
    var row = document.createElement('div'); row.className = 'fb-inrow';
    folder.insertBefore(row, folder.input); row.appendChild(folder.input);
    var pickBtn = document.createElement('button'); pickBtn.type = 'button'; pickBtn.className = 'nb-btn secondary';
    pickBtn.textContent = draft.path ? 'Change' : 'Pick';
    if (!mine) row.appendChild(pickBtn);
    var name = ui.field({ label: 'Name', value: draft.name, help: 'Peers see this name, never the folder on disk.', autocomplete: 'off' });
    if (mine) name.input.disabled = true;
    var whoF = document.createElement('div'); whoF.className = 'nb-field';
    var lab = document.createElement('div'); lab.className = 'nb-lrow';
    lab.innerHTML = '<span class="nb-label">Who can open it</span>';
    lab.appendChild(ui.infoButton({ name: 'Who can open it',
      text: ['Each one opens this folder from Files on their own device. A peer is a whole device: anyone signed in to it as an admin gets the same access.', 'Admins of this device can always open it.'],
      details: s ? [{ title: 'View group', value: s.view[0] }, { title: 'Edit group', value: s.edit[0] }] : [] }));
    var list = document.createElement('ul'); list.className = 'fb-who';
    var add = document.createElement('select'); add.className = 'nb-input fb-add'; add.setAttribute('aria-label', 'Add someone');
    var warn = document.createElement('p'); warn.className = 'nb-help fb-warn';
    var note = document.createElement('p'); note.className = 'nb-help';
    note.textContent = 'When you save, it applies at once on this device and in Security. Nobody gets a message: tell them yourself.';
    whoF.append(lab, list, add, warn, note);
    var pickBox = document.createElement('div'); pickBox.className = 'fb-pickbox'; pickBox.hidden = true;
    body.append(folder, pickBox, name, whoF);

    function drawWho(){
      list.replaceChildren();
      if (!draft.who.length) {
        var none = document.createElement('li'); none.className = 'nb-help fb-none-who';
        none.textContent = 'Nobody yet. Only admins of this device can open it.';
        list.appendChild(none);
      }
      draft.who.forEach(function(w, i){
        var li = document.createElement('li'); li.className = 'nb-setrow';
        var t = document.createElement('span'); t.className = 'nb-setrow-t';
        t.textContent = w.name;
        var k = document.createElement('small');
        k.textContent = w.kind === 'peer' ? 'device' : w.kind === 'group' ? 'group' : 'signs in here';
        t.appendChild(k);
        var sel = document.createElement('select'); sel.className = 'nb-input'; sel.setAttribute('aria-label', 'Access for ' + w.name);
        ['view', 'edit'].forEach(function(a){ var o = document.createElement('option'); o.value = a; o.textContent = WORDS[a]; if (w.a === a) o.selected = true; sel.appendChild(o); });
        sel.addEventListener('change', function(){ w.a = sel.value; drawWho(); });
        var x = document.createElement('button'); x.type = 'button'; x.className = 'nb-ib'; x.setAttribute('aria-label', 'Remove ' + w.name);
        x.innerHTML = '<img src="../app/asset/app/icons/ui/dark/close.svg" alt="">';
        x.addEventListener('click', function(){ draft.who.splice(i, 1); drawWho(); });
        li.append(t, sel, x);
        list.appendChild(li);
      });
      var taken = draft.who.map(function(w){ return w.id; });
      add.replaceChildren();
      var first = document.createElement('option'); first.value = ''; first.textContent = 'Add a peer, person or group…'; add.appendChild(first);
      [['Peers', state.users.filter(function(u){ return u.kind === 'peer' && !u.admin; })],
       ['People who sign in here', state.users.filter(function(u){ return u.kind === 'person' && !u.admin; })],
       ['Groups', state.groups.map(function(g){ return { id: 'g:' + g, name: g, kind: 'group' }; })]].forEach(function(grp){
        var og = document.createElement('optgroup'); og.label = grp[0];
        grp[1].filter(function(x){ return taken.indexOf(x.id) < 0; }).forEach(function(x){
          var o = document.createElement('option'); o.value = x.id; o.textContent = x.name + (x.kind === 'peer' && !x.online ? ' (offline)' : ''); og.appendChild(o);
        });
        if (og.children.length) add.appendChild(og);
      });
      var editors = draft.who.filter(function(w){ return w.a === 'edit'; }).map(function(w){ return w.name; });
      warn.hidden = !editors.length;
      warn.textContent = editors.length ? '⚠ ' + andList(editors) + (editors.length > 1 ? ' can' : ' can') + ' also delete anything in ' + (name.input.value.trim() || 'this folder') + '.' : '';
    }
    add.addEventListener('change', function(){
      var id = add.value; if (!id) return;
      var u = state.users.filter(function(x){ return x.id === id; })[0];
      draft.who.push(u ? { id: u.id, kind: u.kind, name: u.name, a: 'view' } : { id: id, kind: 'group', name: id.slice(2), a: 'view' });
      drawWho();
    });
    name.input.addEventListener('input', drawWho);
    pickBtn.addEventListener('click', function(){
      if (!pickBox.hidden) return;
      pickFolder(pickBox, folder.input.value, function(p, n){
        folder.input.value = p; pickBtn.textContent = 'Change'; ui.clearFieldError(folder.input);
        if (!name.input.value.trim()) name.input.value = n;
        drawWho();
      });
    });
    drawWho();

    function save(close){
      var nm = mine ? 'My share' : name.input.value.trim(), path = mine ? '' : folder.input.value.trim();
      if (!mine && !path) { ui.fieldError(folder.input, 'Pick the folder to share.'); return; }
      if (!nm) { ui.fieldError(name.input, 'Give the share a name.'); return; }
      var gv = draft.who.filter(function(w){ return w.kind === 'group' && w.a === 'view'; }).map(function(w){ return w.name; });
      var ge = draft.who.filter(function(w){ return w.kind === 'group' && w.a === 'edit'; }).map(function(w){ return w.name; });
      getJSON('/files/share_save', { id: mine ? '' : draft.id, name: nm, path: mine ? '' : path, view: JSON.stringify(gv), edit: JSON.stringify(ge) }).then(function(r){
        var d = okData(r);
        if (!d) { ui.fieldError(mine ? name.input : folder.input, 'Could not save: ' + why(r)); return; }
        var ownV = d.view[0], ownE = d.edit[0];
        var want = {}; draft.who.forEach(function(w){ if (w.kind !== 'group') want[w.id] = w.a; });
        return Promise.all(state.users.filter(function(u){ return !u.admin; }).map(function(u){ return setAccess(u, ownV, ownE, want[u.id] || null); })).then(function(errs){
          errs = errs.filter(Boolean);
          close();
          var n = draft.who.map(function(w){ return w.name; });
          ui.toast(errs.length ? 'Saved ' + d.name + ', but Security refused: ' + errs.join('; ')
            : n.length ? d.name + ' is shared with ' + andList(n) + '.' : 'Saved. Nobody else can open ' + d.name + ' yet.');
          loadMine().then(function(){ if (isNew) pick('s:' + d.id); else { renderHeading(); } });
        });
      });
    }
    // Stop sharing: the share leaves the list at once and its groups come off
    // everyone who had them; the folder stays. You type the name (Alex, Dec 30).
    if (!isNew && !mine) {
      var stop = document.createElement('div'); stop.className = 'fb-stop';
      var sb = document.createElement('button'); sb.type = 'button'; sb.className = 'nb-btn danger'; sb.textContent = 'Stop sharing';
      var sh = document.createElement('p'); sh.className = 'nb-help'; sh.textContent = 'Takes it off this list. The folder isn’t deleted.';
      stop.append(sb, sh);
      body.appendChild(stop);
      sb.addEventListener('click', function(){
        sb.hidden = true; sh.hidden = true;
        var box = document.createElement('div'); box.className = 'nb-cdel';
        var names = draft.who.map(function(w){ return w.name; });
        var p = document.createElement('p');
        p.textContent = (names.length ? andList(names) + ' can’t open it from now on.' : 'Nobody else can open it now anyway.') + ' The folder and its files stay on this device. Copies they already downloaded stay with them.';
        var l = document.createElement('label'); l.className = 'nb-cdel-l'; l.htmlFor = 'fb-stopname';
        l.textContent = 'Type “' + s.name + '” to stop sharing it.';
        var rowx = document.createElement('div'); rowx.className = 'nb-cdel-row';
        var inp = document.createElement('input'); inp.className = 'nb-input'; inp.id = 'fb-stopname'; inp.autocomplete = 'off'; inp.spellcheck = false;
        var go2 = document.createElement('button'); go2.type = 'button'; go2.className = 'nb-btn danger'; go2.textContent = 'Stop sharing'; go2.disabled = true;
        var no = document.createElement('button'); no.type = 'button'; no.className = 'nb-btn quiet'; no.textContent = 'Cancel';
        var e = document.createElement('p'); e.className = 'nb-cdel-err'; e.hidden = true;
        rowx.append(inp, go2, no);
        box.append(p, l, rowx, e);
        stop.appendChild(box);
        inp.addEventListener('input', function(){ go2.disabled = inp.value !== s.name; });
        var cancel = function(){ box.remove(); sb.hidden = false; sh.hidden = false; sb.focus(); };
        no.addEventListener('click', cancel);
        inp.addEventListener('keydown', function(ev){ if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); cancel(); } else if (ev.key === 'Enter' && !go2.disabled) go2.click(); });
        go2.addEventListener('click', function(){
          go2.disabled = true;
          getJSON('/files/share_remove', { id: s.id }).then(function(r){
            var d = okData(r);
            if (!d) { e.hidden = false; e.textContent = 'Could not stop sharing: ' + why(r); go2.disabled = false; return; }
            return Promise.all(state.users.filter(function(u){ return !u.admin; }).map(function(u){ return setAccess(u, d.view[0], d.edit[0], null); })).then(function(){
              shareDrawer && shareDrawer.close();
              ui.toast('Stopped sharing ' + s.name + '. The folder stays on this device.');
              loadMine().then(function(){ if (!state.peer && state.share === s.id) pick('s:'); });
            });
          });
        });
        inp.focus();
      });
    }
    shareDrawer = ui.drawer({ title: isNew ? 'Share a folder' : 'Share ' + draft.name, body: body,
      foot: [{ label: 'Cancel' }, { label: isNew ? 'Share folder' : 'Save', kind: 'main', onClick: save }],
      onClose: function(){ shareDrawer = null; } });
  }
  function openShareById(id, pre){
    loadAll().then(function(){
      var s = state.all.filter(function(x){ return x.id === id; })[0];
      openShare(id === null ? null : s || null, pre);
    });
  }

  // The folder picker, in place in the share drawer under the Folder field (the
  // kit has one popover or drawer at a time, so a flow inside a drawer opens in
  // place): the folders of one folder, each one you can share or why not
  // (files.folders, files.folder_check)
  function pickFolder(box, from, done, cancel){
    box.replaceChildren();
    box.hidden = false;
    var head = document.createElement('p'); head.className = 'nb-label'; head.textContent = 'Pick a folder';
    var places = document.createElement('div'); places.className = 'fb-places';
    var crumbs = document.createElement('p'); crumbs.className = 'fb-where fb-mono';
    var listEl2 = document.createElement('ul'); listEl2.className = 'nb-side-rows fb-pick';
    var why2 = document.createElement('p'); why2.className = 'nb-help';
    var acts = document.createElement('div'); acts.className = 'fb-pickacts';
    var no = document.createElement('button'); no.type = 'button'; no.className = 'nb-btn quiet'; no.textContent = 'Cancel';
    var use = document.createElement('button'); use.type = 'button'; use.className = 'nb-btn secondary'; use.textContent = 'Use this folder';
    acts.append(no, use);
    box.append(head, places, crumbs, listEl2, why2, acts);
    var here = null;
    var close = function(){ box.hidden = true; box.replaceChildren(); };
    no.addEventListener('click', function(){ close(); cancel && cancel(); });
    use.addEventListener('click', function(){ if (here && here.check.ok) { close(); done(here.path, here.check.name); } });
    function open(p){
      getJSON('/files/folders', { path: p || '' }).then(function(r){
        var d = okData(r);
        if (!d) { why2.textContent = why(r); return; }
        here = d;
        crumbs.textContent = d.path;
        places.replaceChildren();
        (d.parent ? [{ name: '‹ Up', path: d.parent }] : []).concat(d.places).forEach(function(pl){
          var b = document.createElement('button'); b.type = 'button'; b.className = 'nb-btn quiet'; b.textContent = pl.name;
          b.addEventListener('click', function(){ open(pl.path); });
          places.appendChild(b);
        });
        listEl2.replaceChildren();
        d.folders.forEach(function(f){
          var li = document.createElement('li'); li.className = 'nb-row';
          var b = document.createElement('button'); b.type = 'button'; b.className = 'nb-row-b';
          b.innerHTML = '<img src="../app/asset/app/icons/ui/dark/folder.svg" alt=""><span class="nb-row-t"></span>';
          b.querySelector('.nb-row-t').textContent = f.name;
          if (!f.ok) { var m = document.createElement('span'); m.className = 'nb-row-m'; m.textContent = f.why; b.appendChild(m); li.classList.add('fb-no'); }
          b.addEventListener('click', function(){ open(f.path); });
          li.appendChild(b);
          listEl2.appendChild(li);
        });
        if (!d.folders.length) { var li = document.createElement('li'); li.className = 'nb-help'; li.textContent = 'No folders inside.'; listEl2.appendChild(li); }
        why2.textContent = d.check.ok ? '' : d.check.why;
        use.disabled = !d.check.ok;
      });
    }
    open(from);
  }

  // ⚙ Files settings: every share on this device, who can open it, and Share a folder
  var setDrawer = null;
  function openSettings(){
    if (setDrawer) { setDrawer.close(); return; }
    var body = document.createElement('div');
    if (!state.admin) {
      var p0 = document.createElement('p'); p0.textContent = 'Only an admin of this device can share folders.';
      body.appendChild(p0);
      // This app (DESIGN.md §X.12, v1.17) ends the drawer, as in every app; an older kit has none
      if (ui.thisApp) ui.thisApp(body, { id: 'files' });
      setDrawer = ui.drawer({ title: 'Files settings', body: body, onClose: function(){ setDrawer = null; } });
      return;
    }
    loadAll().then(function(){
      var f = document.createElement('div'); f.className = 'nb-field';
      f.innerHTML = '<div class="nb-lrow"><span class="nb-label">Sharing</span></div><p class="nb-help">Folders on this device that peers and people can open.</p>';
      var ul = document.createElement('ul'); ul.className = 'fb-who';
      state.all.forEach(function(s){
        var li = document.createElement('li'); li.className = 'nb-setrow';
        var t = document.createElement('span'); t.className = 'nb-setrow-t'; t.textContent = s.name;
        var k = document.createElement('small'); k.textContent = s.missing ? 'the folder is missing' : whoLine(s); t.appendChild(k);
        var b = document.createElement('button'); b.type = 'button'; b.className = 'nb-btn quiet'; b.textContent = 'Edit';
        b.setAttribute('aria-label', 'Edit ' + s.name);
        b.addEventListener('click', function(){ setDrawer && setDrawer.close(); openShare(s); });
        li.append(t, b); ul.appendChild(li);
      });
      var nb = document.createElement('button'); nb.type = 'button'; nb.className = 'nb-btn secondary fb-add';
      nb.textContent = 'Share a folder';
      nb.addEventListener('click', function(){ setDrawer && setDrawer.close(); openShare(null); });
      f.append(ul, nb);
      body.appendChild(f);
      // This app (DESIGN.md §X.12, v1.17) ends the drawer, as in every app; an older kit has none
      if (ui.thisApp) ui.thisApp(body, { id: 'files' });
      setDrawer = ui.drawer({ title: 'Files settings', body: body, onClose: function(){ setDrawer = null; } });
    });
  }
  hdrEl.addEventListener('nb-header-settings', openSettings);

  // A peer with several shares: the list of them, each with what you can do
  var peersEl = ME.querySelector('.fb-peers');
  var peerTable = ui.table(peersEl, {
    name: 'files-peer-shares',
    icon: function(){ return 'folder'; },
    columns: [{ id: 'name', label: 'Name' },
              { id: 'access', label: 'You can', width: '160px', pill: function(s){ return { dot: s.access === 'edit' ? 'ok' : 'off', text: WORDS[s.access] || 'Open' }; } }],
    key: 'id', rows: [],
    open: function(s){ state.share = s.id; state.peerList = false; renderHeader(); go(''); }
  });
  function showPeerList(){
    state.peerList = true; state.path = '';
    if (waiting) { waiting.done(); waiting = null; }
    renderHeader(); renderHeading(); renderPath();
    listEl.hidden = true; ME.querySelector('.fb-pathrow').hidden = true; peersEl.hidden = false;
    countEl.textContent = '';
    peerTable.setRows(state.peerShares || []);
    if (!(state.peerShares || []).length) peerTable.state({ kind: 'empty', text: peerName() + ' hasn’t shared a folder with this device.',
      help: 'Whoever looks after ' + peerName() + ' can share one with you in Files there.' });
  }
  // a peer row: ask it which shares it opens to this device
  function openPeer(uuid){
    state.peer = uuid; state.share = ''; state.peerShares = null; state.peerList = false;
    renderHeader();
    getJSON('/files/peer_shares', { peer: uuid }).then(function(r){
      if (state.peer !== uuid) return;
      var d = okData(r);
      if (!d) { state.peerShares = [{ id: '', name: peerName(), access: 'unknown' }]; go(''); return; }
      state.peerShares = d.shares;
      if (d.shares.length === 1) { state.share = d.shares[0].id; go(''); }
      else showPeerList();
    });
  }
  // the shares this device's page shows: My share and the others you may open
  function loadMine(){
    return getJSON('/files/shares').then(function(r){
      var d = okData(r);
      state.mine = d ? d.shares : [{ id: '', name: 'My share', access: 'view' }];
      drawn = null;
      renderPeers();
      if (state.admin) return loadAll().then(function(){ renderHeading(); });
    });
  }

  function shareSub(e){
    loadAll().then(function(){
      var s = findShare(state.all, state.share);
      if (s) openShare(null, { path: s.path.replace(/[\\/]+$/, '') + '/' + e.path, name: e.name });
    });
  }

  // ---- ? opens Files' help on the right (#help), like Applications: the
  // guide will show there, inside Newbound and offline (§X.13) ----
  var helpDrawer = null;
  function openHelp(){
    if (helpDrawer) return;
    var body = document.createElement('p');
    body.textContent = 'Product and technical documentation will show here. It’s a work in progress.';
    var d = ui.drawer({ title: 'Files help', body: body, from: ME.querySelector('.nb-hdr a[aria-label="Help"]'), onClose: function(){
      if (helpDrawer === d) helpDrawer = null;
      if (location.hash == '#help') history.replaceState(null, '', location.pathname + location.search);
    } });
    if (!d) return;
    helpDrawer = d;
    if (location.hash != '#help') history.replaceState(null, '', location.pathname + location.search + '#help');
  }
  ME.addEventListener('click', function(e){
    var h = e.target.closest && e.target.closest('.nb-hdr a[aria-label="Help"]');
    if (!h) return;
    e.preventDefault();
    if (helpDrawer) helpDrawer.close(); else openHelp();
  });
  ui.route(function(a){
    if (a.help) openHelp();
    else if (helpDrawer) helpDrawer.close();
  });
  // After the connection bar's "Back online." (§X.19) the folder loads again.
  document.addEventListener('nb-refresh', function(){ loadPeers(); go(state.path); });

  renderPeers();
  renderHeader();
  loadPeers();
  loadMine();
  setInterval(loadPeers, 15000);
  go('');
};
