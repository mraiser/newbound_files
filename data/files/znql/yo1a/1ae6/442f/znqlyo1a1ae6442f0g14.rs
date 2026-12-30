fn err(message: String) -> DataObject {
    let mut out = DataObject::new();
    out.put_string("status", "err");
    out.put_string("msg", &message);
    out
}

// Windows: the share root is canonicalized to a \\?\ path, which skips the
// Win32 name rules, so these names would be created literally - and
// Explorer and most tools can then neither open nor delete them: device
// names (CON, NUL, COM1, ...; with any extension), a trailing dot or space,
// and the characters Windows reserves (: is also an NTFS stream).
fn windows_name_problem(name: &str) -> Option<String> {
    let base = name.split('.').next().unwrap_or("").trim_end().to_ascii_uppercase();
    let numbered = (base.starts_with("COM") || base.starts_with("LPT"))
        && base.len() == 4 && matches!(base.as_bytes()[3], b'1'..=b'9');
    if matches!(base.as_str(), "CON" | "PRN" | "AUX" | "NUL") || numbered {
        return Some(format!("'{}' is a reserved device name on Windows", name));
    }
    if name.ends_with('.') || name.ends_with(' ') {
        return Some(format!("'{}' ends with a dot or space, which Windows does not allow", name));
    }
    if name.chars().any(|c| matches!(c, '<' | '>' | ':' | '"' | '|' | '?' | '*')) {
        return Some(format!("'{}' contains a character Windows does not allow in names", name));
    }
    None
}

// Which share: a path that starts with "@<id>" names one of this device's
// shares (runtime/files/shares.json, written by files.share_save); any other
// path is in My share, runtime/files/shared, as it always was. Each share
// carries the groups that may view it and the groups that may change it.
let all = path.replace('\\', "/");
let (share, decoded) = if let Some(rest) = all.strip_prefix('@') {
    match rest.split_once('/') { Some((i, r)) => (i.to_string(), r.to_string()), None => (rest.to_string(), String::new()) }
} else { (String::new(), all.clone()) };
let mut view = DataArray::new();
let mut edit = DataArray::new();
let mut name = "My share".to_string();
let saved: DataArray = std::fs::read_to_string("runtime/files/shares.json").ok()
    .and_then(|t| std::panic::catch_unwind(|| DataObject::from_string(&t)).ok())
    .filter(|o| o.has("shares") && o.get_property("shares").is_array())
    .map(|o| o.get_array("shares")).unwrap_or_else(DataArray::new);
let mut record: Option<DataObject> = None;
for i in 0..saved.len() {
    let s = saved.get_object(i);
    if s.has("id") && s.get_string("id") == share { record = Some(s); }
}
let canonical_root = if share.is_empty() {
    if all.starts_with('@') { return err("A share needs a name after @".to_string()); }
    // The files app and its DAV adapter share one deliberately scoped root.
    // Create only this application-owned runtime directory, never a caller path.
    let root = Path::new("runtime/files/shared");
    if let Err(e) = std::fs::create_dir_all(root) {
        return err(format!("Cannot create files share root: {}", e));
    }
    view.push_string("files");
    edit.push_string("files-write");
    match std::fs::canonicalize(root) {
        Ok(p) => p,
        Err(e) => return err(format!("Cannot resolve files share root: {}", e))
    }
} else {
    if !share.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_') {
        return err(format!("No share is called {}", share));
    }
    let r = match &record { Some(r) => r.clone(), None => return err(format!("No share is called {}", share)) };
    name = r.get_string("name");
    // the share's own two groups (Security shows them on the people and devices in them)
    view.push_string(&format!("files_{}", share));
    edit.push_string(&format!("files_{}_edit", share));
    // A share's folder is the person's own: never created here. Gone = an error.
    match std::fs::canonicalize(r.get_string("path")) {
        Ok(p) if p.is_dir() => p,
        _ => return err(format!("The folder of {} is missing on this device", name)),
    }
};
// The groups saved with the share (extra ones for My share), then the share's own
let extra = |key: &str, into: &mut DataArray| {
    if let Some(r) = &record {
        if r.has(key) && r.get_property(key).is_array() {
            let a = r.get_array(key);
            for i in 0..a.len() {
                let g = a.get_property(i);
                if !g.is_string() { continue; }
                let gs = g.string();
                let mut have = false;
                for j in 0..into.len() { let h = into.get_property(j); if h.is_string() && h.string() == gs { have = true; } }
                if !have { into.push_string(&gs); }
            }
        }
    }
};
extra("view", &mut view);
extra("edit", &mut edit);

let mut rel = PathBuf::new();
if decoded.trim().is_empty() || decoded.trim() == "." {
    // Empty means the shared root itself.
}
else {
    if decoded.chars().any(|c| c == '\0' || c.is_control()) {
        return err("Path contains a forbidden character".to_string());
    }
    // Do not let PathBuf normalization turn an ambiguous URL into another
    // resource: repeated separators and leading dot components are rejected
    // explicitly, consistently for sources and parsed Destination paths.
    if decoded.starts_with('/') || decoded.starts_with("./") || decoded.contains("//") {
        return err("Absolute, empty, and leading-dot path components are forbidden".to_string());
    }
    for component in Path::new(&decoded).components() {
        match component {
            Component::Normal(s) => {
                if cfg!(windows) {
                    if let Some(why) = windows_name_problem(&s.to_string_lossy()) { return err(why); }
                }
                rel.push(s)
            },
            _ => return err("Absolute paths, '.', '..' and platform prefixes are forbidden".to_string())
        }
    }
    if rel.as_os_str().is_empty() {
        return err("Path does not name a resource below the share root".to_string());
    }
}

// Inspect every existing component without following symlinks. This applies to
// reads as well as writes, and catches links in intermediate parent folders.
let mut probe = canonical_root.clone();
for component in rel.components() {
    probe.push(component.as_os_str());
    if let Ok(md) = std::fs::symlink_metadata(&probe) {
        if md.file_type().is_symlink() {
            return err("Symbolic links are not served by the files share".to_string());
        }
    }
}

let full = canonical_root.join(&rel);
let mut out = DataObject::new();
out.put_string("status", "ok");
out.put_string("path", &full.to_string_lossy());
// '/' on every OS: a Windows PathBuf joins with '\', which leaked into
// DAV hrefs (wintest%5Csub) and list_dir paths
let relative = rel.components().map(|c| c.as_os_str().to_string_lossy().to_string()).collect::<Vec<_>>().join("/");
out.put_string("relative", &relative);
// the share, and the path as callers address it ("@photos/2024", "docs")
let prefix = if share.is_empty() { String::new() } else { format!("@{}", share) };
let qualified = if prefix.is_empty() { relative.clone() } else if relative.is_empty() { prefix.clone() } else { format!("{}/{}", prefix, relative) };
out.put_string("share", &share);
out.put_string("share_name", &name);
out.put_string("qualified", &qualified);
out.put_array("view", view);
out.put_array("edit", edit);
out.put_string("root", &canonical_root.to_string_lossy());
out.put_boolean("exists", full.exists());
out.put_boolean("isdir", full.is_dir());
out