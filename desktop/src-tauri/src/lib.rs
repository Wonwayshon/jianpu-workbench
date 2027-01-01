use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use std::{collections::{BTreeMap, BTreeSet}, sync::Mutex, time::Duration};
use tauri::{Manager, WebviewWindow};
use url::Url;

mod updates;
mod vault;

const TOKEN: &str = "__FLUTE_STORED_CREDENTIAL__";
const SERVICE: &str = "wang.weixuan.flutekeylab.credentials.v1";
const ERHU_OVERLAY: &str = "erhu-overlay";
const METRONOME_OVERLAY: &str = "metronome-overlay";
struct State { credentials: Mutex<()>, slots: tokio::sync::Semaphore, client: reqwest::Client }
#[derive(Clone, Serialize, Deserialize)]
struct Credential { id: String, kind: String, url: String, user: String, secret: String }
#[derive(Serialize)]
struct CredentialInfo { id: String, kind: String, url: String, user: String }
impl Credential { fn info(&self) -> CredentialInfo { CredentialInfo {id:self.id.clone(),kind:self.kind.clone(),url:self.url.clone(),user:self.user.clone()} } }
fn endpoint(text: &str) -> Result<Url, String> {
    if text.len()>2048 || text.contains(['\r','\n']) { return Err("地址无效".into()); }
    let url=Url::parse(text).map_err(|_|"地址无效")?;
    if url.scheme()!="https" || url.host_str().is_none() || !url.username().is_empty() || url.password().is_some() || url.fragment().is_some() {return Err("需要不含账号或片段的 HTTPS 地址".into());}
    Ok(url)
}
fn allowed(base: &Url, actual: &Url, kind: &str) -> bool {
    let raw=actual.path().to_ascii_lowercase();
    if ["%2e","%2f","%5c"].iter().any(|s|raw.contains(s)) {return false;}
    if base.origin()!=actual.origin() {return false;}
    if kind=="bearer" {return base==actual;}
    actual.path()==base.path() || actual.path().starts_with(&format!("{}/",base.path().trim_end_matches('/')))
}
fn entry(id: &str) -> Result<keyring::Entry,String> {
    if !(id=="webdav" || id.starts_with("ocr-")) || id.len()>85 || !id.chars().all(|c|c.is_ascii_alphanumeric()||c=='-'||c=='_') {return Err("凭据标识无效".into());}
    keyring::Entry::new(SERVICE,id).map_err(|_|"无法访问系统凭据存储".into())
}
fn read_credential(id: &str) -> Result<Credential,String> {
    let secret=entry(id)?.get_password().map_err(|_|"凭据不可用，请重新填写并保存")?;
    serde_json::from_str(&secret).map_err(|_|"凭据内容损坏".into())
}
fn index_path(app: &tauri::AppHandle) -> Result<std::path::PathBuf,String> {let dir=app.path().app_data_dir().map_err(|_|"无法访问应用目录")?;std::fs::create_dir_all(&dir).map_err(|_|"无法创建应用目录")?;Ok(dir.join("credential-ids.json"))}
fn ids(app: &tauri::AppHandle) -> Result<Vec<String>,String> {
    let path=index_path(app)?;if !path.exists(){return Ok(vec![]);}
    let bytes=std::fs::read(path).map_err(|_|"读取凭据索引失败")?;if bytes.len()>32000{return Err("凭据索引过大".into());}
    serde_json::from_slice(&bytes).map_err(|_|"凭据索引损坏".into())
}
fn save_ids(app:&tauri::AppHandle,values:&[String])->Result<(),String>{
    let path=index_path(app)?;let temp=path.with_extension("tmp");
    std::fs::write(&temp,serde_json::to_vec(values).map_err(|_|"索引保存失败")?).map_err(|_|"索引保存失败")?;
    // Windows cannot rename over an existing file. The index contains IDs only, never secrets.
    if cfg!(windows) && path.exists(){std::fs::remove_file(&path).map_err(|_|"索引更新失败")?;}
    std::fs::rename(temp,path).map_err(|_|"索引更新失败".into())
}
#[tauri::command]
fn credential_list(app:tauri::AppHandle,state:tauri::State<State>)->Result<Vec<CredentialInfo>,String>{
    let _guard=state.credentials.lock().map_err(|_|"凭据存储忙")?;
    Ok(ids(&app)?.into_iter().filter_map(|id|read_credential(&id).ok().map(|c|c.info())).collect())
}
#[tauri::command]
fn credential_store(app:tauri::AppHandle,state:tauri::State<State>,id:String,kind:String,url:String,user:String,secret:String)->Result<CredentialInfo,String>{
    let _guard=state.credentials.lock().map_err(|_|"凭据存储忙")?;
    let url=endpoint(&url)?.to_string();let target=entry(&id)?;
    if !["bearer","basic"].contains(&kind.as_str()) || user.len()>512 || secret.is_empty(){return Err("凭据参数无效".into());}
    if secret==TOKEN {let old=read_credential(&id)?;if old.url!=url||old.user!=user||old.kind!=kind{return Err("地址或账号已变更，请重新填写密码".into());}return Ok(old.info());}
    let value=Credential{id:id.clone(),kind,url,user,secret};let packed=serde_json::to_string(&value).map_err(|_|"凭据保存失败")?;
    if packed.len()>2400{return Err("凭据过长，无法放入系统安全存储".into());}
    let mut all=ids(&app)?;if !all.contains(&id){if all.len()>=100{return Err("凭据配置过多".into());}all.push(id);}
    target.set_password(&packed).map_err(|_|"系统凭据保存失败，请检查钥匙串或凭据管理器权限")?;save_ids(&app,&all)?;Ok(value.info())
}
#[tauri::command]
fn credential_remove(app:tauri::AppHandle,state:tauri::State<State>,id:String)->Result<(),String>{
    let _guard=state.credentials.lock().map_err(|_|"凭据存储忙")?;
    match entry(&id)?.delete_credential(){Ok(())|Err(keyring::Error::NoEntry)=>{},Err(_)=>return Err("系统凭据删除失败".into())}
    let mut all=ids(&app)?;all.retain(|v|v!=&id);save_ids(&app,&all)
}
fn authorize(state:&State,target:&Url,headers:&mut BTreeMap<String,String>)->Result<(),String>{
    let key=headers.keys().find(|k|k.eq_ignore_ascii_case("X-Flute-Credential")).cloned();
    if let Some(key)=key {let id=headers.remove(&key).unwrap();let _guard=state.credentials.lock().map_err(|_|"凭据存储忙")?;let value=read_credential(&id)?;
        if !allowed(&endpoint(&value.url)?,target,&value.kind){return Err("请求地址与保存凭据的服务不匹配".into());}
        headers.retain(|k,_|!k.eq_ignore_ascii_case("Authorization"));headers.insert("Authorization".into(),if value.kind=="bearer"{format!("Bearer {}",value.secret)}else{format!("Basic {}",STANDARD.encode(format!("{}:{}",value.user,value.secret)))});
    }Ok(())
}
fn http_client() -> reqwest::Result<reqwest::Client> {
    reqwest::Client::builder()
        .user_agent(concat!("JianpuWorkbench/",env!("CARGO_PKG_VERSION")))
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(250))
        .connect_timeout(Duration::from_secs(20))
        .build()
}
#[derive(Serialize)]
struct HttpResponse {status:u16,headers:BTreeMap<String,String>,body:String}
#[tauri::command]
async fn http_request(state:tauri::State<'_,State>,method:String,url:String,mut headers:BTreeMap<String,String>,body_text:Option<String>,body_base64:Option<String>,max_bytes:usize,update_check:Option<bool>)->Result<HttpResponse,String>{
    let _slot=state.slots.try_acquire().map_err(|_|"同时请求过多，请稍后重试")?;
    if !["GET","HEAD","PUT","POST","DELETE","MKCOL","PROPFIND"].contains(&method.as_str()) || max_bytes==0 || max_bytes>300*1024*1024{return Err("请求参数无效".into());}
    let url=endpoint(&url)?;authorize(&state,&url,&mut headers)?;
    if headers.len()>50{return Err("请求头过多".into());}
    // reqwest snapshots system proxy settings when building the client.
    let client = if update_check == Some(true) {
        http_client().map_err(|_| "无法创建更新连接")?
    } else {
        state.client.clone()
    };
    let mut req=client.request(reqwest::Method::from_bytes(method.as_bytes()).map_err(|_|"请求方法无效")?,url);
    for (k,v) in headers {if ["host","connection","content-length","transfer-encoding","cookie"].contains(&k.to_ascii_lowercase().as_str())||k.len()>80||v.len()>12000||v.contains(['\r','\n']){return Err("请求头无效".into());}req=req.header(k,v);}
    if let Some(data)=body_base64 {if data.len()>400*1024*1024{return Err("上传内容过大".into());}req=req.body(STANDARD.decode(data).map_err(|_|"上传内容无效")?);}else if let Some(text)=body_text{if text.len()>40*1024*1024{return Err("请求文字过大".into());}req=req.body(text);}
    let mut res=req.send().await.map_err(|_|"HTTPS 请求失败，请检查地址、网络和证书")?;let status=res.status().as_u16();
    if res.content_length().is_some_and(|n|n>max_bytes as u64){return Err("响应超过大小限制".into());}
    let headers=res.headers().iter().filter_map(|(k,v)|v.to_str().ok().map(|v|(k.to_string(),v.to_string()))).collect();let mut bytes=Vec::new();
    while let Some(chunk)=res.chunk().await.map_err(|_|"下载中断")?{if bytes.len()+chunk.len()>max_bytes{return Err("响应超过大小限制".into());}bytes.extend_from_slice(&chunk);}
    Ok(HttpResponse{status,headers,body:STANDARD.encode(bytes)})
}
#[tauri::command]
async fn lan_transfer(app: tauri::AppHandle, action: String, id: String) -> Result<serde_json::Value, String> {
    let fail = |e: anyhow::Error| format!("{e:#}");
    match action.as_str() {
        "send" => {
            let file = rfd::AsyncFileDialog::new().set_title("选择要发送的曲谱")
                .add_filter("PDF 或图片", &["pdf","png","jpg","jpeg","webp","heic","heif","avif","gif","tif","tiff","bmp"]).pick_file().await;
            let Some(file) = file else { return Ok(false.into()) };
            jianpu_lan::send(&id, &file.file_name(), file.path()).await.map_err(fail)?;
            Ok(true.into())
        }
        "save" => {
            let (name, source) = jianpu_lan::received(&id).await.map_err(fail)?;
            let Some(file) = rfd::AsyncFileDialog::new().set_file_name(name).save_file().await else { return Ok(false.into()) };
            tokio::fs::copy(source.to_path_buf(), file.path()).await.map_err(|e| e.to_string())?;
            Ok(true.into())
        }
        _ => {
            let dir = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
            let cache = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("lan");
            let alias = std::env::var("COMPUTERNAME").or_else(|_| std::env::var("HOSTNAME")).unwrap_or_else(|_| std::env::consts::OS.into());
            jianpu_lan::control(&action, &id, dir, cache, alias).await.map_err(fail)
        }
    }
}
struct ExportTarget(Mutex<Option<std::path::PathBuf>>);
struct PendingShare(Mutex<Option<String>>);

