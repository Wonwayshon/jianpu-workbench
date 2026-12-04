use crate::{control, received, send};
use anyhow::{Context, Result};
use jni::{
    objects::{JClass, JString},
    sys::jstring,
    JNIEnv,
};
use serde_json::{json, Value};
use std::{
    path::{Path, PathBuf},
    sync::OnceLock,
};
use tokio::runtime::Runtime;

static RUNTIME: OnceLock<Runtime> = OnceLock::new();

#[no_mangle]
pub extern "system" fn Java_wang_weixuan_flutekeylab_FluteNativePlugin_lanNative(
    mut env: JNIEnv,
    _: JClass,
    request: JString,
) -> jstring {
    let result = (|| -> Result<Value> {
        let data: String = env.get_string(&request)?.into();
        let args: Value = serde_json::from_str(&data)?;
        let field = |key: &str| args[key].as_str().unwrap_or("");
        if RUNTIME.get().is_none() {
            let runtime = tokio::runtime::Builder::new_multi_thread()
                .worker_threads(2)
                .enable_all()
                .build()?;
            let _ = RUNTIME.set(runtime);
        }
        RUNTIME.get().context("无法启动传输服务")?.block_on(async {
            let id = field("id");
            match field("action") {
                "upload" => {
                    send(id, field("name"), Path::new(field("path"))).await?;
                    Ok(Value::Null)
                }
                "read" => {
                    let (name, path) = received(id).await?;
                    Ok(json!({"name":name,"path":path.to_str()}))
                }
                action => {
                    control(
                        action,
                        id,
                        PathBuf::from(field("dir")),
                        PathBuf::from(field("cache")),
                        field("alias").into(),
                    )
                    .await
                }
            }
        })
    })();
    let response = match result {
        Ok(value) => json!({"value":value}),
        Err(e) => json!({"error":format!("{e:#}")}),
    };
    env.new_string(response.to_string())
        .map(|s| s.into_raw())
        .unwrap_or(std::ptr::null_mut())
}
