use std::time::Duration;
use tauri::ipc::Channel;
use tauri_plugin_updater::UpdaterExt;
use url::Url;

const RELEASES: &str = "https://github.com/Wonwayshon/jianpu-workbench/releases/download";
const MAX_BYTES: u64 = 300 * 1024 * 1024;

#[derive(Default)]
pub struct UpdateLock(tokio::sync::Mutex<()>);

#[derive(Clone, serde::Serialize)]
#[serde(tag = "stage", rename_all = "camelCase")]
pub enum Progress {
    Downloading { received: u64, total: u64 },
    Installing,
    Restarting,
}

#[tauri::command]
pub fn can_install_update() -> bool {
    option_env!("JIANPU_UPDATER_PUBLIC_KEY").is_some_and(|key| !key.is_empty())
        && cfg!(any(
            all(target_os = "macos", target_arch = "aarch64"),
            all(target_os = "windows", target_arch = "x86_64")
        ))
}

fn asset_name(version: &str) -> String {
    if cfg!(target_os = "macos") {
        format!("flute-key-lab-macos-arm64-{version}.app.tar.gz")
    } else {
        format!("flute-key-lab-windows-x64-{version}.exe")
    }
}

#[tauri::command]
pub async fn install_update(
    app: tauri::AppHandle,
    lock: tauri::State<'_, UpdateLock>,
    version: String,
    progress: Channel<Progress>,
) -> Result<(), String> {
    let _guard = lock.0.try_lock().map_err(|_| "已有更新正在安装")?;
    if !can_install_update() {
        return Err("此版本请通过发布页下载安装".into());
    }
    if version.len() > 24 || version.split('.').count() != 3
        || !version.split('.').all(|part| !part.is_empty() && part.bytes().all(|b| b.is_ascii_digit()))
    {
        return Err("更新版本无效".into());
    }
    let base = format!("{RELEASES}/v{version}");
    let manifest = Url::parse(&format!("{base}/latest.json")).map_err(|_| "更新地址无效")?;
    let updater = app.updater_builder()
        .endpoints(vec![manifest]).map_err(|_| "更新地址无效")?
        .timeout(Duration::from_secs(30))
        .build().map_err(|_| "无法启动更新器")?;
    let update = updater.check().await.map_err(|_| "无法读取签名更新，请重试或打开发布页")?
        .ok_or("没有可安装的更新")?;
    let url = format!("{base}/{}", asset_name(&version));
    if update.version != version || update.download_url.as_str() != url {
        return Err("更新版本或下载地址与发布信息不一致".into());
    }
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(20))
        .timeout(Duration::from_secs(600))
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() <= 4 && attempt.url().scheme() == "https"
                && matches!(attempt.url().host_str(), Some("release-assets.githubusercontent.com" | "objects.githubusercontent.com"))
                && attempt.url().port().is_none() && attempt.url().username().is_empty()
                && attempt.url().password().is_none()
            {
                attempt.follow()
            } else {
                attempt.error("Unexpected GitHub redirect")
            }
        }))
        .build().map_err(|_| "无法连接更新服务器")?;
    let mut response = client.get(url).send().await
        .and_then(reqwest::Response::error_for_status)
        .map_err(|_| "安装包下载失败，请重试")?;
    let total = response.content_length().unwrap_or(0);
    if total > MAX_BYTES {
        return Err("安装包超过大小限制".into());
    }
    let mut bytes = Vec::new();
    let mut last = std::time::Instant::now();
    let _ = progress.send(Progress::Downloading { received: 0, total });
    while let Some(chunk) = response.chunk().await.map_err(|_| "下载中断，请重试")? {
        if (bytes.len() + chunk.len()) as u64 > MAX_BYTES {
            return Err("安装包超过大小限制".into());
        }
        bytes.extend_from_slice(&chunk);
        if last.elapsed() >= Duration::from_millis(180) {
            let _ = progress.send(Progress::Downloading { received: bytes.len() as u64, total });
            last = std::time::Instant::now();
        }
    }
    let _ = progress.send(Progress::Installing);
    tauri::async_runtime::spawn_blocking(move || update.install(bytes)).await
        .map_err(|_| "安装更新失败")?
        .map_err(|error| format!("无法验证或安装更新：{error}"))?;
    let _ = progress.send(Progress::Restarting);
    app.restart();
}