fn extract_share_code(raw: &str) -> Option<String> {
    let parsed = Url::parse(raw).ok()?;
    if parsed.scheme() != "flutekeylab" || parsed.host_str() != Some("import") {
        return None;
    }
    let candidate = parsed
        .query_pairs()
        .find(|(k, _)| k == "code")
        .map(|(_, v)| v.into_owned())
        .or_else(|| parsed.fragment().and_then(|f| decode_percent(f).ok()))?;
    let trimmed = candidate.trim();
    if trimmed.is_empty() || trimmed.len() > 100_000 {
        return None;
    }
    if trimmed.contains("DTZJ1:") || trimmed.contains("DTZJ1B:") {
        Some(trimmed.to_string())
    } else {
        None
    }
}

#[tauri::command]
fn take_incoming_share(pending: tauri::State<'_, PendingShare>) -> Option<String> {
    pending.0.lock().ok()?.take()
}

fn decode_percent(raw:&str)->Result<String,String>{
    let bytes=raw.as_bytes();
    let mut out=Vec::with_capacity(bytes.len());
    let mut i=0;
    while i<bytes.len(){
        if bytes[i]==b'%'{
            if i+2>=bytes.len(){return Err("导出路径编码无效".into());}
            let hex=std::str::from_utf8(&bytes[i+1..i+3]).map_err(|_|"导出路径编码无效")?;
            let val=u8::from_str_radix(hex,16).map_err(|_|"导出路径编码无效")?;
            out.push(val);i+=3;
        }else{out.push(bytes[i]);i+=1;}
    }
    String::from_utf8(out).map_err(|_|"导出路径编码无效".into())
}

