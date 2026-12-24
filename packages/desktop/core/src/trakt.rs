//! Trakt device authorization and one exact completed viewing per request.
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::{json, Value};
use std::{io::Read, time::{Duration, Instant}};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Error { Configuration, Network, Response, Authorization, Denied, Expired, RateLimited(u64), UnknownWrite }
type Result<T> = std::result::Result<T, Error>;

pub struct Client { id: String, refresh_redirect: String, http: ureq::Agent }

#[derive(Deserialize)]
struct DeviceResponse { device_code: String, user_code: String, verification_url: String, expires_in: u64, interval: u64 }
pub struct Device { wire: DeviceResponse, expires: Instant, next_poll: Instant }
impl Device {
    pub fn status(&self) -> Value {
        json!({"userCode":self.wire.user_code,"verificationUrl":self.wire.verification_url,
            "secondsRemaining":self.expires.saturating_duration_since(Instant::now()).as_secs(),
            "pollAfterSeconds":self.next_poll.saturating_duration_since(Instant::now()).as_secs().saturating_add(1)})
    }
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Tokens { access_token: String, refresh_token: String, pub expires_at: u64 }
impl Tokens {
    pub fn valid(&self) -> bool { secret(&self.access_token) && secret(&self.refresh_token) && self.expires_at > 0 }
}
#[derive(Deserialize)]
struct TokenResponse { access_token: String, refresh_token: String, token_type: String, expires_in: u64, created_at: u64 }
pub enum Poll { Pending, Authorized(Tokens) }
#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Account { pub uuid: String, pub username: String }
#[derive(Deserialize)]
struct Settings { user: SettingsUser }
#[derive(Deserialize)]
struct SettingsUser { username: String, ids: SettingsIds }
#[derive(Deserialize)]
struct SettingsIds { uuid: String }

fn secret(value: &str) -> bool { (8..=512).contains(&value.len()) && value.bytes().all(|b| b.is_ascii_graphic()) }
type Response = ureq::http::Response<ureq::Body>;
fn read<T: DeserializeOwned>(response: Response) -> Result<T> {
    let mut bytes = Vec::new();
    response.into_body().into_reader().take(131_073).read_to_end(&mut bytes).map_err(|_| Error::Response)?;
    if bytes.len() > 131_072 { return Err(Error::Response); }
    serde_json::from_slice(&bytes).map_err(|_| Error::Response)
}
fn retry_after(response: &Response) -> u64 {
    response.headers().get("retry-after").and_then(|v| v.to_str().ok()).and_then(|v| v.parse::<u64>().ok()).unwrap_or(60).clamp(1, 3_600)
}
fn token(response: Response) -> Result<Tokens> {
    let wire: TokenResponse = read(response)?;
    let expires_at = wire.created_at.checked_add(wire.expires_in).filter(|_| wire.created_at > 0 && (1..=90*86_400).contains(&wire.expires_in)).ok_or(Error::Response)?;
    let tokens = Tokens { access_token: wire.access_token, refresh_token: wire.refresh_token, expires_at };
    if !wire.token_type.eq_ignore_ascii_case("bearer") || !tokens.valid() { return Err(Error::Response); }
    Ok(tokens)
}
impl Client {
    pub fn configured() -> Option<Self> {
        Self::new(crate::trakt_hype::client_id()?, option_env!("TSUGI_TRAKT_REFRESH_URI")?).ok()
    }
    pub fn new(client_id: &str, refresh_redirect_uri: &str) -> Result<Self> {
        if !(24..=100).contains(&client_id.len()) || !client_id.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b,b'-'|b'_')) { return Err(Error::Configuration); }
        let redirect = url::Url::parse(refresh_redirect_uri).map_err(|_| Error::Configuration)?;
        let scheme_ok = redirect.scheme() == "https" ||
            (redirect.scheme() == "http" && redirect.host_str() == Some("127.0.0.1") && redirect.port().is_some() && redirect.path() == "/trakt/callback");
        if !scheme_ok || redirect.host_str().is_none() || redirect.fragment().is_some() || redirect.query().is_some() ||
            !redirect.username().is_empty() || redirect.password().is_some() { return Err(Error::Configuration); }
        Ok(Self { id: client_id.into(), refresh_redirect: refresh_redirect_uri.into(), http: ureq::Agent::config_builder()
            .https_only(true).max_redirects(0).http_status_as_error(false)
            .timeout_global(Some(Duration::from_secs(8))).build().into() })
    }
    fn auth_post(&self, path: &'static str, data: Value) -> Result<Response> {
        self.http.post(format!("https://auth.trakt.tv{path}")).header("Content-Type", "application/json")
            .header("User-Agent", "TSUGI").send(data.to_string()).map_err(|_| Error::Network)
    }
    pub fn begin(&self) -> Result<Device> {
        let response = self.auth_post("/oauth/device/code", json!({"client_id":self.id}))?;
        match response.status().as_u16() {
            200 => {}, 401|403 => return Err(Error::Authorization),
            429 => return Err(Error::RateLimited(retry_after(&response))), _ => return Err(Error::Response),
        }
        let wire: DeviceResponse = read(response)?;
        if !secret(&wire.device_code) || !((4..=16).contains(&wire.user_code.len()) && wire.user_code.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-'))
            || wire.verification_url != "https://auth.trakt.tv/activate" || !(1..=120).contains(&wire.interval) || !(wire.interval..=3_600).contains(&wire.expires_in) { return Err(Error::Response); }
        let now = Instant::now();
        let (expires, next_poll) = (now + Duration::from_secs(wire.expires_in), now + Duration::from_secs(wire.interval));
        Ok(Device { wire, expires, next_poll })
    }
    pub fn poll(&self, device: &mut Device) -> Result<Poll> {
        let now = Instant::now();
        if now >= device.expires { return Err(Error::Expired); }
        if now < device.next_poll { return Ok(Poll::Pending); }
        device.next_poll = now + Duration::from_secs(device.wire.interval);
        let response = self.auth_post("/oauth/device/token", json!({"code":device.wire.device_code,"client_id":self.id}))?;
        match response.status().as_u16() {
            200 => { device.expires = now; token(response).map(Poll::Authorized) },
            400 => Ok(Poll::Pending),
            404|409|410 => { device.expires = now; Err(Error::Expired) },
            418 => { device.expires = now; Err(Error::Denied) },
            429 => {
                let delay = retry_after(&response).max(device.wire.interval.saturating_add(5));
                device.next_poll = now + Duration::from_secs(delay);
                Ok(Poll::Pending)
            },
            401|403 => Err(Error::Authorization), _ => Err(Error::Response),
        }
    }
    pub fn refresh(&self, current: &Tokens) -> Result<Tokens> {
        if !current.valid() { return Err(Error::Authorization); }
        let response = self.auth_post("/oauth/token", json!({"grant_type":"refresh_token","refresh_token":current.refresh_token,"client_id":self.id,"redirect_uri":self.refresh_redirect}))
            .map_err(|_| Error::UnknownWrite)?;
        match response.status().as_u16() {
            200 => {
                let next = token(response).map_err(|_| Error::UnknownWrite)?;
                if next.refresh_token == current.refresh_token { return Err(Error::UnknownWrite); }
                Ok(next)
            },
            400|401|403 => Err(Error::Authorization), 429 => Err(Error::RateLimited(retry_after(&response))), _ => Err(Error::UnknownWrite),
        }
    }
    pub fn revoke(&self, tokens: &Tokens) -> Result<()> {
        if !tokens.valid() { return Err(Error::Authorization); }
        let response = self.auth_post("/oauth/revoke", json!({"token":tokens.access_token,"client_id":self.id}))?;
        match response.status().as_u16() { 200|204 => Ok(()), 401|403 => Err(Error::Authorization), 429 => Err(Error::RateLimited(retry_after(&response))), _ => Err(Error::Response) }
    }
    pub fn account(&self, tokens: &Tokens) -> Result<Account> {
        if !tokens.valid() { return Err(Error::Authorization); }
        let response = self.http.get("https://api.trakt.tv/users/settings").header("Content-Type", "application/json")
            .header("User-Agent", "TSUGI").header("trakt-api-key", &self.id).header("trakt-api-version", "2")
            .header("Authorization", format!("Bearer {}", tokens.access_token)).call().map_err(|_| Error::Network)?;
        match response.status().as_u16() { 200 => {}, 401|403 => return Err(Error::Authorization), 429 => return Err(Error::RateLimited(retry_after(&response))), _ => return Err(Error::Response) }
        let Settings { user } = read(response)?;
        let uuid = user.ids.uuid;
        let username = user.username.trim().to_owned();
        if !(8..=128).contains(&uuid.len()) || !uuid.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') || username.is_empty() || username.len() > 128 || username.chars().any(char::is_control) { return Err(Error::Response); }
        Ok(Account { uuid, username })
    }
}

