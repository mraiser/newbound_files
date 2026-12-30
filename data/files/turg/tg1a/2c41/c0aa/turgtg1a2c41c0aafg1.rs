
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

// The shares a peer opens to this device (admin: the page's peer rows). Asks the peer's
// files.shares; a peer on an older Files has none, so it has one share, as before.
let u = peer.clone();
let r = match catch_unwind(AssertUnwindSafe(move || crate::api::peer::service::exec(u, "files".to_string(), "shares".to_string(), DataObject::new()))) {
    Ok(r) => r,
    Err(_) => return err(502, "The peer didn't answer"),
};
if r.has("data") && r.get_property("data").is_object() {
    let d = r.get_object("data");
    if d.has("shares") && d.get_property("shares").is_array() {
        let mut o = DataObject::new(); o.put_array("shares", d.get_array("shares")); return o;
    }
}
let text = if r.has("msg") && r.get_property("msg").is_string() { r.get_string("msg") } else { String::new() };
if text.contains("No route") || text.contains("not connected") || text.contains("timed out") { return err(504, &text); }
// an older Files: one share, reached the old way
let mut one = DataObject::new();
one.put_string("id", ""); one.put_string("name", "Shared"); one.put_string("access", "unknown");
let mut a = DataArray::new(); a.push_object(one);
let mut o = DataObject::new(); o.put_array("shares", a); o.put_boolean("older", true); o.put_string("answer", &text);
o
