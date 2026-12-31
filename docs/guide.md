# Files

Files shares folders on this device with your peers, each with its own list of who can open it, and lets you browse, download and upload files, in the browser or as a drive on your computer.

## What it's for

Each Newbound device has one shared folder, **My share**, and you can share other folders too: each one with the peers, people or groups you pick, who can view it or also change it. Files shows your shares next to the ones every peer shares with you. (A peer is another device running Newbound that yours is connected to in the **Peers** app: one of your own, or a friend's.) You open folders, download a file or a whole folder as a zip, upload files and create folders, all in one page.

Files never reaches outside the folders you share. When you download from a peer, the file travels over the encrypted connection your two devices already have. No other server handles it.

You can also open a share as a drive with WebDAV, a standard way to use a folder on another computer as if it were a disk. Programs like rclone and davfs2 can do that.

## Before you start

- Files has to be installed on every device that shares or browses. Install it from **Applications** (**Available**, then **Install**) if a peer has it, or import `https://github.com/mraiser/newbound_files` in the **Development** app. Restart Newbound once afterward.
- To upload from the page, see your peers in the list, or open a share as a drive, you need to be signed in as an admin.
- The **zip** button on Linux, macOS and Raspberry Pi needs the `zip` program on the device that shares the folder. Windows uses its built-in `tar`.
- To use a friend's share, they have to give your device a group in their **Security** app: `files` to open it, `files-write` to change it. See [Let a peer use your share](#let-a-peer-use-your-share).

## How to use it

### Browse a share

1. Open **Files**. The list on the left shows **My share** under THIS DEVICE, then your peers under PEERS. Online peers have a green dot. Offline peers are gray and say "offline", and you can't open them.
2. Click a share. Its top folder opens on the right, under the share's name. The header shows it too: **Files ▸ My share**.
3. Click a folder to open it, or press Enter on its row. The path above the list shows where you are. Click any part of it to go back to that folder. A long path keeps the share and the folder you're in, and folds the ones between into **…**.

The number of items the folder holds is at the right of the path, next to **New folder**.

On a phone, the shares come first. Tap one to open it, and tap **Files** in the header to go back to the shares.

### Download a file or a folder

- Click ⋯ at the end of a file's row, then **Download**.
- Click ⋯ at the end of a folder's row, then **Download as zip**. The device that shares the folder builds the archive first, so a large folder takes a moment. A note at the bottom says "Zipping <name>. The download starts when the archive is ready."

### Upload files

Uploading works on **My share** only.

1. Open the folder you want the files in.
2. Click **Upload** at the top and choose one or more files.

While it runs, **Upload** says **Uploading…** and a line under the header says "Uploading 1 of 2 · <name>". A note at the bottom says "Uploaded 2 files." when it's done. If any failed, the line stays with which files failed and why, until you click **Dismiss**. A file with the same name as one already in the folder replaces it, without asking.

### Create a folder

1. Open the folder that should hold the new one.
2. Click **New folder**, type a name and click **Create folder**.

A name can't contain `/` or `\`, and it can't start with a dot. The rule is under the field.

### Delete a file

1. Click ⋯ at the end of the file's row, then **Delete**.
2. Type the file's name and click **Delete file**. This can't be undone. **Cancel** or Escape leaves the file alone.

The page deletes files only. To delete a folder, use a WebDAV drive (see below), or delete the files in it first.

### Share a folder

You need to be signed in as an admin.

1. In a folder's ⋯ menu, choose **Share this folder…**. Or click ⚙ in the header, then **Share a folder**, and **Pick** the folder.
2. Give it a **Name**. Peers see the name, never where the folder is on your disk.
3. Under **Who can open it**, add peers (devices), people who sign in to this device, or groups. Each one **Can view** (open and download) or **Can edit** (also upload, make folders and delete). A line warns you when someone can delete.
4. Click **Share folder**. It works at once. Nobody gets a message: tell them yourself.

The folder picker won't share the Newbound folder (it holds this device's keys, passwords and apps), system folders, or a whole home folder.

To change who can open a share, open it and click **Who can open it**, or use ⚙ and **Edit**. To stop sharing, click **Stop sharing** at the bottom and type the share's name. The folder and its files stay on this device. Copies people already downloaded stay with them.

⚙ opens **Files settings**: every folder this device shares and who can open each, with **Edit** and **Share a folder** (admins). Like every app's settings, it ends with **This app**: Files' version and author, Alert settings, and for admins **Edit in Development** and **Turn off Files**.

A peer is a whole device: anyone signed in to it as an admin gets what you gave that device. And anyone in your `admin` group opens every share, whatever the list says.

### Let a peer use your share

Access is set on the device that shares: in Files (above), or in **Security**, where each share is two groups on the people and devices in it, `files_<name>` (view) and `files_<name>_edit` (change). For **My share** they are `files` and `files-write`. Open the peer under **Connected devices** in Security and give it the groups. Both places change the same groups.

