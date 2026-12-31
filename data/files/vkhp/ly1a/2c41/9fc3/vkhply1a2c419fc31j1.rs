// The one gate every Files command passes: the path resolved (files.resolve_path),
// then whether this caller may read it (write false) or change it (write true).
let r = resolve_path(path.clone());
if r.get_string("status") == "err" { return r; }
// Security turned off on this device: everyone may do everything (as core's check)
let system = DataStore::globals().get_object("system");
if system.has("config") && !system.get_object("config").get_boolean("security") { return r; }
// The caller, as this device knows it: the session core named in nn_sessionid
// (from the cookie or the peer connection), looked up here
let sessions = DataStore::globals().get_object("system").get_object("sessions");
let session = if !nn_sessionid.is_empty() && sessions.has(&nn_sessionid) { Some(sessions.get_object(&nn_sessionid)) } else { None };
let mut mine: Vec<String> = Vec::new();
if let Some(s) = &session { if s.has("user") && s.get_property("user").is_object() {
    let u = s.get_object("user");
    if u.has("groups") && u.get_property("groups").is_array() {
        let g = u.get_array("groups");
        for i in 0..g.len() { let x = g.get_property(i); if x.is_string() { mine.push(x.string()); } }
    }
} }
if mine.iter().any(|g| g == "admin") { return r; }
let has = |a: DataArray| (0..a.len()).any(|i| { let x = a.get_property(i); x.is_string() && mine.contains(&x.string()) });
// Can edit includes Can view
let ok = if write { has(r.get_array("edit")) } else { has(r.get_array("view")) || has(r.get_array("edit")) };
if ok { return r; }
let mut e = DataObject::new();
e.put_string("status", "err");
e.put_int("code", 403);
e.put_string("msg", &format!("UNAUTHORIZED: {} {}", if write { "changing" } else { "opening" }, r.get_string("share_name")));
e