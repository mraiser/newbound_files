# How Files works

Files is one library, `files`, compiled to its own crate. Every command works on one folder, `runtime/files/shared`, relative to the Newbound working directory, and every path goes through `resolve_path` first. The page at `/files/` calls the commands directly for **My share** and through this device's `peerdav` (`/files/peerdav/<uuid>/<path>`) for a peer. Two commands speak WebDAV over HTTP: `dav` for the local share and `peerdav` for a peer's share. `peerdav` turns each WebDAV request into peer calls, so the mount client only ever talks to its own device.

Core commands used here are in [peer.md](https://github.com/mraiser/newbound/blob/master/docs/reference/peer.md) and [security.md](https://github.com/mraiser/newbound/blob/master/docs/reference/security.md).

## Parts

All commands live in the `files` control (`files.files`). The library and the control have readers `["anonymous"]`, so the page loads for anyone. Each command has its own readers.

| Command | Readers | Does |
|---|---|---|
| `list_dir(path)` | view | `{path, count, entries: [{name, path, isdir, size, mtime}]}`, folders first, each sorted by name. `mtime` is in milliseconds |
| `get_file(path)` | view | Returns the file (return type `File`). Panics with `403`, `404` or `405` text for a bad path, a missing file or a folder |
| `zip_dir(path)` | view | Zips one folder (empty path: the whole share) into `runtime/files/zips` and returns it as a `File` |
| `propfind(path, href_prefix, depth, request_xml)` | view | WebDAV PROPFIND XML, Depth `0` or `1`. Properties: `displayname`, `resourcetype`, `getcontentlength`, `getlastmodified`, `getcontenttype`. Others get a 404 propstat |
| `put_file(path, content)` | edit | Writes one file. `content` is bytes, a string, or `{stream, size}` for a peer stream. Creates missing parents. Returns `{path, size, created}` |
| `make_collection(path)` | edit | Creates a folder and missing parents. Returns `{path, created}`; `created` is `false` if it existed |
| `delete_path(path)` | edit | Deletes a file or an empty folder. Never recurses, never the share root |
| `dav_tree(operation, source, destination, overwrite)` | edit | Recursive `DELETE`, and `COPY` / `MOVE` with `Overwrite` `T` or `F`, inside one share |
| `dav(nn_method, nn_path, nn_headers, nn_body)` | admin only | WebDAV adapter for `/files/dav/<path>` |
| `peerdav(nn_method, nn_path, nn_headers, nn_body, nn_params)` | admin only | WebDAV adapter for `/files/peerdav/<uuid>/<path>`; the page's way to a peer too. GET `?zip=1` on a folder sends it as one zip |
| `send_file(path, zip)` | view | Streams a file, or a folder as a zip, back to the peer that asked; `peerdav` GET calls it on the peer |
| `resolve_path(path)` | admin only | The containment check: which share, and where in it. Reads, writes and deletes nothing |
| `allow(path, write)` | admin only | The gate every command above passes: `resolve_path`, then the caller's groups against the share's view or edit groups |
| `shares()` | anyone | The shares the caller may open, `{shares: [{id, name, access}]}`; a peer asks it through `peer_shares` |
| `share_get()` | admin only | Every share with its folder and its view and edit groups |
| `share_save(id, name, path, view, edit)` | admin only | Makes or changes a share in `runtime/files/shares.json` |
| `share_remove(id)` | admin only | Stops sharing a folder; answers its groups so the page takes them off people |
| `folders(path)` | admin only | The folder picker: a folder's folders, each with whether it may be shared |
| `folder_check(path)` | admin only | Whether a folder may be shared, and why not |
| `peer_shares(peer)` | admin only | A peer's `shares()` over the peer link |

"view" and "edit" mean: open to anyone (`readers: anonymous`), and the command asks `allow` itself, with the share's own groups. Admins pass, and everyone passes when Security is turned off, as in core's own check.

The page also uses `peer.peers` (admin only) for the list of shares, and Newbound's kit for everything you see: `app:header` for the header, and `app:ui` for the side list, the table, the states, the popover, the delete confirm, toasts and the banner.

## Paths

`resolve_path` decides what a path may name. Every command calls it, through `allow`, for sources and for `COPY` / `MOVE` destinations.

A path that starts with `@<id>` is in that share: `@photos/2024/a.jpg`. Any other path is in **My share**, as before, so older peers and existing drive addresses keep working. A share's id is lowercase letters, digits and `_`, made from its name; its groups are `files_<id>` (view) and `files_<id>_edit` (edit). **My share**'s are `files` and `files-write`. Groups added to a share (like `family`) are saved with it.

1. Find the share. For **My share**, create `runtime/files/shared` if it's missing; a share's own folder is never created, and a missing one is an error. Canonicalize the root.
2. Turn `\` into `/`. An empty path or `.` is the share root.
3. Refuse control characters (including NUL), a leading `/`, a leading `./` and `//` anywhere.
4. Split into components. Anything other than a normal name (`..`, a root, a Windows prefix) is refused. On Windows, also refuse device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1` to `COM9`, `LPT1` to `LPT9`, with any extension), names ending in a dot or space, and `< > : " | ? *`.
5. Check every existing component with `symlink_metadata`. A symbolic link anywhere is refused.
6. Return `{status, path, relative, qualified, share, share_name, view, edit, root, exists, isdir}`. `relative` is the path inside the share (the root checks use it); `qualified` is the path as callers address it (`@photos/2024`), which every answer hands back. Both use `/` on every OS.

The core refuses any URL whose decoded path has a `..` component with `400 Bad request` before Files runs (`path_is_safe` in `app.service.init`).

`dav_tree` also checks the whole source tree, and the destination tree when it replaces one, and refuses if either contains a link. `zip_dir` runs `zip -qry`, where `-y` stores a link as a link. `list_dir` doesn't filter links: a link inside the share is listed, but opening it is refused.

## The page

- Your shares call `list_dir` over HTTP (`/files/list_dir?path=`, `@<id>/…` for a share other than **My share**); a refusal comes back as the command's own `{status: err, code: 403}`. A peer's share sends `PROPFIND` (Depth 1) to `/files/peerdav/<uuid>/<path>` and reads the answer into the same entries (folders first, then files, by name). A `403` shows "<peer> hasn't shared a folder with this device."; no answer shows the kit's peer state.
- The list of shares is `peer.peers`, sorted with connected peers first, then by name, and reloaded every 15 s. It is drawn again only when a peer changed, and the keyboard stays on its row. Offline peers are `aria-disabled` and don't open.
- **Download** and **Download as zip** in a row's ⋯ menu save `/files/get_file?path=` and `/files/zip_dir?path=` for **My share**, and `/files/peerdav/<uuid>/<path>` (with `?zip=1` for a folder) for a peer, with a `download` attribute (`<name>` and `<name>.zip`). **New folder** and **Delete** on a peer's share send `MKCOL` and `DELETE` there.
- **Upload** (the header's page action) sends each file, one after the other, as `PUT /files/dav/<folder>/<name>`. So it goes through `dav`, which is admin only. The input is ignored while a peer is open, and the button is hidden (`setAction(null)`). It is hidden too for anyone `dav` would refuse: the header starts with no page action, and the page adds **Upload** (`setAction`) once `security.current_user` names an admin. With nobody signed in, it asks `app.settings` (which answers only an admin, or anyone when Security is turned off) and adds **Upload** when Security is off, since everyone may then. So it never shows and then goes. `dav` still checks every file. While files go up the button says "Uploading…" (`setBusy`) and a press does nothing; it never looks disabled.
- **New folder** opens a popover with the name rule under the field, refuses `/`, `\` and a leading `.` in the page, then calls `make_collection`. "Already exists" and refusals show on the field.
- **Delete** in a file's ⋯ menu opens a type-the-name confirm above the table, then calls `delete_path`. Folders have no **Delete**.
- After every change, the page lists the folder again. What worked is a toast; what failed stays where you were: on the field, in the confirm, or in the upload banner.
- Under 760 px, the CSS shows one pane at a time. `.open` on `.fb` switches to the listing, and **Files** in the header (`nb-header-title`) removes it.
- `?` opens "Files help" on the right (`#help`). Show details puts an ⓘ by **My share** with the drive address and the folder on disk.

## Peer access

A peer's request runs on the sharing device under that peer's user record, with the groups the sharing device gave it. An empty `readers` list means admins only.

There are two paths to a peer:

1. **Direct calls.** `peerdav` calls the peer's `files.propfind`, `files.put_file`, `files.make_collection` and `files.dav_tree` with `peer.service.exec`. The peer checks `files` or `files-write`.
2. **HTTP over the peer link.** Only for a peer on an older Files, which has no `send_file`: `peerdav` GET then asks the peer's `peer.local` for `/files/get_file` or `/files/zip_dir`. `peer.local` has empty readers, so the peer accepts it only from a device in its `admin` group. With today's Files on both sides, Files never calls `peer.local`.

So today a peer with only `files` can mount your share and list it, but can't download through the mount or browse it in the page.

## Uploading a file

Upload from the page or a mount of the local share:

1. The listener reads the whole body into memory, up to 64 MiB (`MAX_RAW_BODY`). Above that it answers `413` with "Request body exceeds the 64 MiB limit".
2. `dav` refuses the root (`409`) and a folder (`405`), then calls `put_file`.
3. `put_file` creates missing parents and writes `.nbupload-<pid>-<nanos>` beside the target.
4. It renames the temporary file onto the target. Any failure deletes the temporary file, so the old file stays.
5. `dav` answers `201` for a new file, `204` for a replaced one.

Upload through `peerdav`:

1. `peerdav` runs a Depth 0 PROPFIND on the peer for the target (`405` if it's a folder) and for its parent (`409` if missing).
2. It opens a peer stream with `peer.service.new_stream` and writes the body into it in 16,000-byte pieces on its own thread.
3. It calls the peer's `files.put_file` with `content: {stream, size}`. The peer joins the stream as the calling peer (the session core names in `nn_sessionid`, looked up on the peer), reads exactly `size` bytes, and stops after 30 s without data (3,000 empty reads 10 ms apart).
4. A short stream is refused with `400`, and the target is left as it was. An empty body is sent inline as `""`.

## Downloading a folder as a zip

1. `zip_dir` resolves the path and refuses a file (`405`) or a missing folder (`404`).
2. It deletes archives in `runtime/files/zips` older than one hour.
3. A named folder is archived from its parent, so the zip has one top-level folder. The share root is archived as its contents.
4. Linux, macOS and Raspberry Pi run `zip -qry <dest> <target>`. Windows runs `%SystemRoot%\System32\tar.exe -a -c -f <dest>` by full path. Both are argv calls, no shell.
5. The archive is returned as a `File`. For a peer, the sharing device builds it and `peer.local` streams it back.

## WebDAV

`dav` and `peerdav` declare `nn_method`, so `app.service.init` routes every HTTP method under `/files/dav` and `/files/peerdav` to them. A denied request gets `401` with `WWW-Authenticate: Basic` when `basicauth=true` and nobody is signed in (or the credentials are wrong). Otherwise it gets `403`.

Both adapters:

- Answer `OPTIONS` with `DAV: 1` and `Allow: OPTIONS, PROPFIND, GET, HEAD, PUT, MKCOL, DELETE, COPY, MOVE`. Any other method, `LOCK` and `UNLOCK` included, gets `405`.
- Accept only `Depth: 0` or `1` on PROPFIND. A missing `Depth` means infinity and gets `501`.
- Take `Destination` as an absolute path or a same-host `http`/`https` URI under their own prefix. A query string or fragment is `400`; another host or prefix is `403`.
- Take `Overwrite` as exactly `T` (the default) or `F`. `F` onto an existing target is `412`.
- Refuse `DELETE`, `COPY` and `MOVE` on the share root, as source or destination.

`dav_tree` checks everything before it changes anything. `COPY` builds the whole tree in `.newbound-dav-staging-<id>` beside the destination. `MOVE` renames the source there, so it needs the same filesystem. An existing destination is renamed to `.newbound-dav-backup-<id>` and deleted only after the new one is in place. A failure renames things back where it can.

`peerdav` GET and HEAD first run a Depth 0 PROPFIND on the peer for the length and type. GET then runs the peer's `send_file` (its `files` group), which opens a peer stream back to this device and pumps the file into it in 16 kB writes; `peerdav` joins that stream as the response body. With `?zip=1` on a folder, the peer zips it first, as `zip_dir` does, and removes the archive once sent. A peer on an older Files has no `send_file`: GET falls back to its `peer.local` (admin only). The peer ID `local` is a loopback onto this device's own share, for tests.

## Data

| What | Where |
|---|---|
| The share | `runtime/files/shared`, created on first use |
| Zip archives | `runtime/files/zips/<nanos>-<pid>.zip`, deleted by the next `zip_dir` call once older than one hour |
| Upload in progress | `.nbupload-<pid>-<nanos>` in the target's folder, inside the share |
| WebDAV copy or move in progress | `.newbound-dav-staging-<id>` and `.newbound-dav-backup-<id>` in the destination's folder |
| Shares | `runtime/files/shares.json`: each share's id, name, folder and added groups |
| Access groups | `files`, `files-write`, `files_<id>`, `files_<id>_edit` in `users/<id>.properties`, set in Files or **Security** |
| App icon | `data/files/_ASSETS/files.svg` |

Files stores nothing else: no history, no index.

## Over the network

- Nothing goes to any outside server.
- Browsing, downloading and zipping a peer's folder travel over the encrypted peer link, through `peerdav` on your device and the peer's own Files commands (`propfind`, `send_file`, `make_collection`, `dav_tree`) on theirs.
- A peer mount sends direct `peer.service.exec` calls and peer streams over the same link.
- A file only leaves the device when someone with access downloads it.
- WebDAV clients talk to their own device over plain HTTP. With `basicauth=true` the password is in every request. Mount at `127.0.0.1`.

## Security

| Who | Can |
|---|---|
| Anyone, signed out | Load the page. Every command is refused |
| `files` / `files_<id>` (view) | `list_dir`, `get_file`, `zip_dir`, `propfind`, `send_file` in that share |
| `files-write` / `files_<id>_edit` (edit) | All of the above, and `put_file`, `make_collection`, `delete_path`, `dav_tree` in that share |
| `admin` | Everything, including `dav`, `peerdav`, the share commands and the page's peer list and **Upload** |

- Edit includes view. Until this change, `files-write` didn't include `files`.
- The caller is the session core names in `nn_sessionid` (from the cookie, or the peer connection), looked up on this device. `allow` takes the caller's groups from that session.
- `files-write` allows a recursive delete of anything below the share root.
- `put_file` reads a peer stream, and `send_file` writes one, only as the calling peer of the session core named (`nn_sessionid`), never as a name from the message.
- Every path, read or write, goes through `resolve_path`. See [Paths](#paths).
- With `security=off` in `config.properties`, every check above is skipped and anyone who can reach the device can read and change the share.

## Settings

Files has no settings of its own. Two core keys in `config.properties` matter:

| Key | Default | Changes |
|---|---|---|
| `basicauth` | off (unset) | `true` lets WebDAV clients sign in with HTTP Basic credentials |
| `http_port` | `8080` in `config.properties_example` | The port in the WebDAV addresses |

## Limits and edge cases

- One fixed shared folder. No setting chooses another.
- The page needs a Newbound with the kit's version 5 (`app.ui` `ui.version` 5 or later, from mraiser/newbound#156): it uses the table's row icons, `ui.when`'s year and the header's `setAction` and `setBusy`. On an older Newbound it shows only "This app needs a newer Newbound on this device. Update Newbound in Peers." with **Open Peers** and **All apps**. If that Newbound's `app.ui` never starts the page, the same message shows after 8 seconds.
- On a peer with an older Files (no `send_file`), downloads in the page and from a mount still need `admin` there; listing needs only `files`.
- The page's friendly errors for a refused write ("this peer has not put you in its "files-write" group") never show. The page compares the message with `UNAUTHORIZED`, but the core sends `UNAUTHORIZED: <cmd>`.
- **Upload** uses `dav`, so it's admin only, although `put_file` itself allows `files-write`.
- A non-admin user's `peer.peers` call fails without a message, so the page shows only **My share** and "No peers yet".
- The listing doesn't refresh by itself. Clicking the current folder in the path bar does nothing.
- `get_file` and `zip_dir` over HTTP are served as `text/plain`, so the page offers downloads, not previews.
- A failing `zip_dir` (for example, no `zip` on `PATH`) answers JSON `{status: "err"}` with HTTP 200. The browser saves that JSON as `<name>.zip`, and the page shows nothing.
- Uploads are capped at 64 MiB per request by the listener. No Range requests. No LOCK or UNLOCK.
- Concurrent writers aren't serialized. A path checked in `resolve_path` can change before it's used.
- `list_dir` shows files that start with a dot, including leftover `.nbupload-*` and `.newbound-dav-*` files after a crash.
- The `peerdav` `Destination` host check is skipped when the request has no `Host` header. `dav` refuses that case.
- rclone 1.74.4 is the only client tested. Finder and Windows Explorer haven't been tested.

## Feature checks

Setup for every check unless it says otherwise: two Newbound instances, A and B, connected as peers, both with Files, A in B's `admin` group, signed in to A as `admin`, and `basicauth=true` on A. Automated tests are Python harnesses run by hand against a live instance at `127.0.0.1:8080` with an admin session cookie: `tests/webdav-read-r1/verify.py` (R), `tests/webdav-write-r1/verify.py` (W) and `tests/webdav-integrated-r1/verify.py` (I). They cover the local `/files/dav` adapter only.

| ID | Steps | Expected | Test |
|---|---|---|---|
| `FILES-01` | Open Files on A with B online and a third peer offline | **My share**, then B, then the offline peer | *none* |
| `FILES-02` | Look at B and the offline peer | Green dot on B; the offline peer is gray and clicking it does nothing | *none* |
| `FILES-03` | Stop B; wait 15 s | B turns gray without a reload | *none* |
| `FILES-04` | Open Files on an instance with no peers | "No peers yet. Connect to one in the Peers app." | *none* |
| `FILES-05` | Put folders `b`, `a` and files `y.txt`, `x.txt` in the share | `a`, `b`, `x.txt`, `y.txt` with size and modified time | *none* |
| `FILES-06` | Open `a`, then a folder inside it; click the share name in the path | The path grows by one part each time; clicking goes back to the top | *none* |
| `FILES-07` | Open a folder with one item, then an empty one | "1 item"; then "This folder is empty." | *none* |
| `FILES-08` | List a 1,536-byte file | Size "1.5 KB"; modified as `Dec 17, 14:05` local time (`ui.when`), with the year when it isn't this one | *none* |
| `FILES-09` | ⋯ then **Download** on `x.txt` | The browser saves `x.txt` with the same bytes | *none* |
| `FILES-10` | ⋯ then **Download as zip** on folder `a` in **My share**, then in B's share | "Zipping a."; `a.zip` holds one folder `a` both times | *none* |
| `FILES-11` | **Upload** two files into `a` | "Uploaded 2 files"; both listed | *none* |
| `FILES-12` | **Upload** a different `x.txt` into the same folder | The old `x.txt` is replaced, no question asked | *none* |
| `FILES-13` | **New folder** `a/b`, then `.hidden` | "A folder name cannot contain a slash or start with a dot." both times | *none* |
| `FILES-14` | **New folder** `a` where `a` exists | "a already exists" | *none* |
| `FILES-15` | ⋯ then **Delete** on `x.txt`; type `x.txt`; **Delete file** | The confirm names the file and share; `x.txt` is gone | *none* |
| `FILES-16` | Open B's share | **Upload** and the drive address are hidden; **New folder** and **Delete** are shown | *none* |
| `FILES-17` | Delete `runtime/files/shared`; open Files | The folder exists again and lists empty | *none* |
| `FILES-18` | `GET /files/dav/%2e%2e/x`, `/files/dav/%2Fetc%2Fpasswd`, `/files/dav/%5Cetc%5Cpasswd` | Refused: `400` from the core for `..`, `403` from Files for the rest | I `containment-*`, W `source-encoded-traversal`, `destination-rejected-*` |
| `FILES-19` | Add a link in the share that points outside; GET, PUT, COPY through it; zip its folder | `403` each time; the target outside is unchanged; the zip holds a link | I `symlink-read-rejected`, `symlink-write-rejected`, W `symlink-rejected-*` |
| `FILES-20` | On a Windows instance, `make_collection("CON")`, `("a.")`, `("a:b")` | All refused with a reason | *none* |
| `FILES-21` | Sign in to A as a user with only `files`; list, then delete, then upload | List works; delete "UNAUTHORIZED: delete_path"; upload "Forbidden" | *none* |
| `FILES-22` | Put A in B's `files` only (not `admin`); mount B's share on A; list, then copy a file out | Both work | K: `peer-files-only`, `peer-read-only`, `peer-files-write`, `peer-not-shared` |
| `FILES-23` | Mount A's share with rclone at `/files/dav/`; list, mkdir, copy in, copy out, rename, delete | Every step works; bytes match | I `rclone-*`, `list-root`, `mkdir`, `upload`, `download`, `rename-file`, `copy-file` |
| `FILES-24` | Mount B's share on A at `/files/peerdav/<B's uuid>/`; copy a file in and out | Same bytes on B and back on A | *none* |
| `FILES-25` | `PROPFIND /files/dav/` with no credentials, with and without `basicauth=true` | `401` with `WWW-Authenticate: Basic`; then `403` | R `anonymous-*`, W `anonymous-*`, I `anonymous-dav-write-boundary` |
| `FILES-26` | `DELETE` a folder with files in it; then `DELETE /files/dav/` | `204` and the tree is gone; then `403` | W `recursive-delete-*`, I `recursive-delete` |
| `FILES-27` | `COPY` and `MOVE` onto an existing name with `Overwrite: F`, then `T` | `412` and both unchanged; then `204` and replaced | W `copy-overwrite-f`, `copy-overwrite-t`, `move-overwrite-f`, `move-overwrite-t` |
| `FILES-28` | Start a peer upload over an existing file and cut the stream | `400`; the old file is unchanged; no `.nbupload-*` left | *none* |
| `FILES-29` | `LOCK`, `UNLOCK`, then `PROPFIND` with `Depth: infinity` | `405`, `405`, `501` | I `unsupported-lock`, `unsupported-unlock`, `invalid-depth` |
| `FILES-30` | Open Files at 390 px wide; open a share; tap **Files** in the header | One pane at a time; **Modified** hidden; **Files** returns to the shares | *none* |
| `FILES-31` | `PUT` a 65 MiB file to `/files/dav/` | `413`; nothing written | *none* |

Seven of 31 features map to a test, all on the local WebDAV adapter. The page, zips, `peerdav` and peer streams have none. Some assertions predate later core changes and probably fail today: I `anonymous-json-existing-behavior` expects a signed-out `list_dir` to succeed, and the encoded `..` cases in I `containment-*` and W `source-encoded-traversal` expect `403` where the core now answers `400`.