| Group | Lets the peer |
|---|---|
| `files` | List **My share** and download from it |
| `files-write` | Upload, create folders, delete, copy and move in **My share**, and list and download too |

A peer in neither group can't see anything in **My share**.

A peer doesn't need your `admin` group for any of this. Give `admin` only to devices you trust with everything on this device: it also opens your share, whatever the two groups say.

### Open a share as a drive (WebDAV)

1. On your own device, add the line `basicauth=true` to `config.properties` in the Newbound folder, and restart Newbound.
2. Mount one of these addresses with a WebDAV program, signing in with an admin user of your own device. `<port>` is `http_port` in `config.properties`.
   - Your own share: `http://127.0.0.1:<port>/files/dav/`
   - A peer's share: `http://127.0.0.1:<port>/files/peerdav/<peer ID>/`. The peer ID is shown in the **Peers** app.

For example, with rclone:

```
rclone mount :webdav: /mnt/peer \
  --webdav-url http://127.0.0.1:<port>/files/peerdav/<peer ID>/ \
  --webdav-user <admin> --webdav-pass $(rclone obscure <password>)
```

Your WebDAV program talks to your own device, and your device passes each request to the peer over the peer connection.

With `basicauth=true`, the password goes unencrypted with every request. Use `127.0.0.1` as the address, so it never leaves the computer.

## Features

The list of shares

- `FILES-01` The list on the left starts with your shares, **My share** first, then every peer: online peers first, then in name order.
- `FILES-02` An online peer has a green dot. An offline peer is gray, says "offline", and doesn't open.
- `FILES-03` The list of peers updates every 15 seconds.
- `FILES-04` With no peers, the list says "No peers yet. Connect to one in the Peers app."

Browsing

- `FILES-05` A folder lists its folders first, then its files, with **Name**, **Size** and **Modified**. A folder icon or a file icon comes before each name.
- `FILES-06` Clicking a folder opens it. The path above the list starts with the share's name, and clicking any part of it goes back to that folder.
- `FILES-07` The number of items shows next to the path ("1 item", "3 items"). An empty folder says "This folder is empty."
- `FILES-08` Sizes show in B, KB, MB, GB or TB. **Modified** shows the date and time like `Dec 17, 14:05`, with the year for a file from another year (`Jun 3, 2024, 09:05`), in your computer's time zone.

Downloading

- `FILES-09` **Download** in a file's ⋯ menu saves it under its own name.
- `FILES-10` **Download as zip** in a folder's ⋯ menu saves the folder as `<name>.zip`, built by the device that shares it.

Changing a share

- `FILES-11` **Upload** sends one or more files into the open folder of **My share** and reports how many arrived, with the reason for each file that failed. Only admins see it (anyone, when Security is turned off).
- `FILES-12` An uploaded file replaces a file with the same name, without asking.
- `FILES-13` **New folder** refuses a name with `/` or `\`, or one that starts with a dot: "A folder name cannot contain a slash or start with a dot."
- `FILES-14` Creating a folder that already exists says "<name> already exists" and changes nothing.
- `FILES-15` **Delete** in a file's ⋯ menu deletes it after you type its name. Folders have no **Delete**.
- `FILES-16` While you browse a peer's share, **Upload** and the drive address are hidden. **New folder** and **Delete** stay, and the peer decides whether they work.

What a share can reach

- `FILES-17` **My share** is the folder `runtime/files/shared` in the Newbound folder; Files creates it the first time it's needed. Other shares are the folders you pick (`FILES-32`).
- `FILES-32` **Share this folder…** in a folder's ⋯ menu, or ⚙ then **Share a folder**, shares a folder with the peers, people and groups you pick, each **Can view** or **Can edit**. Only admins can share. Saving puts each one in the share's groups in Security at once.
- `FILES-33` The folder picker refuses the Newbound folder and anything holding it, system folders, a whole home folder, Files' own folder itself and its zips, and **My share** itself, and says why.
- `FILES-34` A peer that opens one share to you opens on it. One that opens several shows a list of them with what you can do in each (**Can view**, **Can edit**), and its name in the header goes back to that list.
- `FILES-35` **Stop sharing** asks you to type the share's name, then takes the share off the list and its groups off everyone who had them. The folder stays.
- `FILES-36` A copy or move stays inside one share.
- `FILES-37` ⚙ opens **Files settings**: the shares on this device with who can open each (admins; anyone else is told only an admin can share), ending with the kit's **This app** where the kit has it (Newbound with ui.version 7).
- `FILES-18` A path that tries to leave the share (`..`, an absolute path, `//`, control characters) is refused.
- `FILES-19` Symbolic links in the share are never followed: reading or writing through one is refused, and **zip** stores a link as a link.
- `FILES-20` On a Windows device, names that Windows doesn't allow are refused: `CON`, `PRN`, `AUX`, `NUL`, `COM1` to `COM9`, `LPT1` to `LPT9`, a name that ends with a dot or a space, and the characters `< > : " | ? *`.