fn sanitize_export_relpath(raw:&str)->Result<std::path::PathBuf,String>{
    let decoded=decode_percent(raw)?;
    let parts:Vec<&str>=decoded.split('/').collect();
    if parts.is_empty()||parts.len()>2{return Err("导出路径层级无效".into());}
    let mut rel=std::path::PathBuf::new();
    for seg in parts{
        if seg.is_empty()||seg=="."||seg==".."||seg.starts_with('.')||seg.len()>180
            ||seg.chars().any(|c|matches!(c,'\\'|'/'|':'|'*'|'?'|'"'|'<'|'>'|'|'|'\0')||c.is_control())
        {
            return Err("导出文件名包含不允许的字符".into());
        }
        rel.push(seg);
    }
    Ok(rel)
}

#[tauri::command]
async fn pick_export_dir(target:tauri::State<'_,ExportTarget>)->Result<Option<String>,String>{
    let Some(dir)=rfd::AsyncFileDialog::new().set_title("选择导出文件夹").pick_folder().await else {return Ok(None)};
    let path=dir.path().to_path_buf();
    let name=path.file_name().and_then(|n|n.to_str()).unwrap_or("已选目录").to_string();
    *target.0.lock().map_err(|_|"导出状态不可用")?=Some(path);
    Ok(Some(name))
}

