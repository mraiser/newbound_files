
// The folder picker (admin): the folders in one folder, each with whether it may be shared
let start = if path.trim().is_empty() {
    std::env::var("HOME").ok().or_else(|| std::env::var("USERPROFILE").ok()).unwrap_or_else(|| ".".to_string())
} else { path.clone() };
let here = match std::fs::canonicalize(&start) {
    Ok(p) if p.is_dir() => p,
    _ => { let mut e = DataObject::new(); e.put_string("status", "err"); e.put_string("msg", "That folder isn't on this device."); return e; }
};
let mut names: Vec<String> = Vec::new();
if let Ok(rd) = std::fs::read_dir(&here) {
    for e in rd.flatten() {
        let n = e.file_name().to_string_lossy().to_string();
        if n.starts_with('.') { continue; }
        // symlinks are never shares (resolve_path won't follow them)
        if let Ok(md) = std::fs::symlink_metadata(e.path()) { if md.is_dir() { names.push(n); } }
    }
}
names.sort_by_key(|n| n.to_lowercase());
let mut list = DataArray::new();
for n in names {
    let c = folder_check(here.join(&n).to_string_lossy().to_string());
    let mut x = DataObject::new();
    x.put_string("name", &n);
    x.put_string("path", &here.join(&n).to_string_lossy());
    x.put_boolean("ok", c.get_boolean("ok"));
    x.put_string("why", &c.get_string("why"));
    list.push_object(x);
}
let mut places = DataArray::new();
let mut add = |name: &str, p: std::path::PathBuf| {
    if p.is_dir() { let mut x = DataObject::new(); x.put_string("name", name); x.put_string("path", &p.to_string_lossy()); places.push_object(x); }
};
if let Some(h) = std::env::var("HOME").ok().or_else(|| std::env::var("USERPROFILE").ok()) { add("Home", std::path::PathBuf::from(h)); }
if let Ok(nb) = std::fs::canonicalize(".") { add("Files' folder", nb.join("runtime").join("files")); }
for m in ["/media", "/mnt", "/Volumes"] { add(m.trim_start_matches('/'), std::path::PathBuf::from(m)); }
let mut o = DataObject::new();
o.put_string("path", &here.to_string_lossy());
o.put_string("parent", &here.parent().map(|p| p.to_string_lossy().to_string()).unwrap_or_default());
o.put_object("check", folder_check(here.to_string_lossy().to_string()));
o.put_array("folders", list);
o.put_array("places", places);
o
