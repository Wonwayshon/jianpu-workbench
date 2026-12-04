//! Foreground, user-initiated score transfers over LocalSend v2.
use anyhow::{anyhow, ensure, Context, Result};
use futures_util::TryStreamExt;
use localsend::{
    discovery::{
        self, DeviceChannel, DeviceIdentity, DiscoveredDevice, DiscoveryConfig, DiscoveryHandle,
        HttpChannel,
    },
    http::{
        client::LsHttpClientV2,
        dto_v2::{PrepareUploadRequestDtoV2, RegisterDtoV2},
        server::{
            self,
            common::save::FileUploadTarget,
            v2::{PrepareUploadDecisionV2, ServerEventV2},
            ServerConfigV2, TlsConfig,
        },
        state::ClientInfo,
    },
    model::{
        discovery::{DeviceType, ProtocolType, PROTOCOL_VERSION_V2},
        transfer::FileDto,
    },
    multicast::{self, MulticastDevice, DEFAULT_PORT},
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex as StdMutex,
    },
    time::Duration,
};
use tokio::sync::{mpsc, oneshot, Mutex};
use tokio_util::{io::ReaderStream, sync::CancellationToken};

#[cfg(target_os = "android")]
mod android;

static SERVICE: Mutex<Option<Arc<Service>>> = Mutex::const_new(None);
#[derive(Serialize, Deserialize)]
struct Identity {
    key: String,
    cert: String,
    fingerprint: String,
}
fn identity(dir: &Path) -> Result<Identity> {
    std::fs::create_dir_all(dir)?;
    let path = dir.join("lan-identity.json");
    match std::fs::read(&path) {
        Ok(data) => return Ok(serde_json::from_slice(&data)?),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => (),
        Err(e) => return Err(e.into()),
    }
    let cert = localsend::crypto::cert::generate_self_signed()?;
    let ident = Identity {
        key: cert.private_key_pem,
        cert: cert.certificate_pem,
        fingerprint: cert.fingerprint,
    };
    let tmp = tempfile::NamedTempFile::new_in(dir)?;
    serde_json::to_writer(tmp.as_file(), &ident)?;
    tmp.as_file().sync_all()?;
    match tmp.persist_noclobber(&path) {
        Ok(_) => Ok(ident),
        Err(e) if e.error.kind() == std::io::ErrorKind::AlreadyExists => {
            Ok(serde_json::from_slice(&std::fs::read(path)?)?)
        }
        Err(e) => Err(e.error.into()),
    }
}
fn mime(name: &str) -> Result<&'static str> {
    ensure!(
        !name.is_empty()
            && name.len() <= 250
            && !name.starts_with('.')
            && !name
                .chars()
                .any(|c| c.is_control() || "/\\:<>|?*\"".contains(c)),
        "文件名无效"
    );
    Ok(
        match name
            .rsplit_once('.')
            .map(|(_, ext)| ext)
            .unwrap_or("")
            .to_ascii_lowercase()
            .as_str()
        {
            "pdf" => "application/pdf",
            "jpg" | "jpeg" => "image/jpeg",
            "png" => "image/png",
            "webp" => "image/webp",
            "bmp" => "image/bmp",
            "gif" => "image/gif",
            "tif" | "tiff" => "image/tiff",
            "avif" => "image/avif",
            "heic" => "image/heic",
            "heif" => "image/heif",
            _ => return Err(anyhow!("请选择 PDF 或图片")),
        },
    )
}
struct Offer {
    id: String,
    sender: String,
    file: FileDto,
    decision: Option<oneshot::Sender<PrepareUploadDecisionV2>>,
}
#[derive(Default)]
struct Inbox {
    offer: Option<Offer>,
    received: Option<(String, String, Arc<tempfile::TempPath>)>,
    message: String,
    bytes: u64,
}
struct Sending {
    cancel: CancellationToken,
    progress: Arc<AtomicU64>,
    size: u64,
    peer: String,
    session: String,
}
struct Service {
    address: Option<String>,
    info: RegisterDtoV2,
    identity: Identity,
    discovery: Arc<DiscoveryHandle>,
    server: server::ServerHandle,
    shutdown: CancellationToken,
    inbox: Arc<StdMutex<Inbox>>,
    sending: Arc<StdMutex<Option<Sending>>>,
}
async fn current() -> Result<Arc<Service>> {
    SERVICE.lock().await.clone().context("请先开启局域网收发")
}
async fn start(dir: PathBuf, alias: String, cache: PathBuf) -> Result<Arc<Service>> {
    let mut slot = SERVICE.lock().await;
    if let Some(s) = slot.as_ref() {
        return Ok(s.clone());
    }
    let identity = tokio::task::spawn_blocking(move || identity(&dir)).await??;
    std::fs::create_dir_all(&cache)?;
    let alias = format!("笛调 · {}", alias.chars().take(40).collect::<String>());
    let device_type = Some(if cfg!(target_os = "android") {
        DeviceType::Mobile
    } else {
        DeviceType::Desktop
    });
    let version = PROTOCOL_VERSION_V2.to_string();
    let tls = TlsConfig {
        cert: identity.cert.clone(),
        private_key: identity.key.clone(),
    };
    let client_info = ClientInfo {
        alias: alias.clone(),
        version: version.clone(),
        device_model: None,
        device_type: device_type.clone(),
        token: identity.fingerprint.clone(),
    };
    let (events, rx) = mpsc::channel(32);
    let listen_on = |port| {
        let (stop, rx) = oneshot::channel();
        let task = server::start_with_port(
            port,
            Some(tls.clone()),
            client_info.clone(),
            None,
            Some(ServerConfigV2 {
                pin: None,
                verify_checksums: true,
                event_tx: events.clone(),
            }),
            Default::default(),
            rx,
        );
        async move { Ok::<_, anyhow::Error>((task.await?, stop)) }
    };
    let (server, server_stop) = match listen_on(DEFAULT_PORT).await {
        Err(e)
            if e.downcast_ref::<std::io::Error>()
                .is_some_and(|e| e.kind() == std::io::ErrorKind::AddrInUse) =>
        {
            listen_on(0).await.context("无法开启局域网监听")?
        }
        result => result.context("无法开启局域网监听")?,
    };
    let info = RegisterDtoV2 {
        alias: alias.clone(),
        version: version.clone(),
        device_model: None,
        device_type: device_type.clone(),
        fingerprint: identity.fingerprint.clone(),
        port: server.port(),
        protocol: ProtocolType::Https,
        download: false,
    };
    let (disc_stop, disc_rx) = oneshot::channel();
    let discovery = Arc::new(
        discovery::start(
            DiscoveryConfig {
                group: multicast::DEFAULT_MULTICAST_GROUP,
                group_v6: Some(multicast::DEFAULT_MULTICAST_GROUP_V6),
                port: DEFAULT_PORT,
                interface_filter: Default::default(),
                device: MulticastDevice {
                    alias,
                    version,
                    device_model: None,
                    device_type,
                    fingerprint: identity.fingerprint.clone(),
                    port: server.port(),
                    protocol: ProtocolType::Https,
                    download: false,
                },
                identity: DeviceIdentity {
                    cert_pem: identity.cert.clone(),
                    private_key_pem: identity.key.clone(),
                },
                timeout: discovery::DEFAULT_DISCOVERY_TIMEOUT,
                event_tx: None,
            },
            disc_rx,
        )
        .await,
    );
    let shutdown = CancellationToken::new();
    let stop = shutdown.clone();
    tokio::spawn(async move {
        stop.cancelled().await;
        let _ = disc_stop.send(());
        let _ = server_stop.send(());
    });
    let announcer = discovery.clone();
    tokio::spawn(async move { announcer.announce().await });
    let address = server
        .local_addresses()
        .into_iter()
        .find(|a| a.is_ipv4())
        .map(|a| a.to_string());
    let s = Arc::new(Service {
        address,
        identity,
        discovery,
        server,
        info,
        shutdown,
        inbox: Default::default(),
        sending: Default::default(),
    });
    tokio::spawn(listen(s.clone(), rx, cache));
    *slot = Some(s.clone());
    Ok(s)
}

