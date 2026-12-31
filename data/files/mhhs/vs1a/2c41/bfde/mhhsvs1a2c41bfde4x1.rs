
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

// Every share with its folder and groups (admin: the Sharing tab and the share drawer)
let mut list = DataArray::new();
let my = resolve_path(String::new());
let mut m = DataObject::new();
m.put_string("id", ""); m.put_string("name", "My share"); m.put_string("path", &my.get_string("root"));
m.put_array("view", my.get_array("view")); m.put_array("edit", my.get_array("edit")); m.put_boolean("builtin", true);
list.push_object(m);
let saved = load();
for i in 0..saved.len() {
    let s = saved.get_object(i);
    let id = s.get_string("id");
    if id.is_empty() { continue; }
    let r = resolve_path(format!("@{}", id));
    let mut x = DataObject::new();
    x.put_string("id", &id); x.put_string("name", &s.get_string("name")); x.put_string("path", &s.get_string("path"));
    x.put_boolean("missing", r.get_string("status") == "err");
    let mut view = vec![format!("files_{}", id)]; let mut edit = vec![format!("files_{}_edit", id)];
    if s.has("view") && s.get_property("view").is_array() { for g in strings(&s.get_array("view")) { if !view.contains(&g) { view.push(g); } } }
    if s.has("edit") && s.get_property("edit").is_array() { for g in strings(&s.get_array("edit")) { if !edit.contains(&g) { edit.push(g); } } }
    x.put_array("view", array(&view)); x.put_array("edit", array(&edit));
    list.push_object(x);
}
let mut o = DataObject::new();
o.put_array("shares", list);
o
