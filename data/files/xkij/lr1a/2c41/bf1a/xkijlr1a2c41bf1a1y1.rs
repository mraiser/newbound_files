
fn no(o: &mut DataObject, why: &str) -> DataObject { o.put_boolean("ok", false); o.put_string("why", why); o.clone() }
let mut o = DataObject::new();
o.put_string("path", &path);
let p = match std::fs::canonicalize(&path) {
    Ok(p) if p.is_dir() => p,
    _ => return no(&mut o, "That folder isn't on this device."),
};
o.put_string("path", &p.to_string_lossy());
o.put_string("name", &p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default());
let nb = std::fs::canonicalize(".").unwrap_or_default();
let files_root = nb.join("runtime").join("files");
// Inside Files' own folder: any folder but Files' own scratch and the folder itself
if p.starts_with(&files_root) {
    if p == files_root || p.starts_with(files_root.join("zips")) {
        return no(&mut o, "Files keeps its own things here. Pick a folder inside it.");
    }
    if p == files_root.join("shared") { return no(&mut o, "That's My share already."); }
    o.put_boolean("ok", true); o.put_string("why", ""); return o;
}
if p.starts_with(&nb) { return no(&mut o, "It holds this device's keys, passwords and apps. It can't be shared."); }
if nb.starts_with(&p) { return no(&mut o, "It holds the Newbound folder, with this device's keys and passwords. Pick a folder inside it."); }
let home = std::env::var("HOME").ok().or_else(|| std::env::var("USERPROFILE").ok())
    .and_then(|h| std::fs::canonicalize(h).ok());
if let Some(h) = &home {
    if &p == h { return no(&mut o, "A whole home folder can't be shared. Pick a folder inside it."); }
    if p.starts_with(h) { o.put_boolean("ok", true); o.put_string("why", ""); return o; }
}
// Other disks: inside /media, /mnt, /run/media or /Volumes; on Windows, another drive
for m in ["/media", "/mnt", "/run/media", "/Volumes"] {
    let m = std::path::Path::new(m);
    if p.starts_with(m) && p != m { o.put_boolean("ok", true); o.put_string("why", ""); return o; }
}
if cfg!(windows) {
    let sys = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".to_string()).to_ascii_uppercase();
    let s = p.to_string_lossy().trim_start_matches(r"\\?\").to_string();
    let drive = s.get(..2).unwrap_or("").to_ascii_uppercase();
    if drive.ends_with(':') && drive != sys && s.len() > 3 { o.put_boolean("ok", true); o.put_string("why", ""); return o; }
}
no(&mut o, "System folders can't be shared.")
