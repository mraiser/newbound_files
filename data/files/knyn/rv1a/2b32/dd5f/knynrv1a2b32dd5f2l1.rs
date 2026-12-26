// The Files moon in another device's Peers (data/files/_ASSETS/moons.json, scope
// peer): free space on the volume that holds this Newbound folder, shown only when
// it is low (under 10 % or 10 GB). One statvfs / statfs / GetDiskFreeSpaceExW call
// for that one path; nothing else is read.
let root = DataStore::new().root;
// the store's root may be relative ("data"): its parent is then "", this folder
let home = match root.parent() { Some(p) if !p.as_os_str().is_empty() => p.to_path_buf(), _ => std::path::PathBuf::from(".") };
let mut r = DataObject::new();
match disk_free(&home) {
  Some((free, total)) => {
    let low = disk_low(free, total);
    let mut d = DataObject::new();
    d.put_boolean("show", low);
    d.put_string("badge", &disk_badge(free));
    if low { d.put_string("mark", "low"); } else { d.put_null("mark"); }
    r.put_string("status", "ok");
    r.put_object("data", d);
  }
  None => {
    r.put_string("status", "err");
    r.put_string("msg", "free space unknown on this system");
  }
}
r
