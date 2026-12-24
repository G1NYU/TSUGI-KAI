//! Optional Discord identity link, deliberately independent of local Rich Presence.
use crate::bridge::{DiscordAccountAction as Action, Outbound};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, mpsc};
use std::time::{Duration, Instant};
use url::Url;

const ADDRESS: &str = "127.0.0.1:38764";
const CALLBACK: &str = "/discord/oauth/callback";
const REDIRECT: &str = "http://127.0.0.1:38764/discord/oauth/callback";
const FILE: &str = "discord-account-v1.dpapi";
const LIMIT: usize = 32768;
type Result<T> = std::result::Result<T, &'static str>;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Account {
    username: String,
    display_name: Option<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Link {
    account: Account,
    refresh: String,
}

struct Status {
    state: &'static str,
    account: Option<Account>,
    error: Option<&'static str>,
}

pub struct Worker {
    tx: mpsc::SyncSender<Action>,
    status: Arc<Mutex<Status>>,
    cancel: Arc<AtomicBool>,
    enabled: bool,
}

impl Worker {
    pub fn start(
        root: PathBuf,
        open: impl Fn(&str) + Send + 'static,
        emit: impl Fn(Outbound) + Send + 'static,
    ) -> Self {
        let enabled = option_env!("TSUGI_DISCORD_OAUTH_ENABLED") == Some("1");
        let (tx, rx) = mpsc::sync_channel(1);
        let status = Arc::new(Mutex::new(Status {
            state: if enabled { "working" } else { "unavailable" },
            account: None,
            error: None,
        }));
        let cancel = Arc::new(AtomicBool::new(false));
        if enabled {
            let (status, cancel) = (status.clone(), cancel.clone());
            std::thread::spawn(move || {
                let mut linked = match read_link(&root) {
                    Ok(link) => {
                        publish(&status, link.as_ref(), None, &emit);
                        link
                    }
                    Err(e) => {
                        publish(&status, None, Some(e), &emit);
                        None
                    }
                };
                while let Ok(action) = rx.recv() {
                    let result = match action {
                        Action::Connect if linked.is_none() => {
                            let candidate = connect(&cancel, &open);
                            linked = finish_connect(
                                &status,
                                &cancel,
                                candidate,
                                |link| write_link(&root, link),
                                revoke,
                                &emit,
                            );
                            continue;
                        }
                        Action::Disconnect if linked.is_some() => remove_link(&root)
                            .and_then(|_| revoke(&linked.take().expect("checked above").refresh)),
                        _ => Ok(()),
                    };
                    let error = result.err().filter(|e| *e != "canceled");
                    publish(&status, linked.as_ref(), error, &emit);
                }
            });
        }
        Self {
            tx,
            status,
            cancel,
            enabled,
        }
    }

    pub fn request(&self, action: Action, emit: impl Fn(Outbound)) {
        let Ok(mut status) = self.status.lock() else {
            return;
        };
        let next = match (self.enabled, action, status.state) {
            (true, Action::Cancel, "pending") => {
                self.cancel.store(true, Ordering::SeqCst);
                None
            }
            (true, Action::Connect, "unlinked" | "error") if status.account.is_none() => {
                self.cancel.store(false, Ordering::SeqCst);
                Some("pending")
            }
            (true, Action::Disconnect, "linked" | "error") if status.account.is_some() => {
                Some("working")
            }
            _ => None,
        };
        if let Some(next) = next {
            status.state = next;
            status.error = None;
            if self.tx.try_send(action).is_err() {
                status.state = "error";
                status.error = Some("unavailable");
            }
        }
        emit(status.message());
    }
}

impl Status {
    fn message(&self) -> Outbound {
        Outbound::DiscordAccount {
            state: self.state,
            account: self
                .account
                .as_ref()
                .and_then(|a| serde_json::to_value(a).ok()),
            error: self.error,
        }
    }
}

fn publish(
    status: &Mutex<Status>,
    link: Option<&Link>,
    error: Option<&'static str>,
    emit: &impl Fn(Outbound),
) {
    if let Ok(mut s) = status.lock() {
        *s = Status {
            state: if error.is_some() {
                "error"
            } else if link.is_some() {
                "linked"
            } else {
                "unlinked"
            },
            account: link.map(|l| l.account.clone()),
            error,
        };
        emit(s.message());
    }
}