#[derive(Clone, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all="lowercase")]
enum MediaId { Imdb(String), Tmdb(u32) }
#[derive(Clone, Eq, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Completion { id: MediaId, episode: Option<(u32,u32)>, watched_at: String }
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Receipt { Confirmed, NotFound }

fn imdb(value: &str) -> bool {
    value.strip_prefix("tt").is_some_and(|s| (1..=12).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_digit()) && s.bytes().any(|b| b != b'0'))
}
fn canonical(s: &str) -> Option<u32> { s.parse::<u32>().ok().filter(|n| n.to_string() == s) }
fn watched_utc(when: &str) -> bool {
    when.len() == 24 && when.bytes().enumerate().all(|(i,b)| match i {
        4|7=> b==b'-', 10=> b==b'T', 13|16=> b==b':', 19=> b==b'.', 23=> b==b'Z', _=> b.is_ascii_digit(),
    })
}
impl Completion {
    pub fn from_watch(kind: &str, item: &str, video: &str, watched_at: &str) -> Option<Self> {
        let prefix = match kind { "movie"=>"tmdb:movie:", "series"=>"tmdb:tv:", _=>return None };
        let id = if imdb(item) { MediaId::Imdb(item.into()) }
            else { MediaId::Tmdb(canonical(item.strip_prefix(prefix)?).filter(|n| *n > 0)?) };
        let episode = if kind == "movie" {
            if item != video { return None; } None
        } else {
            let (season,no) = video.strip_prefix(item)?.strip_prefix(':')?.split_once(':')?;
            Some((canonical(season)?,canonical(no)?))
        };
        let entry = Self { id, episode, watched_at: watched_at.into() };
        entry.valid().then_some(entry)
    }
    pub fn valid(&self) -> bool { watched_utc(&self.watched_at)
        && match &self.id { MediaId::Imdb(v)=>imdb(v), MediaId::Tmdb(id)=>*id>0 }
        && self.episode.is_none_or(|(season,no)| season<=1_000 && (1..=10_000).contains(&no))
    }
    fn body(&self) -> Value {
        let ids = match &self.id { MediaId::Imdb(id) => json!({"imdb":id}), MediaId::Tmdb(id) => json!({"tmdb":id}) };
        match self.episode {
            Some((season,episode))=>json!({"shows":[{"ids":ids,"seasons":[{"number":season,"episodes":[{"number":episode,"watched_at":self.watched_at}]}]}]}),
            None=>json!({"movies":[{"ids":ids,"watched_at":self.watched_at}]}),
        }
    }
}
fn receipt(episode: bool, value: &Value) -> Result<Receipt> {
    let missing = value["not_found"].as_object().ok_or(Error::UnknownWrite)?;
    if missing.keys().any(|k| !matches!(k.as_str(),"movies"|"shows"|"seasons"|"episodes")) || missing.values().any(|v| !v.is_array()) { return Err(Error::UnknownWrite); }
    let count = |field: &str| -> Option<(u64,u64)> {
        let row = &value[field];
        if ["shows","seasons"].iter().any(|key| row.get(key).is_some_and(|v| v.as_u64()!=Some(0))) { return None; }
        Some((row["movies"].as_u64()?, row["episodes"].as_u64()?))
    };
    let added = count("added").ok_or(Error::UnknownWrite)?;
    let updated = count("updated").ok_or(Error::UnknownWrite)?;
    let not_found = missing.values().any(|v| v.as_array().is_some_and(|a| !a.is_empty()));
    if not_found && added == (0,0) && updated == (0,0) { return Ok(Receipt::NotFound); }
    if !not_found && added.0.checked_add(updated.0) == Some(if episode {0}else{1}) &&
        added.1.checked_add(updated.1) == Some(if episode {1}else{0}) { return Ok(Receipt::Confirmed); }
    Err(Error::UnknownWrite)
}
impl Client {
    pub fn add_history(&self, tokens: &Tokens, completion: &Completion) -> Result<Receipt> {
        if !tokens.valid() { return Err(Error::Authorization); }
        if !completion.valid() { return Err(Error::Configuration); }
        let response = self.http.post("https://api.trakt.tv/sync/history").header("Content-Type", "application/json")
            .header("User-Agent", "TSUGI").header("trakt-api-key", &self.id).header("trakt-api-version", "2")
            .header("Authorization", format!("Bearer {}",tokens.access_token)).send(completion.body().to_string()).map_err(|_| Error::UnknownWrite)?;
        match response.status().as_u16() {
            200|201 => receipt(completion.episode.is_some(), &read::<Value>(response).map_err(|_| Error::UnknownWrite)?),
            401|403 => Err(Error::Authorization), 429 => Err(Error::RateLimited(retry_after(&response))),
            _ => Err(Error::UnknownWrite),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const AT:&str="2026-01-02T03:04:05.000Z";
    #[test]
    fn device_status_exposes_only_the_user_facing_code() {
        let now=Instant::now();
        let device=Device {
            wire:DeviceResponse { device_code:"private-device-code".into(),user_code:"ABC-123".into(),
                verification_url:"https://auth.trakt.tv/activate".into(),expires_in:600,interval:6 },
            expires:now+Duration::from_secs(600),next_poll:now+Duration::from_secs(6),
        };
        let status=device.status();
        assert_eq!(status["userCode"],"ABC-123");
        assert_eq!(status["verificationUrl"],"https://auth.trakt.tv/activate");
        assert!(!status.to_string().contains("private-device-code"));
    }
    #[test]
    fn only_exact_film_or_one_episode() {
        let film=Completion::from_watch("movie","tt1234567","tt1234567",AT).unwrap();
        assert_eq!(film.body(),json!({"movies":[{"ids":{"imdb":"tt1234567"},"watched_at":AT}]}));
        let show=Completion::from_watch("series","tmdb:tv:123","tmdb:tv:123:0:2",AT).unwrap();
        assert_eq!(show.body(),json!({"shows":[{"ids":{"tmdb":123},"seasons":[{"number":0,"episodes":[{"number":2,"watched_at":AT}]}]}]}));
        for (kind,item,video) in [("series","tt123","tt123"),("series","tt123","tt123:1:0"),("series","tt123","tt123:01:2"),("series","tt123","tt124:1:2"),("series","tmdb:movie:123","tmdb:movie:123:1:2"),("series","tt123","tt123:1:2:3"),("anime.series","tt123","tt123:1:2"),("movie","tt123","tt123:1:2")] {
            assert!(Completion::from_watch(kind,item,video,AT).is_none());
        }
    }
    #[test]
    fn rejects_uncertain_or_cross_kind_receipts() {
        let event=json!({"added":{"movies":0,"episodes":1},"updated":{"movies":0,"episodes":0},"not_found":{"movies":[],"shows":[],"episodes":[],"seasons":[]}});
        assert_eq!(receipt(true,&event),Ok(Receipt::Confirmed));
        assert_eq!(receipt(false,&event),Err(Error::UnknownWrite));
        let mut broad=event; broad["added"]["shows"]=json!(1);
        assert_eq!(receipt(true,&broad),Err(Error::UnknownWrite));
        assert_eq!(receipt(true,&json!({})),Err(Error::UnknownWrite));
    }
}