#[tauri::command]
fn clear_export_dir(target:tauri::State<'_,ExportTarget>)->Result<(),String>{
    *target.0.lock().map_err(|_|"导出状态不可用")?=None;
    Ok(())
}

#[tauri::command]
fn write_export_file(target:tauri::State<'_,ExportTarget>,request:tauri::ipc::Request<'_>)->Result<bool,String>{
    let root=target.0.lock().map_err(|_|"导出状态不可用")?.clone().ok_or("请先选择导出目录")?;
    let header=request.headers().get("x-export-relpath").and_then(|v|v.to_str().ok()).ok_or("缺少导出文件名")?;
    let rel=sanitize_export_relpath(header)?;
    let bytes=match request.body(){
        tauri::ipc::InvokeBody::Raw(v)=>v.as_slice(),
        _=>return Err("导出内容无效".into()),
    };
    if bytes.len()>100*1024*1024{return Err("单个文件超过 100 MB 导出限制".into());}
    let dest=root.join(&rel);
    if let Some(parent)=dest.parent(){
        std::fs::create_dir_all(parent).map_err(|_|"无法创建曲目文件夹，请检查目录权限")?;
    }
    std::fs::write(&dest,bytes).map_err(|_|"写入文件失败，请检查磁盘空间与权限")?;
    Ok(true)
}

#[tauri::command]
async fn save_file(name:String,data:String)->Result<bool,String>{
    if data.len()>400*1024*1024{return Err("导出内容超过大小限制".into());}
    let bytes=STANDARD.decode(data).map_err(|_|"导出内容无效")?;
    let name=name.rsplit(['/', '\\']).next().unwrap_or("乐谱.txt");
    if let Some(file)=rfd::AsyncFileDialog::new().set_file_name(name).save_file().await {file.write(&bytes).await.map_err(|_|"文件保存失败，请检查位置和空间")?;return Ok(true)}Ok(false)
}
#[tauri::command]
fn copy_text(text:String)->Result<(),String>{if text.len()>8*1024*1024{return Err("复制内容过大".into());}arboard::Clipboard::new().and_then(|mut c|c.set_text(text)).map_err(|_|"无法写入剪贴板".into())}
#[tauri::command]
fn read_clipboard()->Result<String,String>{let text=arboard::Clipboard::new().and_then(|mut c|c.get_text()).map_err(|_|"无法读取剪贴板")?;if text.len()>8*1024*1024{return Err("剪贴板内容过大".into());}Ok(text)}
#[tauri::command]
fn print_score(window:WebviewWindow)->Result<(),String>{window.print().map_err(|_|"无法打开系统打印".into())}
#[tauri::command]
fn set_theme(window:WebviewWindow,mode:String)->Result<(),String>{
    let theme=match mode.as_str(){"dark"=>Some(tauri::Theme::Dark),"light"=>Some(tauri::Theme::Light),"system"=>None,_=>return Err("不支持的显示模式".into())};
    window.set_theme(theme).map_err(|_|"无法切换窗口主题".into())
}
#[tauri::command]
fn set_immersive(window:WebviewWindow,on:bool)->Result<(),String>{window.set_fullscreen(on).map_err(|_|"无法切换全屏".into())}
#[tauri::command]
fn open_external(url:String)->Result<(),String>{endpoint(&url)?;webbrowser::open(&url).map_err(|_|"无法打开系统浏览器".into())}