// A Cancel request and commitment of a linked account are ordered by the same
// mutex. No credential is written if Cancel won that race. Revocation is
// network I/O and deliberately happens after releasing the mutex.
fn finish_connect(
    status: &Mutex<Status>,
    cancel: &AtomicBool,
    candidate: Result<Link>,
    save: impl FnOnce(&Link) -> Result<()>,
    retire: impl FnOnce(&str) -> Result<()>,
    emit: &impl Fn(Outbound),
) -> Option<Link> {
    let candidate = match candidate {
        Ok(link) => link,
        Err(error) => {
            publish(status, None, (error != "canceled").then_some(error), emit);
            return None;
        }
    };
    let error = match status.lock() {
        Ok(mut guard) => match canceled(cancel).and_then(|_| save(&candidate)) {
            Ok(()) => {
                *guard = Status {
                    state: "linked",
                    account: Some(candidate.account.clone()),
                    error: None,
                };
                emit(guard.message());
                return Some(candidate);
            }
            Err(error) => error,
        },
        Err(_) => "unavailable",
    };
    let error = retire(&candidate.refresh)
        .err()
        .or_else(|| (error != "canceled").then_some(error));
    publish(status, None, error, emit);
    None
}

fn nonce() -> Result<String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|_| "unavailable")?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

fn challenge(verifier: &str) -> String {
    URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
}

fn authorize(state: &str, verifier: &str) -> Url {
    let mut url = Url::parse("https://discord.com/oauth2/authorize").expect("fixed URL");
    url.query_pairs_mut().extend_pairs([
        ("client_id", crate::discord::TSUGI_APPLICATION_ID),
        ("response_type", "code"),
        ("redirect_uri", REDIRECT),
        ("scope", "identify"),
        ("state", state),
        ("code_challenge", &challenge(verifier)),
        ("code_challenge_method", "S256"),
        ("prompt", "consent"),
    ]);
    url
}

fn valid_token(s: &str) -> bool {
    (16..=2048).contains(&s.len())
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_.~".contains(&b))
}

enum Callback {
    Ignore,
    Denied,
    Code(String),
}

fn callback(header: &str, state: &str) -> Callback {
    let mut lines = header.split("\r\n");
    let Some(line) = lines.next().and_then(|s| s.strip_prefix("GET ")) else {
        return Callback::Ignore;
    };
    let Some(target) = line
        .strip_suffix(" HTTP/1.1")
        .or_else(|| line.strip_suffix(" HTTP/1.0"))
    else {
        return Callback::Ignore;
    };
    let hosts: Vec<_> = lines
        .filter_map(|line| {
            let (key, value) = line.split_once(':')?;
            key.eq_ignore_ascii_case("host").then(|| value.trim())
        })
        .collect();
    if hosts.as_slice() != [ADDRESS] {
        return Callback::Ignore;
    }
    let Some(query) = target
        .strip_prefix(CALLBACK)
        .and_then(|s| s.strip_prefix('?'))
    else {
        return Callback::Ignore;
    };
    if query.contains('#') {
        return Callback::Ignore;
    }
    let (mut actual, mut code, mut error) = (None, None, None);
    for (key, value) in url::form_urlencoded::parse(query.as_bytes()) {
        let slot = match key.as_ref() {
            "state" => &mut actual,
            "code" => &mut code,
            "error" => &mut error,
            _ => continue,
        };
        if slot.replace(value).is_some() {
            return Callback::Ignore;
        }
    }
    let Some(actual) = actual else {
        return Callback::Ignore;
    };
    if actual.len() != state.len()
        || actual
            .bytes()
            .zip(state.bytes())
            .fold(0u8, |a, (x, y)| a | (x ^ y))
            != 0
    {
        return Callback::Ignore;
    }
    match (code, error) {
        (Some(code), None) if valid_token(&code) => Callback::Code(code.into_owned()),
        (None, Some(_)) => Callback::Denied,
        _ => Callback::Ignore,
    }
}

