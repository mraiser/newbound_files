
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

// The shares this caller may open, with how: for the page (this device) and for a
// peer that asks (peerdav, files.peer_shares). Each share's own groups decide (files.allow).
let mut ids: Vec<(String, String)> = vec![(String::new(), "My share".to_string())];
let saved = load();
for i in 0..saved.len() {
    let s = saved.get_object(i);
    let id = s.get_string("id");
    if !id.is_empty() { ids.push((id, s.get_string("name"))); }
}
let mut list = DataArray::new();
for (id, name) in ids {
    let at = if id.is_empty() { String::new() } else { format!("@{}", id) };
    let read = allow(at.clone(), false, nn_sessionid.clone());
    if read.get_string("status") == "err" { continue; }
    let edit = allow(at.clone(), true, nn_sessionid.clone());
    let mut x = DataObject::new();
    x.put_string("id", &id);
    x.put_string("name", &name);
    x.put_string("access", if edit.get_string("status") == "err" { "view" } else { "edit" });
    list.push_object(x);
}
let mut o = DataObject::new();
o.put_array("shares", list);
o