fn valid_tuning_rows(rows: &[[String; 3]]) -> bool {
    let mut labels = BTreeSet::new();
    let valid_degree = |degree: &str| {
        let mut chars = degree.chars().peekable();
        for _ in 0..2 {
            if matches!(chars.peek(), Some('♯' | '♭')) { chars.next(); }
        }
        matches!(chars.next(), Some('1'..='7'))
            && matches!(chars.next(), None | Some('\u{0323}' | '\u{0307}'))
            && chars.next().is_none()
    };
    !rows.is_empty() && rows.len() <= 14 && rows.iter().all(|[label, inner, outer]| {
        let mut key = label.strip_prefix("1=").unwrap_or_default().chars();
        let valid_key = label == "二泉调" || (matches!(key.next(), Some('A'..='G'))
            && matches!(key.next(), None | Some('♯' | '♭')) && key.next().is_none());
        valid_key && labels.insert(label) && valid_degree(inner) && valid_degree(outer)
    })
}

// macOS manages other apps' full-screen Spaces separately from ordinary desktops.
fn configure_overlay_spaces(window: &WebviewWindow) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    {
        use objc2_app_kit::{NSWindow, NSWindowCollectionBehavior as Behavior};
        let overlay = window.clone();
        window.run_on_main_thread(move || {
            if let Ok(ptr) = overlay.ns_window() {
                // Tauri owns this live NSWindow; AppKit access stays on the main thread.
                let native = unsafe { &*ptr.cast::<NSWindow>() };
                let mut flags = native.collectionBehavior();
                flags.remove(Behavior::FullScreenPrimary | Behavior::FullScreenNone
                    | Behavior::Primary | Behavior::Auxiliary);
                native.setCollectionBehavior(flags | Behavior::FullScreenAuxiliary | Behavior::CanJoinAllApplications);
            }
        })?;
    }
    #[cfg(not(target_os = "macos"))]
    let _ = window;
    Ok(())
}

#[tauri::command]
async fn show_erhu_overlay(main: WebviewWindow, rows: Vec<[String; 3]>, dark: bool, only_if_open: Option<bool>) -> Result<&'static str, String> {
    let failed = |_| "无法显示弦法悬浮窗".to_string();
    if !valid_tuning_rows(&rows) { return Err("弦法数据不正确".into()); }
    let app = main.app_handle();
    let only_if_open = only_if_open.unwrap_or(false);
    let page = "erhu-overlay.html";
    let url = main.url().map_err(failed)?.join(page).map_err(|_| "悬浮窗地址无效")?;
    let compact = cfg!(target_os = "macos");
    let (width, height) = if compact {
        // 25px header, 25px per row, and 3px bottom padding in erhu-overlay.html.
        (176.0, 28.0 + 25.0 * rows.len().min(9) as f64)
    } else {
        (242.0, (52.0 + 34.0 * rows.len() as f64).min(426.0))
    };
    let data = serde_json::to_string(&(rows, dark, compact)).map_err(|_| "无法读取弦法数据")?;
    let assign = format!("window.erhuTuning = {data};");
    let theme = Some(if dark { tauri::Theme::Dark } else { tauri::Theme::Light });
    if let Some(overlay) = app.get_webview_window(ERHU_OVERLAY) {
        overlay.eval(format!("{assign} window.dispatchEvent(new Event('erhu-tuning'));")).map_err(failed)?;
        overlay.set_theme(theme).map_err(failed)?;
        overlay.set_size(tauri::LogicalSize::new(width, height)).map_err(failed)?;
        if only_if_open { return Ok("updated"); }
        overlay.show().map_err(failed)?;
    } else {
        if only_if_open { return Ok("closed"); }
        let window = tauri::WebviewWindowBuilder::new(app, ERHU_OVERLAY, tauri::WebviewUrl::App(page.into()))
            .title("二胡弦法")
            .inner_size(width, height)
            .decorations(!compact)
            .always_on_top(true)
            .visible_on_all_workspaces(true)
            .skip_taskbar(true)
            .focused(false)
            .minimizable(false)
            .resizable(false)
            .theme(theme)
            .initialization_script(format!("window.erhuTuning ??= {data};"))
            .on_navigation(move |target| *target == url)
            .build().map_err(failed)?;
        configure_overlay_spaces(&window).map_err(failed)?;
    }
    Ok("shown")
}