fn read_request(stream: &mut TcpStream) -> Option<String> {
    stream
        .set_read_timeout(Some(Duration::from_millis(150)))
        .ok()?;
    let end = Instant::now() + Duration::from_millis(350);
    let mut request = Vec::new();
    let mut buf = [0; 1024];
    while Instant::now() < end && request.len() < 8192 {
        let n = stream.read(&mut buf).ok()?;
        if n == 0 {
            return None;
        }
        request.extend_from_slice(&buf[..n]);
        if let Some(i) = request.windows(4).position(|w| w == b"\r\n\r\n") {
            return String::from_utf8(request[..i].to_vec()).ok();
        }
    }
    None
}

fn reply(stream: &mut TcpStream, valid: bool) {
    let (status, text) = if valid {
        (
            "200 OK",
            "Return to TSUGI to see the result. You can close this tab.",
        )
    } else {
        (
            "400 Bad Request",
            "This Discord callback did not match TSUGI's active request.",
        )
    };
    let _ = stream.set_write_timeout(Some(Duration::from_millis(150)));
    let _ = write!(
        stream,
        "HTTP/1.1 {status}\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{text}",
        text.len()
    );
}

fn canceled(flag: &AtomicBool) -> Result<()> {
    if flag.load(Ordering::SeqCst) {
        Err("canceled")
    } else {
        Ok(())
    }
}

fn connect(cancel: &AtomicBool, open: &impl Fn(&str)) -> Result<Link> {
    let state = nonce()?;
    let verifier = nonce()?;
    let listener = TcpListener::bind(ADDRESS).map_err(|_| "port")?;
    listener.set_nonblocking(true).map_err(|_| "port")?;
    canceled(cancel)?;
    open(authorize(&state, &verifier).as_str());
    let deadline = Instant::now() + Duration::from_secs(120);
    let code = loop {
        canceled(cancel)?;
        if Instant::now() >= deadline {
            return Err("timeout");
        }
        match listener.accept() {
            Ok((mut stream, peer)) if peer.ip().is_loopback() => {
                let event = read_request(&mut stream)
                    .map(|h| callback(&h, &state))
                    .unwrap_or(Callback::Ignore);
                reply(&mut stream, !matches!(event, Callback::Ignore));
                match event {
                    Callback::Code(code) => break code,
                    Callback::Denied => return Err("denied"),
                    Callback::Ignore => {}
                }
            }
            Ok(_) => {}
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(50))
            }
            Err(_) => return Err("port"),
        }
    };
    drop(listener);
    canceled(cancel)?;
    let tokens = exchange(&code, &verifier)?;
    match canceled(cancel).and_then(|_| whoami(&tokens.access_token)) {
        Ok(account) => Ok(Link {
            account,
            refresh: tokens.refresh_token,
        }),
        Err(error) => Err(revoke(&tokens.refresh_token).err().unwrap_or(error)),
    }
}

fn agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .max_redirects(0)
        .proxy(None)
        .timeout_global(Some(Duration::from_secs(9)))
        .build()
        .into()
}

fn decode<T: serde::de::DeserializeOwned>(response: ureq::http::Response<ureq::Body>) -> Result<T> {
    if !response.status().is_success() {
        return Err("network");
    }
    let mut bytes = Vec::new();
    response
        .into_body()
        .into_reader()
        .take(LIMIT as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| "network")?;
    if bytes.len() > LIMIT {
        return Err("invalid");
    }
    serde_json::from_slice(&bytes).map_err(|_| "invalid")
}

fn form(values: &[(&str, &str)]) -> String {
    url::form_urlencoded::Serializer::new(String::new())
        .extend_pairs(values.iter().copied())
        .finish()
}

#[derive(Deserialize)]
struct Tokens {
    access_token: String,
    refresh_token: String,
    token_type: String,
    scope: String,
}

