use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::UNIX_EPOCH;
use tauri::Manager;

const MAX_TEXT_BYTES: usize = 25 * 1024 * 1024;
const MAX_BLOB_BYTES: usize = 80 * 1024 * 1024;
const ALLOWED_PREFIXES: &[&str] = &[
    "scores",
    "files",
    "recovery",
    "concerts/plans",
    "concerts/files",
    "concerts/dav",
    "meta",
];
static TMP_SEQ: AtomicU64 = AtomicU64::new(1);

#[derive(serde::Serialize)]
pub struct VaultEntry {
    pub path: String,
    pub size: u64,
    pub mtime: u64,
}

fn valid_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 120
        && name != "."
        && name != ".."
        && !name.contains("..")
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
}

fn safe_prefix(root: &Path, prefix: &str) -> Result<PathBuf, String> {
    if !ALLOWED_PREFIXES.contains(&prefix) {
        return Err("无效的存储目录".into());
    }
    Ok(root.join(prefix))
}

fn safe_path(root: &Path, rel: &str) -> Result<PathBuf, String> {
    let (prefix, name) = rel.rsplit_once('/').ok_or("无效的存储路径")?;
    if !ALLOWED_PREFIXES.contains(&prefix) || !valid_name(name) {
        return Err("无效的存储路径".into());
    }
    Ok(root.join(prefix).join(name))
}

fn vault_root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|_| "无法定位应用数据目录")?
        .join("vault");
    fs::create_dir_all(&dir).map_err(|e| format!("无法初始化本地目录：{e}"))?;
    Ok(dir)
}

fn write_atomic(target: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = target.parent().ok_or("无效的目标目录")?;
    fs::create_dir_all(parent).map_err(|e| format!("无法创建目录：{e}"))?;
    let name = target
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or("无效的文件名")?;
    let seq = TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let tmp = parent.join(format!(".{name}.tmp.{}.{seq}", std::process::id()));
    fs::write(&tmp, bytes).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("写入本机文件失败：{e}")
    })?;
    if let Err(err) = fs::rename(&tmp, target) {
        // Windows rename fails if the destination already exists.
        if cfg!(windows) && target.exists() {
            let _ = fs::remove_file(target);
            if fs::rename(&tmp, target).is_ok() {
                return Ok(());
            }
        }
        let _ = fs::remove_file(&tmp);
        return Err(format!("保存本机文件失败：{err}"));
    }
    Ok(())
}

fn list_in(root: &Path, prefix: &str) -> Result<Vec<VaultEntry>, String> {
    let dir = safe_prefix(root, prefix)?;
    if !dir.is_dir() {
        return Ok(Vec::new());
    }
    let mut entries = Vec::new();
    for item in fs::read_dir(&dir).map_err(|e| format!("读取目录失败：{e}"))? {
        let Ok(entry) = item else { continue };
        let name = entry.file_name();
        let Some(name) = name.to_str() else { continue };
        if name.starts_with('.') || !valid_name(name) {
            continue;
        }
        let Ok(meta) = entry.metadata() else { continue };
        if !meta.is_file() {
            continue;
        }
        let mtime = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        entries.push(VaultEntry {
            path: format!("{prefix}/{name}"),
            size: meta.len(),
            mtime,
        });
    }
    Ok(entries)
}

#[tauri::command]
pub fn vault_list(app: tauri::AppHandle, prefix: String) -> Result<Vec<VaultEntry>, String> {
    list_in(&vault_root(&app)?, &prefix)
}

#[tauri::command]
pub fn vault_read_text(app: tauri::AppHandle, path: String) -> Result<Option<String>, String> {
    let target = safe_path(&vault_root(&app)?, &path)?;
    match fs::read_to_string(&target) {
        Ok(text) => Ok(Some(text)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("读取本机文件失败：{e}")),
    }
}

#[tauri::command]
pub fn vault_write_text(app: tauri::AppHandle, path: String, text: String) -> Result<(), String> {
    if text.len() > MAX_TEXT_BYTES {
        return Err("文本数据超过 25 MB 限制".into());
    }
    let target = safe_path(&vault_root(&app)?, &path)?;
    write_atomic(&target, text.as_bytes())
}

#[tauri::command]
pub fn vault_read_bytes(
    app: tauri::AppHandle,
    path: String,
) -> Result<tauri::ipc::Response, String> {
    let target = safe_path(&vault_root(&app)?, &path)?;
    match fs::read(&target) {
        Ok(bytes) => {
            if bytes.len() > MAX_BLOB_BYTES {
                return Err("原文件超过 80 MB 限制".into());
            }
            Ok(tauri::ipc::Response::new(bytes))
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Err("NOT_FOUND".into()),
        Err(e) => Err(format!("读取原文件失败：{e}")),
    }
}

#[tauri::command]
pub fn vault_write_bytes(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<(), String> {
    let path = request
        .headers()
        .get("x-vault-path")
        .and_then(|v| v.to_str().ok())
        .ok_or("缺少存储路径")?;
    let target = safe_path(&vault_root(&app)?, path)?;
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("仅支持二进制写入".into());
    };
    if bytes.len() > MAX_BLOB_BYTES {
        return Err("原文件超过 80 MB 限制".into());
    }
    write_atomic(&target, bytes)
}

#[tauri::command]
pub fn vault_remove(app: tauri::AppHandle, path: String) -> Result<bool, String> {
    let target = safe_path(&vault_root(&app)?, &path)?;
    match fs::remove_file(&target) {
        Ok(()) => Ok(true),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(format!("删除本机文件失败：{e}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vault_path_validation_and_atomic_roundtrip() {
        let root = std::env::temp_dir().join(format!("flute-vault-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        for bad in [
            "../etc/passwd",
            "scores/../files/a",
            "scores/..",
            "scores/a/b",
            "unknown/a.json",
            "files/bad name.pdf",
            "/etc/passwd",
        ] {
            assert!(safe_path(&root, bad).is_err(), "should reject {bad}");
        }
        let p = safe_path(&root, "scores/score-1.json").unwrap();
        write_atomic(&p, br#"{"ok":1}"#).unwrap();
        assert_eq!(fs::read_to_string(&p).unwrap(), r#"{"ok":1}"#);
        let listed = list_in(&root, "scores").unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].path, "scores/score-1.json");
        assert_eq!(listed[0].size, 8);
        fs::remove_file(&p).unwrap();
        assert!(list_in(&root, "scores").unwrap().is_empty());
        let _ = fs::remove_dir_all(&root);
    }
}
