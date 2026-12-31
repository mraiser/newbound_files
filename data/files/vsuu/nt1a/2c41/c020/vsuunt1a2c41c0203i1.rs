
// runtime/files/shares.json: {"shares": [{id, name, path, view, edit}]}; view and
// edit hold only the groups added beyond a share's own (files_<id>, files_<id>_edit)
fn load() -> DataArray {
    std::fs::read_to_string("runtime/files/shares.json").ok()
        .and_then(|t| std::panic::catch_unwind(|| DataObject::from_string(&t)).ok())
        .filter(|o| o.has("shares") && o.get_property("shares").is_array())
        .map(|o| o.get_array("shares")).unwrap_or_else(DataArray::new)
}
fn store(a: DataArray) -> Result<(), String> {
    let _ = std::fs::create_dir_all("runtime/files");
    let mut o = DataObject::new();
    o.put_array("shares", a);
    let tmp = "runtime/files/shares.json.tmp";
    std::fs::write(tmp, o.to_string()).map_err(|e| e.to_string())?;
    std::fs::rename(tmp, "runtime/files/shares.json").map_err(|e| e.to_string())
}
fn strings(a: &DataArray) -> Vec<String> {
    (0..a.len()).filter_map(|i| { let x = a.get_property(i); if x.is_string() { Some(x.string()) } else { None } }).collect()
}
fn array(v: &[String]) -> DataArray { let mut a = DataArray::new(); for s in v { a.push_string(s); } a }
fn err(code: i64, msg: &str) -> DataObject {
    let mut e = DataObject::new(); e.put_string("status", "err"); e.put_int("code", code); e.put_string("msg", msg); e
}

// Make or change a share (admin). id "" with no path: My share (only its added groups).
// id "" with a path: a new share, its id made from the name. view and edit: the groups
// beyond the share's own two that may view or change it (Security groups, like family).
let own = |id: &str| (format!("files_{}", id), format!("files_{}_edit", id));
let mut saved = load();
let clean = |a: &DataArray, skip: &[String]| -> Vec<String> {
    let mut v: Vec<String> = Vec::new();
    for g in strings(a) {
        let g = g.trim().to_string();
        let okname = !g.is_empty() && g.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-');
        if okname && g != "admin" && !skip.contains(&g) && !v.contains(&g) { v.push(g); }
    }
    v
};
let name = name.trim().to_string();
let mut id = id.trim().to_string();
let mut path_out = String::new();
if id.is_empty() && path.trim().is_empty() {
    // My share: its own groups stay files and files-write
    let skip = vec!["files".to_string(), "files-write".to_string()];
    let (v, e) = (clean(&view, &skip), clean(&edit, &skip));
    let mut found = false;
    for i in 0..saved.len() {
        let mut s = saved.get_object(i);
        if s.get_string("id").is_empty() { s.put_array("view", array(&v)); s.put_array("edit", array(&e)); found = true; }
    }
    if !found {
        let mut s = DataObject::new();
        s.put_string("id", ""); s.put_string("name", "My share"); s.put_string("path", "runtime/files/shared");
        s.put_array("view", array(&v)); s.put_array("edit", array(&e));
        saved.push_object(s);
    }
} else {
    if name.is_empty() { return err(400, "Give the share a name."); }
    if name.chars().any(|c| c.is_control()) { return err(400, "The name has a line break or another control character."); }
    let mut existing: Option<DataObject> = None;
    if !id.is_empty() {
        for i in 0..saved.len() { let s = saved.get_object(i); if s.get_string("id") == id { existing = Some(s); } }
        if existing.is_none() { return err(404, &format!("No share is called {}", id)); }
    }
    let want = if path.trim().is_empty() { existing.as_ref().map(|s| s.get_string("path")).unwrap_or_default() } else { path.clone() };
    let check = folder_check(want.clone());
    if !check.get_boolean("ok") { return err(400, &check.get_string("why")); }
    path_out = check.get_string("path");
    for i in 0..saved.len() {
        let s = saved.get_object(i);
        if s.get_string("path") == path_out && s.get_string("id") != id { return err(409, &format!("{} already shares that folder.", s.get_string("name"))); }
    }
    if id.is_empty() {
        // the id names the share's groups: lowercase letters, digits and _ (Security's rule)
        let mut base: String = name.to_lowercase().chars().map(|c| if c.is_ascii_lowercase() || c.is_ascii_digit() { c } else { '_' }).collect();
        while base.contains("__") { base = base.replace("__", "_"); }
        let mut base = base.trim_matches('_').chars().take(32).collect::<String>();
        if base.is_empty() { base = "share".to_string(); }
        let taken = |c: &str| (0..saved.len()).any(|i| saved.get_object(i).get_string("id") == c);
        let mut cand = base.clone(); let mut n = 2;
        while taken(&cand) { cand = format!("{}_{}", base, n); n += 1; }
        id = cand;
    }
    let (ov, oe) = own(&id);
    let (v, e) = (clean(&view, &[ov]), clean(&edit, &[oe]));
    match existing {
        Some(mut s) => { s.put_string("name", &name); s.put_string("path", &path_out); s.put_array("view", array(&v)); s.put_array("edit", array(&e)); },
        None => {
            let mut s = DataObject::new();
            s.put_string("id", &id); s.put_string("name", &name); s.put_string("path", &path_out);
            s.put_array("view", array(&v)); s.put_array("edit", array(&e));
            saved.push_object(s);
        }
    }
}
if let Err(e) = store(saved) { return err(500, &format!("Could not save the shares: {}", e)); }
let r = resolve_path(if id.is_empty() { String::new() } else { format!("@{}", id) });
let mut o = DataObject::new();
o.put_string("id", &id);
o.put_string("name", &r.get_string("share_name"));
o.put_string("path", if path_out.is_empty() { r.get_string("root") } else { path_out.clone() }.as_str());
o.put_array("view", r.get_array("view"));
o.put_array("edit", r.get_array("edit"));
o