fn exchange(code: &str, verifier: &str) -> Result<Tokens> {
    let body = form(&[
        ("client_id", crate::discord::TSUGI_APPLICATION_ID),
        ("grant_type", "authorization_code"),
        ("code", code),
        ("code_verifier", verifier),
        ("redirect_uri", REDIRECT),
    ]);
    let response = agent()
        .post("https://discord.com/api/v10/oauth2/token")
        .header("Content-Type", "application/x-www-form-urlencoded")
        .send(body.as_bytes())
        .map_err(|_| "network")?;
    let tokens: Tokens = decode(response)?;
    if !tokens.token_type.eq_ignore_ascii_case("bearer")
        || tokens.scope != "identify"
        || !valid_token(&tokens.access_token)
        || !valid_token(&tokens.refresh_token)
    {
        return Err("invalid");
    }
    Ok(tokens)
}

#[derive(Deserialize)]
struct User {
    username: String,
    global_name: Option<String>,
}

fn safe_name(value: &str) -> bool {
    !value.trim().is_empty()
        && value.len() <= 160
        && !value.chars().any(|c| {
            c.is_control() || matches!(c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
        })
}

fn whoami(access: &str) -> Result<Account> {
    let response = agent()
        .get("https://discord.com/api/v10/users/@me")
        .header("Authorization", &format!("Bearer {access}"))
        .call()
        .map_err(|_| "network")?;
    let user: User = decode(response)?;
    if !safe_name(&user.username) {
        return Err("invalid");
    }
    Ok(Account {
        username: user.username,
        display_name: user.global_name.filter(|s| safe_name(s)),
    })
}

fn revoke(refresh: &str) -> Result<()> {
    let body = form(&[
        ("client_id", crate::discord::TSUGI_APPLICATION_ID),
        ("token", refresh),
        ("token_type_hint", "refresh_token"),
    ]);
    let response = agent()
        .post("https://discord.com/api/v10/oauth2/token/revoke")
        .header("Content-Type", "application/x-www-form-urlencoded")
        .send(body.as_bytes());
    if response.is_ok_and(|r| r.status().is_success()) {
        Ok(())
    } else {
        Err("revoke")
    }
}

fn read_link(root: &Path) -> Result<Option<Link>> {
    use std::os::windows::fs::{MetadataExt, OpenOptionsExt};
    let file = match std::fs::OpenOptions::new()
        .read(true)
        .custom_flags(0x00200000)
        .open(root.join(FILE))
    {
        Ok(f) => f,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err("store"),
    };
    let meta = file.metadata().map_err(|_| "store")?;
    if !meta.is_file()
        || meta.file_attributes() & 0x400 != 0
        || meta.len() == 0
        || meta.len() > LIMIT as u64
    {
        return Err("store");
    }
    let mut cipher = Vec::new();
    file.take(LIMIT as u64 + 1)
        .read_to_end(&mut cipher)
        .map_err(|_| "store")?;
    let decoded = crypt(&cipher, false)?;
    let link: Link = serde_json::from_slice(&decoded).map_err(|_| "store")?;
    if !valid_token(&link.refresh)
        || !safe_name(&link.account.username)
        || link
            .account
            .display_name
            .as_ref()
            .is_some_and(|s| !safe_name(s))
    {
        return Err("store");
    }
    Ok(Some(link))
}

fn write_link(root: &Path, link: &Link) -> Result<()> {
    use std::os::windows::fs::OpenOptionsExt;
    let encoded = serde_json::to_vec(link).map_err(|_| "store")?;
    let cipher = crypt(&encoded, true)?;
    let stage = root.join(format!("discord-account-{}.tmp", nonce()?));
    let mut file = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .share_mode(0)
        .open(&stage)
        .map_err(|_| "store")?;
    let written = file.write_all(&cipher).and_then(|_| file.sync_all());
    drop(file);
    // Windows hard link fails if the destination exists, including symlinks.
    let result = written
        .and_then(|_| std::fs::hard_link(&stage, root.join(FILE)))
        .map_err(|_| "store");
    let _ = std::fs::remove_file(stage);
    result
}

fn remove_link(root: &Path) -> Result<()> {
    match std::fs::remove_file(root.join(FILE)) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(_) => Err("store"),
    }
}