async fn listen(s: Arc<Service>, mut rx: mpsc::Receiver<ServerEventV2>, cache: PathBuf) {
    loop {
        let event = tokio::select! { biased; _=s.shutdown.cancelled()=>break, e=rx.recv()=>match e{Some(x)=>x,None=>break} };
        match event {
            ServerEventV2::Register { ip, info } => {
                let device = DiscoveredDevice {
                    alias: info.alias,
                    version: info.version,
                    device_model: info.device_model,
                    device_type: info.device_type,
                    fingerprint: info.fingerprint,
                    download: info.download,
                    channel: DeviceChannel::Http(HttpChannel {
                        host: ip.to_string(),
                        port: info.port,
                        protocol: info.protocol,
                    }),
                };
                let d = s.discovery.clone();
                tokio::spawn(async move {
                    d.observe_inbound(device).await;
                });
            }
            ServerEventV2::PrepareUpload {
                session_id,
                info,
                files,
                decision_tx,
                ..
            } => {
                let mut inbox = s.inbox.lock().unwrap();
                if files.len() == 1 && inbox.offer.is_none() && inbox.received.is_none() {
                    let (id, file) = files.into_iter().next().unwrap();
                    if file.id == id && mime(&file.file_name).is_ok() {
                        inbox.bytes = 0;
                        inbox.offer = Some(Offer {
                            id: session_id,
                            sender: info.alias,
                            file,
                            decision: Some(decision_tx),
                        });
                        continue;
                    }
                }
                let _ = decision_tx.send(PrepareUploadDecisionV2::Decline);
            }
            ServerEventV2::FileUpload {
                session_id,
                file_id,
                file,
                target_tx,
            } => {
                let valid = s.inbox.lock().unwrap().offer.as_ref().is_some_and(|o| {
                    o.id == session_id && o.file.id == file_id && o.decision.is_none()
                });
                if !valid {
                    continue;
                }
                let tmp = match tempfile::NamedTempFile::new_in(&cache) {
                    Ok(f) => Arc::new(f.into_temp_path()),
                    Err(_) => {
                        s.inbox.lock().unwrap().offer = None;
                        continue;
                    }
                };
                let (done, result) = oneshot::channel();
                let (progress, mut updates) = mpsc::channel(4);
                if target_tx
                    .send(FileUploadTarget::Path {
                        path: tmp.to_path_buf(),
                        result_tx: done,
                        progress_tx: Some(progress),
                    })
                    .is_err()
                {
                    s.inbox.lock().unwrap().offer = None;
                    continue;
                }
                let inbox = s.inbox.clone();
                tokio::spawn(async move {
                    while let Some(bytes) = updates.recv().await {
                        let mut i = inbox.lock().unwrap();
                        if i.offer.as_ref().is_some_and(|o| o.id == session_id) {
                            i.bytes = bytes
                        }
                    }
                    let ok = matches!(result.await, Ok(Ok(())));
                    let mut i = inbox.lock().unwrap();
                    if i.offer.as_ref().is_some_and(|o| o.id == session_id) {
                        i.offer = None;
                        if ok {
                            i.received = Some((session_id, file.file_name, tmp));
                            i.message = "已接收，请保存文件".into()
                        } else {
                            i.message = "接收未完成，请重试".into()
                        }
                    }
                });
            }
            ServerEventV2::PrepareUploadAborted { session_id } => clear_offer(&s, &session_id),
            ServerEventV2::SessionEnd {
                session_id,
                reason: server::v2::SessionEndReasonV2::Cancelled,
            } => clear_offer(&s, &session_id),
            ServerEventV2::CancelReceived { ip, session_id } => {
                if let Some(out) = s.sending.lock().unwrap().as_ref() {
                    if out.session == session_id && out.peer == ip.to_string() {
                        out.cancel.cancel()
                    }
                }
            }
            ServerEventV2::ListenerFailed { error } => {
                s.inbox.lock().unwrap().message = format!("监听已停止，请重新开启：{error}");
                break;
            }
            _ => (),
        }
    }
}
fn clear_offer(s: &Service, id: &str) {
    let mut i = s.inbox.lock().unwrap();
    if i.offer.as_ref().is_some_and(|o| o.id == id) {
        i.offer = None;
        i.message = "对方已取消".into()
    }
}
fn snapshot(s: &Service) -> Value {
    let devices: Vec<_> = s
        .discovery
        .devices()
        .into_iter()
        .filter(|device| device.confirmed)
        .filter_map(|peer| {
            let channel = peer.get_best_channel()?.http()?;
            Some(
                json!({ "id": peer.device.fingerprint, "name": peer.device.alias,
                "host": channel.host, "secure": channel.protocol == ProtocolType::Https }),
            )
        })
        .collect();
    let inbox = s.inbox.lock().unwrap();
    let outgoing = s.sending.lock().unwrap();
    json!({
        "running": true,
        "address": s.address,
        "name": s.info.alias,
        "devices": devices,
        "warning": s.discovery.multicast_error().map(|_| "组播发现不可用，可输入对方的局域网 IP"),
        "message": inbox.message,
        "offer": inbox.offer.as_ref().map(|offer| json!({
            "id": offer.id, "name": offer.file.file_name, "sender": offer.sender,
            "size": offer.file.size, "bytes": inbox.bytes, "waiting": offer.decision.is_some()
        })),
        "received": inbox.received.as_ref().map(|(id, name, _)| json!({"id": id, "name": name})),
        "sending": outgoing.as_ref().map(|transfer| json!({
            "size": transfer.size, "bytes": transfer.progress.load(Ordering::Relaxed)
        }))
    })
}
pub async fn control(
    action: &str,
    id: &str,
    dir: PathBuf,
    cache: PathBuf,
    alias: String,
) -> Result<Value> {
    if action == "start" {
        return Ok(snapshot(start(dir, alias, cache).await?.as_ref()));
    }
    if action == "state" {
        return Ok(SERVICE
            .lock()
            .await
            .as_ref()
            .map(|s| snapshot(s))
            .unwrap_or(json!({"running":false})));
    }
    if action == "stop" {
        let mut slot = SERVICE.lock().await;
        if let Some(s) = slot.take() {
            s.shutdown.cancel();
            s.server.wait_stopped().await;
            s.discovery.wait_stopped().await;
        }
        return Ok(Value::Null);
    }
    let s = current().await?;
    match action {
        "refresh" => s.discovery.announce().await,
        "find" => {
            let endpoint = id
                .trim()
                .parse::<std::net::SocketAddr>()
                .or_else(|_| {
                    id.trim()
                        .parse::<std::net::IpAddr>()
                        .map(|ip| (ip, DEFAULT_PORT).into())
                })
                .context("请输入局域网 IP 或 IP:端口")?;
            ensure!(
                s.discovery
                    .discover(
                        &endpoint.ip().to_string(),
                        endpoint.port(),
                        ProtocolType::Https
                    )
                    .await?
                    .is_some(),
                "没有找到该设备"
            );
        }
        "accept" | "decline" => {
            let mut i = s.inbox.lock().unwrap();
            let o = i
                .offer
                .as_mut()
                .filter(|o| o.id == id)
                .context("该请求已结束")?;
            let tx = o.decision.take().context("请求已处理")?;
            let reply = if action == "accept" {
                PrepareUploadDecisionV2::Accept([o.file.id.clone()].into())
            } else {
                i.offer = None;
                PrepareUploadDecisionV2::Decline
            };
            if tx.send(reply).is_err() {
                i.offer = None;
                return Err(anyhow!("对方已取消"));
            }
        }
        "cancel" => {
            if let Some(out) = s.sending.lock().unwrap().as_ref() {
                out.cancel.cancel()
            }
        }
        "discard" => {
            let mut i = s.inbox.lock().unwrap();
            if i.received.as_ref().is_some_and(|(k, _, _)| k == id) {
                i.received = None;
                i.message.clear()
            }
        }
        _ => return Err(anyhow!("未知的传输操作")),
    }
    Ok(snapshot(&s))
}
pub async fn received(id: &str) -> Result<(String, Arc<tempfile::TempPath>)> {
    let s = current().await?;
    let i = s.inbox.lock().unwrap();
    let (_, name, path) = i
        .received
        .as_ref()
        .filter(|(k, _, _)| k == id)
        .context("文件已关闭")?;
    Ok((name.clone(), path.clone()))
}
pub async fn send(id: &str, name: &str, path: &Path) -> Result<()> {
    let mime = mime(name)?;
    let file = tokio::fs::File::open(path).await?;
    let size = file.metadata().await?.len();
    let s = current().await?;
    let dev = s
        .discovery
        .device_by_fingerprint(id)
        .filter(|d| d.confirmed)
        .context("设备已离线，请刷新")?;
    let ch = dev
        .get_best_channel()
        .and_then(|c| c.http())
        .context("设备没有可用地址")?;
    let client =
        LsHttpClientV2::try_new(&s.identity.key, &s.identity.cert, Some(id.to_owned()), None)?;
    let dto = FileDto {
        id: "score".into(),
        file_name: name.into(),
        size,
        file_type: mime.into(),
        sha256: None,
        preview: None,
        metadata: None,
    };
    let request = PrepareUploadRequestDtoV2 {
        info: s.info.clone(),
        files: [(dto.id.clone(), dto)].into(),
    };
    let cancel = s.shutdown.child_token();
    let progress = Arc::new(AtomicU64::new(0));
    {
        let mut out = s.sending.lock().unwrap();
        ensure!(out.is_none(), "已有文件正在发送");
        *out = Some(Sending {
            cancel: cancel.clone(),
            progress: progress.clone(),
            size,
            peer: ch.host.clone(),
            session: String::new(),
        });
    }
    let result = async {
        let prepared = client
            .prepare_upload(
                ch.protocol,
                &ch.host,
                ch.port,
                None,
                request,
                None,
                cancel.clone(),
            )
            .await?;
        let res = prepared
            .response
            .with_context(|| format!("对方未接收文件（{}）", prepared.status_code))?;
        let token = res.files.get("score").context("对方未接收此文件")?;
        if let Some(out) = s.sending.lock().unwrap().as_mut() {
            out.session = res.session_id.clone()
        }
        let stream = ReaderStream::new(file).inspect_ok(move |b| {
            progress.fetch_add(b.len() as u64, Ordering::Relaxed);
        });
        let r = client
            .upload(
                ch.protocol,
                &ch.host,
                ch.port,
                None,
                &res.session_id,
                "score",
                token,
                localsend::reqwest::Body::wrap_stream(stream),
                cancel.clone(),
            )
            .await;
        if r.is_err() {
            let _ = tokio::time::timeout(
                Duration::from_secs(2),
                client.cancel(ch.protocol, &ch.host, ch.port, &res.session_id),
            )
            .await;
        }
        r?;
        Ok(())
    }
    .await;
    s.sending.lock().unwrap().take();
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn receiver_requires_consent_and_preserves_bytes() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let service = start(
            dir.path().join("identity"),
            "QA".into(),
            dir.path().join("inbox"),
        )
        .await?;
        let peer = localsend::crypto::cert::generate_self_signed()?;
        let client = Arc::new(LsHttpClientV2::try_new(
            &peer.private_key_pem,
            &peer.certificate_pem,
            Some(service.info.fingerprint.clone()),
            Some(Duration::from_secs(10)),
        )?);
        let mut info = service.info.clone();
        info.alias = "QA client".into();
        info.fingerprint = peer.fingerprint;
        let port = service.server.port();
        let payload = b"%PDF-1.7\nexample";
        let offer = |name: &str| {
            let dto = FileDto {
                id: "abc".into(),
                file_name: name.into(),
                size: payload.len() as u64,
                file_type: "application/pdf".into(),
                sha256: None,
                preview: None,
                metadata: None,
            };
            let request = PrepareUploadRequestDtoV2 {
                info: info.clone(),
                files: [(dto.id.clone(), dto)].into(),
            };
            let client = client.clone();
            tokio::spawn(async move {
                client
                    .prepare_upload(
                        ProtocolType::Https,
                        "127.0.0.1",
                        port,
                        None,
                        request,
                        None,
                        CancellationToken::new(),
                    )
                    .await
            })
        };
        let action = |cmd, id: String| async move {
            control(cmd, &id, PathBuf::new(), PathBuf::new(), String::new()).await
        };
        assert!(
            matches!(offer("../score.pdf").await?, Err(localsend::http::client::ClientError::StatusCode(e)) if e.status == 403)
        );
        for decision in ["decline", "accept"] {
            let transfer = offer("测试.pdf");
            let id = tokio::time::timeout(Duration::from_secs(10), async {
                loop {
                    if let Some(o) = &service.inbox.lock().unwrap().offer {
                        break o.id.clone();
                    }
                    tokio::time::sleep(Duration::from_millis(10)).await;
                }
            })
            .await?;
            assert!(received(&id).await.is_err());
            action(decision, id.clone()).await?;
            let reply = transfer.await?;
            if decision == "decline" {
                assert!(
                    matches!(reply, Err(localsend::http::client::ClientError::StatusCode(e)) if e.status == 403)
                );
                continue;
            }
            let accepted = reply?.response.context("offer not accepted")?;
            client
                .upload(
                    ProtocolType::Https,
                    "127.0.0.1",
                    port,
                    None,
                    &accepted.session_id,
                    "abc",
                    &accepted.files["abc"],
                    payload.to_vec().into(),
                    CancellationToken::new(),
                )
                .await?;
            let (name, file) = tokio::time::timeout(Duration::from_secs(3), async {
                loop {
                    if let Ok(found) = received(&id).await {
                        break found;
                    }
                    tokio::time::sleep(Duration::from_millis(10)).await;
                }
            })
            .await?;
            assert_eq!(name, "测试.pdf");
            assert_eq!(tokio::fs::read(file.to_path_buf()).await?, payload);
            action("discard", id.clone()).await?;
            assert!(received(&id).await.is_err());
        }
        action("stop", String::new()).await?;
        assert_eq!(action("state", String::new()).await?["running"], false);
        Ok(())
    }
}
