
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

// Stop sharing a folder (admin): the share leaves the list; the folder and its files stay.
// Answers the share's groups, so the page can take them off the people and devices that had them.
let id = id.trim().to_string();
if id.is_empty() { return err(400, "My share can't be removed."); }
let r = resolve_path(format!("@{}", id));
let saved = load();
let mut keep = DataArray::new();
let mut found = false;
for i in 0..saved.len() { let s = saved.get_object(i); if s.get_string("id") == id { found = true; } else { keep.push_object(s); } }
if !found { return err(404, &format!("No share is called {}", id)); }
if let Err(e) = store(keep) { return err(500, &format!("Could not save the shares: {}", e)); }
let mut o = DataObject::new();
o.put_string("id", &id);
o.put_boolean("removed", true);
let (v, e) = if r.get_string("status") == "err" { (array(&[format!("files_{}", id)]), array(&[format!("files_{}_edit", id)])) } else { (r.get_array("view"), r.get_array("edit")) };
o.put_array("view", v);
o.put_array("edit", e);
o