fn crypt(bytes: &[u8], protect: bool) -> Result<Vec<u8>> {
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::{
        Foundation::LocalFree,
        Security::Cryptography::{
            CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN, CryptProtectData, CryptUnprotectData,
        },
    };
    if bytes.is_empty() || bytes.len() > LIMIT {
        return Err("store");
    }
    let input = CRYPT_INTEGER_BLOB {
        cbData: bytes.len() as u32,
        pbData: bytes.as_ptr().cast_mut(),
    };
    let entropy = b"TSUGI-DISCORD-ACCOUNT-V1";
    let entropy = CRYPT_INTEGER_BLOB {
        cbData: entropy.len() as u32,
        pbData: entropy.as_ptr().cast_mut(),
    };
    let mut out = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: null_mut(),
    };
    // SAFETY: all pointers are live for the call; DPAPI owns the result and LocalFree releases it.
    unsafe {
        let ok = if protect {
            CryptProtectData(
                &input,
                null(),
                &entropy,
                null(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out,
            )
        } else {
            CryptUnprotectData(
                &input,
                null_mut(),
                &entropy,
                null(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out,
            )
        };
        let result =
            if ok != 0 && !out.pbData.is_null() && (1..=LIMIT).contains(&(out.cbData as usize)) {
                let data = std::slice::from_raw_parts_mut(out.pbData, out.cbData as usize);
                let result = data.to_vec();
                if !protect {
                    data.iter_mut().for_each(|b| std::ptr::write_volatile(b, 0));
                }
                Ok(result)
            } else {
                Err("store")
            };
        if !out.pbData.is_null() {
            let _ = LocalFree(out.pbData.cast());
        }
        result
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn get(target: &str, host: &str) -> String {
        format!("GET {target} HTTP/1.1\r\nHost: {host}")
    }
    const CODE: &str = "fixture_discord_code_313";
    #[test]
    fn pkce_rfc_vector_and_minimal_authorize_request() {
        let verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
        let expected = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
        assert_eq!(challenge(verifier), expected);
        let url = authorize("state", verifier);
        assert_eq!(url.origin().ascii_serialization(), "https://discord.com");
        let p: std::collections::BTreeMap<_, _> = url.query_pairs().collect();
        assert_eq!(p["scope"], "identify");
        assert_eq!(p["code_challenge"], expected);
        assert_eq!(p["code_challenge_method"], "S256");
        assert_eq!(p["redirect_uri"], REDIRECT);
        assert!(!url.as_str().contains(verifier));
        assert_ne!(nonce().unwrap(), nonce().unwrap());
    }
    #[test]
    fn callback_confines_listener_and_refuses_ambiguous_values() {
        let good = format!("{CALLBACK}?state=right&code={CODE}");
        assert!(matches!(callback(&get(&good, ADDRESS), "right"), Callback::Code(c) if c == CODE));
        for req in [
            get(&good, "example.invalid"),
            get(&good, ADDRESS).replace("GET ", "POST "),
            get(&format!("http://{ADDRESS}{good}"), ADDRESS),
            get(&good, ADDRESS) + "\r\nHost: 127.0.0.1:38764",
            get(&good.replace("right", "wrong"), ADDRESS),
            get(&good.replace(CALLBACK, "/different"), ADDRESS),
            get(&(good.clone() + "&state=right"), ADDRESS),
            get(&(good.clone() + "&code=duplicated"), ADDRESS),
            get(&(good + "&error=access_denied"), ADDRESS),
        ] {
            assert!(matches!(callback(&req, "right"), Callback::Ignore), "{req}");
        }
        assert!(matches!(
            callback(
                &get(
                    &format!("{CALLBACK}?state=right&error=access_denied"),
                    ADDRESS
                ),
                "right"
            ),
            Callback::Denied
        ));
    }
    #[test]
    fn public_message_contains_only_account_label_and_closed_error() {
        let link = Link {
            account: Account {
                username: "nickname".into(),
                display_name: Some("Nickname".into()),
            },
            refresh: "fixture_secret_refresh".into(),
        };
        let status = Mutex::new(Status {
            state: "working",
            account: None,
            error: None,
        });
        publish(&status, Some(&link), None, &|out| {
            assert_eq!(
                serde_json::to_value(out).unwrap(),
                serde_json::json!({
                "type":"discord-account","state":"linked","account":{"username":"nickname","displayName":"Nickname"},"error":null})
            );
        });
        assert!(!safe_name("example\u{202e}"));
        assert!(!valid_token("leaked\r\nHeader"));
        assert_eq!(canceled(&AtomicBool::new(true)), Err("canceled"));
    }
    #[test]
    fn cancel_winning_commit_never_persists_or_publishes_link_and_reports_revocation_failure() {
        use std::cell::Cell;
        for revoked in [true, false] {
            let status = Mutex::new(Status {
                state: "pending",
                account: None,
                error: None,
            });
            let cancel = AtomicBool::new(false);
            // Simulate cancellation after the network returned a real candidate,
            // but before the actor has entered the status commit.
            {
                let _guard = status.lock().unwrap();
                cancel.store(true, Ordering::SeqCst);
            }
            let link = Link {
                account: Account {
                    username: "fixture".into(),
                    display_name: None,
                },
                refresh: "fixture_secret_refresh".into(),
            };
            let retired = Cell::new(false);
            assert!(
                finish_connect(
                    &status,
                    &cancel,
                    Ok(link),
                    |_| panic!("canceled candidate must never reach the store"),
                    |refresh| {
                        assert_eq!(refresh, "fixture_secret_refresh");
                        assert!(
                            status.try_lock().is_ok(),
                            "network cleanup cannot hold status mutex"
                        );
                        retired.set(true);
                        if revoked { Ok(()) } else { Err("revoke") }
                    },
                    &|out| {
                        let out = serde_json::to_value(out).unwrap();
                        assert_eq!(out["state"], if revoked { "unlinked" } else { "error" });
                        assert!(out["account"].is_null());
                        if revoked {
                            assert!(out["error"].is_null());
                        } else {
                            assert_eq!(out["error"], "revoke");
                        }
                    }
                )
                .is_none()
            );
            assert!(retired.get());
        }
    }

    #[test]
    fn windows_dpapi_store_round_trip_and_local_unlink() {
        let root = std::env::temp_dir().join(format!("tsugi-discord-fixture-{}", nonce().unwrap()));
        std::fs::create_dir(&root).unwrap();
        let link = Link {
            account: Account {
                username: "test_user".into(),
                display_name: None,
            },
            refresh: "fixture_secret_refresh".into(),
        };
        assert!(read_link(&root).unwrap().is_none());
        write_link(&root, &link).unwrap();
        assert_eq!(read_link(&root).unwrap().unwrap().refresh, link.refresh);
        let bytes = std::fs::read(root.join(FILE)).unwrap();
        assert!(
            !bytes
                .windows(link.refresh.len())
                .any(|x| x == link.refresh.as_bytes())
        );
        assert!(write_link(&root, &link).is_err());
        remove_link(&root).unwrap();
        assert!(read_link(&root).unwrap().is_none());
        std::fs::remove_dir(root).unwrap();
    }
}

#[cfg(test)]
mod wire_tests {
    use super::*;
    #[test]
    fn loopback_reply_never_echoes_oauth_secrets() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let t = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let header = read_request(&mut stream).unwrap();
            assert!(header.contains("fixture_state_from_browser"));
            assert!(header.contains("fixture_code_from_browser"));
            assert!(matches!(
                callback(&header, "fixture_state_from_browser"),
                Callback::Code(_)
            ));
            reply(&mut stream, true);
        });
        let mut browser = TcpStream::connect(addr).unwrap();
        browser
            .set_read_timeout(Some(Duration::from_secs(2)))
            .unwrap();
        write!(browser, "GET {CALLBACK}?state=fixture_state_from_browser&code=fixture_code_from_browser HTTP/1.1\r\nHost: {ADDRESS}\r\n\r\n").unwrap();
        let mut response = String::new();
        browser.read_to_string(&mut response).unwrap();
        assert!(response.starts_with("HTTP/1.1 200 OK"));
        assert!(response.contains("Referrer-Policy: no-referrer"));
        assert!(response.contains("Cache-Control: no-store"));
        assert!(!response.contains("fixture_"));
        t.join().unwrap();
    }
}
