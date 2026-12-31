fn err(code: i64, msg: &str) -> DataObject {
    let mut e = DataObject::new();
    e.put_string("status", "err");
    e.put_int("code", code);
    e.put_string("msg", &format!("send_file: {}", msg));
    e
}
// get_file and zip_dir report a refusal as a panic "<code> <words>": keep both
fn refused(p: Box<dyn std::any::Any + Send>) -> DataObject {
    let text = if let Some(s) = p.downcast_ref::<String>() { s.clone() }
        else if let Some(s) = p.downcast_ref::<&str>() { s.to_string() }
        else { "500 could not read the file".to_string() };
    let code = text.get(..3).and_then(|c| c.parse::<i64>().ok()).unwrap_or(500);
    let words = if text.len() > 4 && text.get(..3).map(|c| c.parse::<i64>().is_ok()).unwrap_or(false) { text[4..].to_string() } else { text };
    err(code, &words)
}

// The file goes back to the device that asked: the calling peer of this session.
// The caller, as this device knows it: the session core named in nn_sessionid
// (from the cookie or the peer connection), looked up here
let sessions = DataStore::globals().get_object("system").get_object("sessions");
let session = if !nn_sessionid.is_empty() && sessions.has(&nn_sessionid) { Some(sessions.get_object(&nn_sessionid)) } else { None };
let peer = session.map(|s| s.try_get_string("username").unwrap_or_default()).unwrap_or_default();
if peer.is_empty() { return err(400, "it sends to a peer, so it needs a peer session"); }

// A file as it is, or a folder zipped the way zip_dir zips it (a scratch file, removed once sent)
let (p2, s2) = (path.clone(), nn_sessionid.clone());
let found = if zip { catch_unwind(move || zip_dir(p2, s2)) } else { catch_unwind(move || get_file(p2, s2)) };
let full = match found { Ok(f) => f, Err(p) => return refused(p) };
let size = match std::fs::metadata(&full) { Ok(m) => m.len() as i64, Err(e) => return err(500, &e.to_string()) };
let base = path.trim_start_matches('@').trim_end_matches('/').rsplit('/').next().unwrap_or("").to_string();
let (name, mime) = if zip {
    (format!("{}.zip", if base.is_empty() { "share".to_string() } else { base }), "application/zip".to_string())
} else {
    (base, mime_type(full.clone()))
};

// Open a stream to the caller and pump the file into it; the caller joins it
// with peer.service.get_stream (files.peerdav GET does).
let u = peer.clone();
let id = catch_unwind(AssertUnwindSafe(move || crate::api::peer::service::new_stream(u))).unwrap_or(-1);
if id == -1 {
    if zip { let _ = std::fs::remove_file(&full); }
    return err(504, "no live route back to the peer");
}
let src = full.clone();
std::thread::spawn(move || {
    if let Ok(mut file) = std::fs::File::open(&src) {
        let mut buf = vec![0u8; 16000];
        loop {
            let n = match file.read(&mut buf) { Ok(0) | Err(_) => break, Ok(n) => n };
            let (u2, b) = (peer.clone(), DataBytes::from_bytes(&buf[..n].to_vec()));
            // false once the reader is gone: stop pumping
            let sent = catch_unwind(AssertUnwindSafe(move || crate::api::peer::service::stream_write(u2, id, b))).unwrap_or(false);
            if !sent { break; }
        }
    }
    let _ = catch_unwind(AssertUnwindSafe(move || crate::api::peer::service::close_stream(peer, id, true)));
    if zip { let _ = std::fs::remove_file(&src); }
});

let mut o = DataObject::new();
o.put_int("stream_id", id);
o.put_int("size", size);
o.put_string("name", &name);
o.put_string("mimetype", &mime);
o