#[derive(Deserialize, Serialize)]
struct MetronomeSettings {
    tempo: u16,
    time: String,
    pattern: String,
    accent: bool,
    #[serde(default)]
    sound: String,
}

#[tauri::command]
async fn show_metronome_overlay(
    main: WebviewWindow, settings: MetronomeSettings, dark: bool,
) -> Result<&'static str, String> {
    if !(30..=240).contains(&settings.tempo) || settings.time.len() > 5 || settings.pattern.len() > 30
        || !matches!(settings.sound.as_str(), "" | "digital" | "wood" | "mechanical" | "soft")
    {
        return Err("节拍设置无效".into());
    }
    let failed = |_| "无法显示节拍器悬浮窗".to_string();
    let app = main.app_handle();
    let page = "metronome-overlay.html";
    let url = main.url().map_err(failed)?.join(page).map_err(|_| "悬浮窗地址无效")?;
    let data = serde_json::json!({"settings": settings, "dark": dark});
    if let Some(overlay) = app.get_webview_window(METRONOME_OVERLAY) {
        overlay.eval(format!("window.applyMetronomeWindow?.({data});")).map_err(failed)?;
        overlay.show().map_err(failed)?;
    } else {
        let mut builder = tauri::WebviewWindowBuilder::new(app, METRONOME_OVERLAY, tauri::WebviewUrl::App(page.into()))
            .title("节拍器")
            .inner_size(232.0, 108.0)
            .decorations(false)
            .always_on_top(true)
            .visible_on_all_workspaces(true)
            .skip_taskbar(true)
            .minimizable(false)
            .resizable(false)
            .background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled)
            .initialization_script(format!("window.metronomeWindow = {data};"))
            .on_navigation(move |target| *target == url);
        if let Ok(Some(monitor)) = main.current_monitor() {
            let scale = monitor.scale_factor();
            builder = builder.position(monitor.position().x as f64 / scale + 24.0, monitor.position().y as f64 / scale + 96.0);
        }
        let window = builder.build().map_err(failed)?;
        configure_overlay_spaces(&window).map_err(failed)?;
    }
    Ok("shown")
}

#[tauri::command]
fn erhu_overlay_action(window: WebviewWindow, action: &str, height: Option<u32>) -> Result<(), String> {
    let result = match action {
        "drag" => window.start_dragging(),
        "close" => window.close(),
        "resize" if window.label() == METRONOME_OVERLAY => {
            let height = height.ok_or("缺少悬浮窗高度")?.clamp(80, 600) as f64;
            window.set_size(tauri::LogicalSize::new(232.0, height))
        }
        _ => return Err("不支持的悬浮窗操作".into()),
    };
    result.map_err(|_| "无法操作弦法悬浮窗".into())
}