Who may do what

- `FILES-21` On this device, listing and downloading need the `files` group, creating folders and deleting need `files-write`, and **Upload** needs `admin`. Admins can do everything.
- `FILES-22` A peer opens your share, in the page or as a drive, with your `files` group (list, download, zip) and changes it with your `files-write` group (new folder, delete; from a drive also upload, copy, move). It doesn't need your `admin` group. A peer on an older version of Files still needs `admin` to download until it updates Files.

WebDAV drives

- `FILES-23` Your own share opens as a WebDAV drive at `/files/dav/`.
- `FILES-24` A peer's share opens as a WebDAV drive at `/files/peerdav/<peer ID>/` on your own device. Every request travels over the encrypted peer connection.
- `FILES-25` Only an admin of your own device can mount. With `basicauth=true`, a WebDAV program that isn't signed in is asked for a user and password. Without it, the request is refused.
- `FILES-26` Deleting a folder from a drive deletes everything in it. The share's top folder can't be deleted.
- `FILES-27` Copying or moving onto a name that exists follows the program's overwrite choice: replace it, or leave both sides as they are.
- `FILES-28` An upload that fails or stops halfway never replaces the file that was there.
- `FILES-29` Locking a file (LOCK, UNLOCK) and listing more than one level at a time are refused.

Everywhere

- `FILES-30` On a screen narrower than 760 pixels, Files shows one side at a time. **Files** in the header goes back to the shares, and **Modified** is hidden.
- `FILES-31` A file over 64 MiB can't be uploaded, from the page or from a drive.

## Your data

- Your share is the folder `runtime/files/shared` in the Newbound folder on this device. Files never reads or writes anything outside it.
- Peers see your share only if you give their device the `files` group (or `admin`) in **Security**. They change it only with `files-write` (or `admin`).
- A file leaves this device only when someone with access downloads it. It travels over the encrypted peer connection, not through any outside server.
- **zip** archives are written to `runtime/files/zips`, outside the share. Archives older than an hour are deleted the next time anyone zips a folder.
- With `basicauth=true`, a WebDAV program sends your admin password unencrypted with every request. Mount at `127.0.0.1` only.

## What it doesn't do yet

- If the peer runs an older version of Files, downloading from its share (in the page or a drive) still needs its `admin` group, until it updates Files. Listing works with `files`.
- The page can't upload to a peer. Use a WebDAV drive for that.
- The page can't delete, rename, copy or move folders, and it can't rename files. A WebDAV drive can.
- Users who aren't admins don't see **Upload**: the page uploads through the drive, which only admins may use. They also see only **My share** and "No peers yet", even when peers exist.
- The listing doesn't update by itself, and there's no refresh button. Click a folder in the path bar, or the share in the list, to load it again.
- There's no preview. Files download, they don't open in the browser.
- Uploads are limited to 64 MiB per file. Downloads have no limit.
- A drive can't read from the middle of a file (no Range requests). To play a large video from the middle, the program has to download it again from the start.
- LOCK and UNLOCK aren't supported. rclone works without them. Finder and Windows Explorer haven't been tested.
- If **zip** fails (for example, `zip` isn't installed), the browser saves a `.zip` file that holds the error message instead of an archive, and the page shows no message.

## If something goes wrong

| What you see | What to do |
|---|---|
| "<peer> hasn't shared a folder with this device." | Ask whoever looks after the peer to share a folder with your device in Files there (or give it the `files` group in **Security** for **My share**). |
| "Can't open <peer>'s share." | The peer is offline or doesn't have Files. Try again when it's back. |
| "Could not create <name>" or "Could not delete <name>" naming `files-write` on a peer's share | The peer gave your device `files` but not `files-write`: you can open and download, not change. |
| "UNAUTHORIZED: list_dir" | Your user isn't in the `files` group on this device. Ask an admin to add it, or sign in as an admin. |
| "No peers yet" although you have peers | Sign in as an admin. Only admins can see the list of peers. |
| There's no **Upload** at the top of **My share** | Sign in as an admin. Only admins can upload from the page. |
| A file over 64 MiB doesn't upload | Copy it into `runtime/files/shared` directly on the computer that shares it. |
| "Could not delete <name>: UNAUTHORIZED: delete_path" | Your user needs the `files-write` group on the device that owns the share. |
| The `.zip` file won't open | Open it in a text editor. If it mentions `zip`, install the `zip` program on the device that shares the folder. |
| A WebDAV program asks for the password again and again | Sign in with an admin user of your own device, and check that `basicauth=true` is in `config.properties`. |
| A drive lists a peer's files, but downloads fail | The peer runs an older Files: downloads need its `admin` group until it updates Files. |