pub fn run(){
    let commands: fn(tauri::ipc::Invoke<tauri::Wry>) -> bool = tauri::generate_handler![credential_list,credential_store,credential_remove,http_request,save_file,pick_export_dir,write_export_file,clear_export_dir,take_incoming_share,lan_transfer,copy_text,read_clipboard,print_score,set_theme,set_immersive,open_external,show_erhu_overlay,show_metronome_overlay,erhu_overlay_action,updates::can_install_update,updates::install_update,vault::vault_list,vault::vault_read_text,vault::vault_write_text,vault::vault_read_bytes,vault::vault_write_bytes,vault::vault_remove];
    let mut builder = tauri::Builder::default();
    if updates::can_install_update() {
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    }
    let initial_share = std::env::args().skip(1).find_map(|arg| extract_share_code(&arg));
    let app = builder
    .manage(updates::UpdateLock::default())
    .manage(ExportTarget(Mutex::new(None)))
    .manage(PendingShare(Mutex::new(initial_share)))
    .manage(State {credentials:Mutex::new(()),slots:tokio::sync::Semaphore::new(4),client:http_client().expect("HTTPS client")})
    .setup(|app|{tauri::WebviewWindowBuilder::new(app,"main",tauri::WebviewUrl::App("index.html".into())).title("笛调之间").inner_size(1280.0,840.0).min_inner_size(760.0,540.0)
        .disable_drag_drop_handler()
        .background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled)
        .on_navigation(|url|url.scheme()=="tauri"||url.host_str()==Some("tauri.localhost")||(cfg!(debug_assertions)&&[Some("localhost"),Some("127.0.0.1")].contains(&url.host_str())&&url.port()==Some(1420)))
        .build()?;Ok(())})
    .on_window_event(|window, event| {
        if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
            for label in [ERHU_OVERLAY, METRONOME_OVERLAY] {
                if let Some(overlay) = window.app_handle().get_webview_window(label) {
                    let _ = overlay.close();
                }
            }
        }
    })
    .invoke_handler(move |invoke| {
        let overlay_action = invoke.message.command() == "erhu_overlay_action";
        match invoke.message.webview_ref().label() {
            "main" if !overlay_action => commands(invoke),
            ERHU_OVERLAY if overlay_action && cfg!(target_os = "macos") => commands(invoke),
            METRONOME_OVERLAY if overlay_action => commands(invoke),
            _ => false,
        }
    })
    .build(tauri::generate_context!()).expect("desktop application");
    app.run(|handle, event| {
        #[cfg(any(target_os = "macos", target_os = "ios"))]
        if let tauri::RunEvent::Opened { urls } = event {
            if let Some(code) = urls.iter().find_map(|u| extract_share_code(u.as_str())) {
                if let Ok(mut guard) = handle.state::<PendingShare>().0.lock() {
                    *guard = Some(code);
                }
                if let Some(main) = handle.get_webview_window("main") {
                    let _ = main.unminimize();
                    let _ = main.show();
                    let _ = main.set_focus();
                    let _ = main.eval("window.__nativeIncomingShare && window.__nativeIncomingShare()");
                }
            }
        }
        #[cfg(not(any(target_os = "macos", target_os = "ios")))]
        let _ = (handle, event);
    });
}

#[cfg(test)]
mod tests {use super::*;
 #[test]
 fn tuning_rows_validate_notes_and_reject_duplicate_keys() {
     let row = ["1=F♯".into(), "♯5\u{0323}".into(), "♭3\u{0307}".into()];
     assert!(valid_tuning_rows(&[row.clone(), ["二泉调".into(), "1".into(), "5".into()]]));
     assert!(!valid_tuning_rows(&[row.clone(), row]));
     assert!(!valid_tuning_rows(&[["1=C".into(), "8".into(), "5".into()]]));
     assert!(!valid_tuning_rows(&[]));
 }
 #[test]fn endpoint_policy(){assert!(endpoint("http://service.test/a").is_err());assert!(endpoint("https://user:pass@service.test/a").is_err());assert!(endpoint("https://service.test/a#b").is_err());}
 #[test]fn credential_boundaries(){let root=endpoint("https://service.test/dav/").unwrap();for t in ["https://other.test/dav/file","https://service.test/dav2/file","https://service.test:444/dav/file","https://service.test/dav/../outside","https://service.test/dav/a%2fb"]{assert!(!allowed(&root,&endpoint(t).unwrap(),"basic"));}assert!(allowed(&root,&endpoint("https://service.test/dav/file").unwrap(),"basic"));let api=endpoint("https://service.test/chat").unwrap();assert!(allowed(&api,&api,"bearer"));assert!(!allowed(&api,&endpoint("https://service.test/chat/other").unwrap(),"bearer"));}
 #[test]fn export_relpath_policy(){
     assert!(sanitize_export_relpath("%E6%99%B4%E9%9B%AF%E6%9B%B2/%E6%99%B4%E9%9B%AF%E6%9B%B2.pdf").is_ok());
     assert!(sanitize_export_relpath("score.png").is_ok());
     for bad in ["../a.pdf","a/../b.pdf","a/b/c.pdf",".hidden.pdf","a\\b.pdf","C:score.pdf",""]{
         assert!(sanitize_export_relpath(bad).is_err(), "expected err for {bad}");
     }
 }
 #[test]fn share_deep_link_policy(){
     assert_eq!(extract_share_code("flutekeylab://import?code=DTZJ1%3AABCD").as_deref(), Some("DTZJ1:ABCD"));
     assert_eq!(extract_share_code("flutekeylab://import#DTZJ1B:xyz_123").as_deref(), Some("DTZJ1B:xyz_123"));
     for bad in ["https://example.com/#DTZJ1:ABC","flutekeylab://other?code=DTZJ1:ABC","flutekeylab://import?code=plain","flutekeylab://import"]{
         assert!(extract_share_code(bad).is_none(), "expected none for {bad}");
     }
 }
}
