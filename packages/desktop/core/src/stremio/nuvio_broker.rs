//! Restricted public HTTP transport shared by the Nuvio evaluation and
//! the native Light Novel bridge. Callers must bind a broker to a reviewed
//! extension revision and keep it outside the untrusted guest runtime.
use std::{
    collections::BTreeSet,
    io::Read,
    net::{IpAddr, SocketAddr},
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, Instant},
};
use ureq::{
    config::{Config, IpFamily},
    http::Uri,
    unversioned::{
        resolver::{DefaultResolver, ResolvedSocketAddrs, Resolver},
        transport::{DefaultConnector, NextTimeout},
    },
};
use url::{Host, Url};

const MAX_ORIGINS: usize = 16;
const MAX_URL: usize = 4096;
const MAX_ATTEMPTS: usize = 4;
const MAX_BODY: usize = 1024 * 1024;
const MAX_NOVEL_COVER: usize = 2 * 1024 * 1024;
const MAX_SESSION: Duration = Duration::from_secs(30);
const MAX_CALL: Duration = Duration::from_secs(8);
type Result<T> = std::result::Result<T, &'static str>;

pub(super) fn https_url(raw: &str) -> Option<Url> {
    if raw.is_empty() || raw.len() > MAX_URL || raw.contains('\\')
        || raw.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return None;
    }
    let authority = raw.strip_prefix("https://")?.split(['/', '?', '#']).next()?;
    if authority.is_empty() || authority.contains('@') { return None; }
    let url = Url::parse(raw).ok()?;
    let Some(Host::Domain(host)) = url.host() else { return None; };
    if url.scheme() != "https" || url.port_or_known_default() != Some(443)
        || !url.username().is_empty() || url.password().is_some() || url.fragment().is_some()
        || host.len() > 253 || !host.contains('.') || host.ends_with('.')
        || [".localhost", ".local", ".internal", ".localdomain", ".home", ".lan", ".arpa"]
            .iter().any(|suffix| host.ends_with(*suffix))
        || host.split('.').any(|label| label.is_empty() || label.len() > 63
            || label.starts_with('-') || label.ends_with('-')
            || !label.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')) {
        return None;
    }
    Some(url)
}

// Initial compatibility subset: IPv4 only. Conservatively refuse all
// special-use ranges (including publicly reachable special assignments).
// This cannot prove how a particular local network routes a public address.
fn public_socket(addr: &SocketAddr) -> bool {
    if addr.port() != 443 { return false; }
    let IpAddr::V4(ip) = addr.ip() else { return false; };
    let [a, b, c, _] = ip.octets();
    !matches!(a, 0 | 10 | 127 | 224..=255)
        && !(a == 100 && (64..=127).contains(&b))
        && !(a == 169 && b == 254)
        && !(a == 172 && (16..=31).contains(&b))
        && !(a == 192 && (b == 168
            || (b == 0 && matches!(c, 0 | 2))
            || (b == 88 && c == 99)
            || (b == 31 && c == 196)
            || (b == 52 && c == 193)
            || (b == 175 && c == 48)))
        && !(a == 198 && (matches!(b, 18 | 19) || (b == 51 && c == 100)))
        && !(a == 203 && b == 0 && c == 113)
}

#[derive(Debug)]
struct GuardedResolver<R> {
    origin: String,
    inner: R,
}
impl<R: Resolver> Resolver for GuardedResolver<R> {
    fn resolve(&self, uri: &Uri, config: &Config, timeout: NextTimeout)
        -> std::result::Result<ResolvedSocketAddrs, ureq::Error> {
        let allowed = https_url(&uri.to_string())
            .is_some_and(|url| url.origin().ascii_serialization() == self.origin);
        if !allowed || config.proxy().is_some() || config.ip_family() != IpFamily::Ipv4Only {
            return Err(ureq::Error::HostNotFound);
        }
        // The default connector dials these exact socket addresses. Reject
        // the entire returned IPv4 set on any forbidden entry; never validate
        // via one DNS lookup and then pass the hostname for a second lookup.
        let addresses = self.inner.resolve(uri, config, timeout)?;
        if addresses.is_empty() || !addresses.iter().all(public_socket) {
            return Err(ureq::Error::HostNotFound);
        }
        Ok(addresses)
    }
}

fn config(timeout: Duration) -> Config {
    ureq::Agent::config_builder()
        .https_only(true).proxy(None).ip_family(IpFamily::Ipv4Only)
        .max_redirects(0).max_idle_connections(0)
        .http_status_as_error(false)
        .timeout_global(Some(timeout)).timeout_resolve(Some(timeout.min(Duration::from_secs(3))))
        .build()
}

fn read_body(reader: impl Read, limit: usize) -> Result<Vec<u8>> {
    let mut body = Vec::new();
    reader.take((limit + 1) as u64).read_to_end(&mut body).map_err(|_| "broker-network")?;
    if body.len() > limit { return Err("broker-body-limit"); }
    Ok(body)
}

fn guarded_agent(url: &Url, timeout: Duration) -> ureq::Agent {
    let resolver = GuardedResolver {
        origin: url.origin().ascii_serialization(),
        inner: DefaultResolver::default(),
    };
    ureq::Agent::with_parts(config(timeout), DefaultConnector::default(), resolver)
}

/// Reuse the exact-address public DNS guard for a user-selected Vault file.
/// Access mode is deliberately credential-free; host changes, proxies and redirects are refused.
#[cfg(windows)]
pub(crate) fn vault_file_agent(raw: &str, timeout: Duration) -> Option<ureq::Agent> {
    let url = vault_video_url(raw)?;
    let resolver = GuardedResolver {
        origin: url.origin().ascii_serialization(),
        inner: DefaultResolver::default(),
    };
    let config = ureq::Agent::config_builder()
        .https_only(true).proxy(None).ip_family(IpFamily::Ipv4Only)
        .max_redirects(0).max_idle_connections(0)
        .timeout_global(Some(timeout)).timeout_connect(Some(Duration::from_secs(20)))
        .timeout_resolve(Some(Duration::from_secs(3))).build();
    Some(ureq::Agent::with_parts(config, DefaultConnector::default(), resolver))
}

fn vault_video_url(raw: &str) -> Option<Url> {
    https_url(raw).filter(|url| url.query().is_none() && url.path().to_ascii_lowercase().ends_with(".mp4"))
}

pub(crate) fn vault_file_target(raw: &str) -> bool { vault_video_url(raw).is_some() }

fn request_https(url: &Url, timeout: Duration) -> Result<ureq::http::Response<ureq::Body>> {
    // No caller headers, cookies, authentication, body, method or proxy.
    guarded_agent(url, timeout).get(url.as_str()).header("Accept", "*/*")
        .header("User-Agent", "TSUGI-Nuvio-Broker/1")
        .call().map_err(|_| "broker-network")
}

fn fetch_https(url: &Url, timeout: Duration) -> Result<Vec<u8>> {
    // The existing Nuvio path still refuses all redirects.
    let response = request_https(url, timeout)?;
    if !response.status().is_success() { return Err("broker-status"); }
    read_body(response.into_body().into_reader(), MAX_BODY)
}

#[derive(Debug, PartialEq, Eq)]
pub struct NovelPage {
    pub body: Vec<u8>,
    pub status: u16,
    pub final_url: Url,
}

enum NovelHop {
    Page(Vec<u8>, u16),
    Redirect(String),
}

fn novel_hop(url: &Url, timeout: Duration) -> Result<NovelHop> {
    classify_novel_response(request_https(url, timeout)?)
}

fn classify_novel_response(response: ureq::http::Response<ureq::Body>) -> Result<NovelHop> {
    if response.headers().get("cf-mitigated").is_some_and(|value| {
        value.to_str().is_ok_and(|value| value.eq_ignore_ascii_case("challenge"))
    }) {
        return Err("novel-site-denied");
    }
    let status = response.status().as_u16();
    match status {
        200..=299 => read_body(response.into_body().into_reader(), MAX_BODY).map(|body| NovelHop::Page(body,status)),
        // Some public search endpoints represent an empty result as 404.
        // Give that status to the parser, not the site's error page.
        404 => Ok(NovelHop::Page(Vec::new(),status)),
        301 | 302 | 303 | 307 | 308 => response.headers()
            .get(ureq::http::header::LOCATION)
            .and_then(|value| value.to_str().ok())
            .filter(|value| !value.is_empty() && value.len() <= MAX_URL)
            .map(|value| NovelHop::Redirect(value.to_owned()))
            .ok_or("novel-redirect-invalid"),
        401 | 403 => Err("novel-site-denied"),
        429 => Err("novel-site-rate-limited"),
        500..=599 => Err("novel-site-unavailable"),
        _ => Err("broker-status"),
    }
}

fn novel_destination(url: &Url) -> bool {
    // The redirect path must not bypass the novel-only destination checks.
    let denied = |value: &str| {
        let value = value.to_ascii_lowercase();
        value.contains("cdn-cgi") || value.contains(".within.website")
    };
    let raw = url.as_str();
    !denied(raw)
        && !url::form_urlencoded::parse(raw.as_bytes()).any(|(key, value)| denied(&key) || denied(&value))
        && !url.query_pairs().any(|(key, _)| key.eq_ignore_ascii_case("token"))
}

fn madara_slug(part: &str) -> bool {
    if part.is_empty() || part.len() > 220 || matches!(part, "." | "..") { return false; }
    let bytes=part.as_bytes();
    let mut i=0;
    while i<bytes.len() {
        let c=bytes[i];
        if c.is_ascii_alphanumeric() || matches!(c,b'-'|b'_'|b'.') { i+=1; continue; }
        if c!=b'%' || i+2>=bytes.len() { return false; }
        let Some(value)=part.get(i+1..i+3).and_then(|hex|u8::from_str_radix(hex,16).ok()) else { return false; };
        // Accept encoded non-ASCII slugs, never encoded separators, controls
        // or traversal. The URL parser/resolver still validates the origin.
        if value<0x80 { return false; }
        i+=3;
    }
    true
}

fn madara_index_body(url: &Url, id: Option<u32>) -> Result<String> {
    if url.query().is_some() || !novel_destination(url) { return Err("novel-operation-denied"); }
    match id {
        Some(post) if (1..=999_999_999).contains(&post) && url.path() == "/wp-admin/admin-ajax.php" =>
            Ok(format!("action=manga_get_chapters&manga={post}")),
        None => {
            let path = url.path().trim_end_matches('/');
            let novel = path.strip_suffix("/ajax/chapters").ok_or("novel-operation-denied")?;
            let segments: Vec<_> = novel.strip_prefix('/').ok_or("novel-operation-denied")?.split('/').collect();
            if segments.is_empty() || segments.len() > 8 || segments.iter().any(|part| !madara_slug(part)) { return Err("novel-operation-denied"); }
            Ok(String::new())
        }
        _ => Err("novel-operation-denied"),
    }
}

/// A short-lived, serial native session. Review origins must be supplied by
/// the future native supervisor, never taken directly from script requests.
/// No raw URL or response is included in errors or display state here.
/// HTTP-library trace logging and full supervisor cancellation/revocation
/// must be reviewed separately before any production use.
pub struct Broker {
    origins: BTreeSet<String>,
    started: Instant,
    attempts: usize,
}
impl Broker {
    pub fn from_reviewed_origins(origins: &[&str]) -> Result<Self> {
        if origins.is_empty() || origins.len() > MAX_ORIGINS { return Err("broker-origins"); }
        let mut reviewed = BTreeSet::new();
        for origin in origins {
            let url = https_url(origin).ok_or("broker-origins")?;
            if url.origin().ascii_serialization() != *origin || !reviewed.insert((*origin).to_owned()) {
                return Err("broker-origins");
            }
        }
        Ok(Self { origins: reviewed, started: Instant::now(), attempts: 0 })
    }

    /// One anonymous public homepage request; never follow redirects or read a payload.
    pub fn reader_website_status(&mut self, raw: &str, cancelled: &AtomicBool) -> Result<&'static str> {
        self.attempt(raw, cancelled, |url, timeout| {
            if url.path() != "/" || url.query().is_some() { return Err("broker-url"); }
            let response = guarded_agent(url, timeout.min(Duration::from_secs(4)))
                .get(url.as_str()).header("User-Agent", "TSUGI-Source-Status/1")
                .call().map_err(|_| "broker-network")?;
            let challenged = response.headers().get("cf-mitigated").is_some_and(|value|
                value.to_str().is_ok_and(|value| value.eq_ignore_ascii_case("challenge")));
            Ok(reader_site_status(response.status().as_u16(), challenged))
        })
    }

    pub fn get(&mut self, raw: &str, cancelled: &AtomicBool) -> Result<Vec<u8>> {
        self.get_with(raw, cancelled, fetch_https)
    }

    /// Novel pages can canonicalize a path on the same approved HTTPS
    /// origin. Each individual hop uses the guarded resolver and shares the
    /// original four-attempt budget. Cross-origin moves require new review.
    pub fn get_novel_page(&mut self, raw: &str, cancelled: &AtomicBool) -> Result<NovelPage> {
        self.get_novel_with(raw, cancelled, novel_hop)
    }

    /// The reviewed Madara package can read its anonymous chapter list.
    /// No arbitrary POST, form, headers, cookies, or redirect are accepted.
    pub fn get_madara_index(&mut self, raw: &str, id: Option<u32>, cancelled: &AtomicBool) -> Result<NovelPage> {
        self.get_madara_with(raw, id, cancelled, |url, body, timeout| {
            let request = guarded_agent(url, timeout).post(url.as_str())
                .header("Accept", "text/html")
                .header("X-Requested-With", "XMLHttpRequest")
                .header("User-Agent", "TSUGI-Nuvio-Broker/1");
            let response = if body.is_empty() {
                request.send_empty()
            } else {
                request.header("Content-Type", "application/x-www-form-urlencoded").send(body.as_bytes())
            }.map_err(|_| "broker-network")?;
            classify_novel_response(response)
        })
    }

    fn get_madara_with<F>(&mut self, raw: &str, id: Option<u32>, cancelled: &AtomicBool, transport: F) -> Result<NovelPage>
    where F: FnOnce(&Url, &str, Duration) -> Result<NovelHop> {
        self.attempt(raw, cancelled, |url, timeout| {
            let body = madara_index_body(url, id)?;
            match transport(url, &body, timeout)? {
                NovelHop::Page(body,status) if body.len() <= MAX_BODY =>
                    Ok(NovelPage { body,status,final_url:url.clone() }),
                NovelHop::Page(..) => Err("broker-body-limit"),
                NovelHop::Redirect(_) => Err("novel-redirect-origin"),
            }
        })
    }

    pub fn get_novel_cover(&mut self, raw: &str, cancelled: &AtomicBool) -> Result<Vec<u8>> {
        // Cover transport stays redirect-free with its own small byte limit.
        self.attempt(raw, cancelled, |url, timeout| {
            let response = request_https(url, timeout)?;
            if !response.status().is_success() { return Err("broker-status"); }
            read_body(response.into_body().into_reader(), MAX_NOVEL_COVER)
        })
    }

    fn get_novel_with<F>(&mut self, raw: &str, cancelled: &AtomicBool, mut transport: F) -> Result<NovelPage>
    where F: FnMut(&Url, Duration) -> Result<NovelHop> {
        let mut current = https_url(raw).ok_or("broker-url")?;
        let origin = current.origin();
        let mut visited = BTreeSet::from([current.clone()]);
        for redirects in 0..=2 {
            if !novel_destination(&current) { return Err("novel-site-denied"); }
            match self.attempt(current.as_str(), cancelled, &mut transport)? {
                NovelHop::Page(body,status) if body.len() <= MAX_BODY =>
                    return Ok(NovelPage { body,status,final_url:current }),
                NovelHop::Page(..) => return Err("broker-body-limit"),
                NovelHop::Redirect(location) => {
                    if redirects == 2 { return Err("novel-redirect-limit"); }
                    if location.contains('\\') || location.chars().any(|c| c.is_control() || c.is_whitespace()) {
                        return Err("novel-redirect-invalid");
                    }
                    let next = current.join(&location).map_err(|_| "novel-redirect-invalid")?;
                    let next = https_url(next.as_str()).ok_or("novel-redirect-invalid")?;
                    if next.origin() != origin { return Err("novel-redirect-origin"); }
                    if !visited.insert(next.clone()) { return Err("novel-redirect-limit"); }
                    current = next;
                }
            }
        }
        Err("novel-redirect-limit")
    }

    fn get_with<F>(&mut self, raw: &str, cancelled: &AtomicBool, transport: F) -> Result<Vec<u8>>
    where F: FnOnce(&Url, Duration) -> Result<Vec<u8>> {
        let body = self.attempt(raw, cancelled, transport)?;
        if body.len() > MAX_BODY { return Err("broker-body-limit"); }
        Ok(body)
    }

    fn attempt<T, F>(&mut self, raw: &str, cancelled: &AtomicBool, transport: F) -> Result<T>
    where F: FnOnce(&Url, Duration) -> Result<T> {
        if cancelled.load(Ordering::Acquire) { return Err("broker-cancelled"); }
        let remaining = MAX_SESSION.saturating_sub(self.started.elapsed());
        if remaining.is_zero() { return Err("broker-timeout"); }
        if self.attempts >= MAX_ATTEMPTS { return Err("broker-attempt-limit"); }
        // Count malformed, failed, and successful calls alike. At most four
        // bounded bodies (plus one overflow-detection byte each) are read.
        self.attempts += 1;
        let url = https_url(raw).ok_or("broker-url")?;
        if !self.origins.contains(&url.origin().ascii_serialization()) { return Err("broker-origin"); }
        let result = transport(&url, remaining.min(MAX_CALL));
        // Blocking calls have finite timeout, not immediate interruption.
        // Discard late/cancelled data; do not start another network request.
        if cancelled.load(Ordering::Acquire) { return Err("broker-cancelled"); }
        if self.started.elapsed() >= MAX_SESSION { return Err("broker-timeout"); }
        result
    }
}

fn reader_site_status(status: u16, challenged: bool) -> &'static str {
    if challenged { return "verification-required"; }
    match status {
        200..=299 => "website-responded",
        401 | 403 => "website-refused",
        429 => "rate-limited",
        500..=599 => "website-error",
        _ => "unverified",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preinstall_website_result_is_narrow_and_refusal_is_distinct_from_verification() {
        assert_eq!(reader_site_status(200, false), "website-responded");
        assert_eq!(reader_site_status(403, true), "verification-required");
        assert_eq!(reader_site_status(403, false), "website-refused");
        assert_eq!(reader_site_status(503, false), "website-error");
        assert_eq!(reader_site_status(503, true), "verification-required");
        assert_eq!(reader_site_status(429, false), "rate-limited");
        assert_eq!(reader_site_status(302, false), "unverified");
        assert_eq!(reader_site_status(404, false), "unverified");
    }

    #[test]
    fn madara_chapter_index_only_sends_bounded_read_only_shapes() {
        let stop=AtomicBool::new(false);
        let mut broker=Broker::from_reviewed_origins(&["https://fiction.example.org"]).unwrap();
        let reply=broker.get_madara_with("https://fiction.example.org/wp-admin/admin-ajax.php",Some(42),&stop,|url,body,_|{
            assert_eq!(url.path(),"/wp-admin/admin-ajax.php");
            assert_eq!(body,"action=manga_get_chapters&manga=42");
            Ok(NovelHop::Page(b"sample index".to_vec(),200))
        }).unwrap();
        assert_eq!(reply.status,200);
        let moved=broker.get_madara_with("https://fiction.example.org/novel/%E6%9C%AC/ajax/chapters/",None,&stop,|url,body,_|{
            assert_eq!(url.path(),"/novel/%E6%9C%AC/ajax/chapters/");
            assert!(body.is_empty());
            Ok(NovelHop::Redirect("/login".into()))
        });
        assert_eq!(moved,Err("novel-redirect-origin"));
        assert_eq!(broker.attempts,2);
    }

    #[test]
    fn madara_index_rejects_all_unreviewed_routes_before_transport() {
        let stop=AtomicBool::new(false);
        for (url,id) in [
            ("https://elsewhere.example.org/wp-admin/admin-ajax.php",Some(42)),
            ("https://fiction.example.org/wp-admin/admin-ajax.php?action=other",Some(42)),
            ("https://fiction.example.org/wp-admin/admin-ajax.php",None),
            ("https://fiction.example.org/novel/sample/ajax/chapters/",Some(42)),
            ("https://fiction.example.org/wp-admin/admin-ajax.php",Some(0)),
            ("https://fiction.example.org/wp-admin/admin-ajax.php",Some(1_000_000_000)),
            ("https://fiction.example.org/write",None),
            ("https://fiction.example.org/novel/s%2fle/ajax/chapters/",None),
            ("https://fiction.example.org/ajax/chapters/",None),
        ] {
            let mut broker=Broker::from_reviewed_origins(&["https://fiction.example.org"]).unwrap();
            assert!(broker.get_madara_with(url,id,&stop,|_,_,_|panic!("invalid shape reached transport")).is_err());
        }
    }

    #[test]
    fn refuses_nonpublic_and_non_ipv4_socket_addresses() {
        for raw in [
            "0.1.2.3:443", "10.1.2.3:443", "100.64.0.1:443", "100.127.0.1:443",
            "127.1.2.3:443", "169.254.169.254:443", "172.16.0.1:443", "172.31.255.255:443",
            "192.0.0.9:443", "192.0.2.1:443", "192.88.99.1:443", "192.168.0.1:443",
            "198.18.0.1:443", "198.19.0.1:443", "198.51.100.1:443", "203.0.113.1:443",
            "224.0.0.1:443", "240.0.0.1:443", "255.255.255.255:443", "[::1]:443",
            "[::ffff:127.0.0.1]:443", "[2001:4860:4860::8888]:443", "8.8.8.8:80",
        ] {
            assert!(!public_socket(&raw.parse().unwrap()), "{raw}");
        }
        for raw in ["8.8.8.8:443", "1.1.1.1:443", "100.63.255.255:443", "172.32.0.1:443"] {
            assert!(public_socket(&raw.parse().unwrap()), "{raw}");
        }
    }

    #[test]
    fn origin_review_is_exact_canonical_https_and_has_no_wildcards() {
        for raw in ["http://example.org", "https://example.org/", "https://EXAMPLE.org",
            "https://example.org:8443", "https://example.org:443", "https://*.example.org",
            "https://@example.org", "https://127.0.0.1", "https://host.local",
            "https://host.home.arpa", "https://example.org.", "https://example.org?x=1"] {
            assert!(Broker::from_reviewed_origins(&[raw]).is_err(), "{raw}");
        }
        assert!(Broker::from_reviewed_origins(&["https://example.org", "https://example.org"]).is_err());
        let cancel = AtomicBool::new(false);
        let mut broker = Broker::from_reviewed_origins(&["https://example.org"]).unwrap();
        for raw in ["https://example.org.evil.net/x", "https://sub.example.org/x",
            "https://example.org@evil.net/x", "https://2130706433/x"] {
            assert!(broker.get_with(raw, &cancel, |_, _| panic!("unreviewed transport")).is_err());
        }
        assert_eq!(broker.attempts, MAX_ATTEMPTS);
        assert_eq!(broker.get_with("https://example.org/x", &cancel, |_, _| panic!("budget")), Err("broker-attempt-limit"));
    }

    #[derive(Debug)]
    struct FixedResolver(Vec<SocketAddr>);
    impl Resolver for FixedResolver {
        fn resolve(&self, _: &Uri, _: &Config, _: NextTimeout)
            -> std::result::Result<ResolvedSocketAddrs, ureq::Error> {
            let mut result = self.empty();
            for addr in &self.0 { result.push(*addr); }
            Ok(result)
        }
    }

    #[test]
    fn resolver_rejects_mixed_sets_and_preserves_exact_checked_addresses() {
        fn timeout() -> NextTimeout {
            NextTimeout {
                after: ureq::unversioned::transport::time::Duration::NotHappening,
                reason: ureq::Timeout::Global,
            }
        }
        let cfg = config(MAX_CALL);
        let uri: Uri = "https://example.org/x".parse().unwrap();
        let public: SocketAddr = "8.8.8.8:443".parse().unwrap();
        let private: SocketAddr = "127.0.0.1:443".parse().unwrap();
        let resolver = |rows| GuardedResolver { origin: "https://example.org".into(), inner: FixedResolver(rows) };
        assert!(resolver(vec![public, private]).resolve(&uri, &cfg, timeout()).is_err());
        assert!(resolver(vec![]).resolve(&uri, &cfg, timeout()).is_err());
        let checked = resolver(vec![public]).resolve(&uri, &cfg, timeout()).unwrap();
        assert_eq!(checked.iter().copied().collect::<Vec<_>>(), vec![public]);
        let other: Uri = "https://other.example.org/x".parse().unwrap();
        assert!(resolver(vec![public]).resolve(&other, &cfg, timeout()).is_err());
        assert!(resolver(vec![public]).resolve(&uri, &Config::default(), timeout()).is_err());
        assert_eq!(cfg.max_redirects(), 0);
        assert!(cfg.proxy().is_none());
        assert!(cfg.https_only());
    }

    #[test]
    fn novels_accept_only_bounded_same_origin_canonical_redirects() {
        let cancel = AtomicBool::new(false);
        let mut broker = Broker::from_reviewed_origins(&["https://example.org", "https://other.example.org"]).unwrap();
        let mut seen = Vec::new();
        let result = broker.get_novel_with("https://example.org/a", &cancel, |url, _| {
            seen.push(url.path().to_owned());
            match url.path() {
                "/a" => Ok(NovelHop::Redirect("/b".into())),
                "/b" => Ok(NovelHop::Redirect("https://example.org/chapter/1".into())),
                "/chapter/1" => Ok(NovelHop::Page(vec![1, 2, 3],200)),
                _ => panic!("unexpected fetch"),
            }
        });
        let page=result.unwrap();
        assert_eq!(page.body, vec![1, 2, 3]);
        assert_eq!(page.status,200);
        assert_eq!(page.final_url.as_str(),"https://example.org/chapter/1");
        assert_eq!(seen, ["/a", "/b", "/chapter/1"]);
        assert_eq!(broker.attempts, 3);
        assert_eq!(broker.get_novel_with("https://example.org/a", &cancel, |_, _| {
            Ok(NovelHop::Redirect("/b".into()))
        }), Err("broker-attempt-limit"));
    }

    #[test]
    fn novels_preserve_an_ordinary_not_found_status() {
        let cancel = AtomicBool::new(false);
        let mut broker = Broker::from_reviewed_origins(&["https://example.org"]).unwrap();
        let reply = broker.get_novel_with("https://example.org/search", &cancel, |_, _|
            Ok(NovelHop::Page(Vec::new(),404))).unwrap();
        assert_eq!(reply.status,404);
        assert!(reply.body.is_empty());
        assert_eq!(reply.final_url.path(),"/search");
    }

    #[test]
    fn novels_reject_host_changes_challenge_paths_loops_and_late_hops() {
        let cancel = AtomicBool::new(false);
        for (next, expected) in [
            ("https://other.example.org/a", "novel-redirect-origin"),
            ("//127.0.0.1/a", "novel-redirect-invalid"),
            ("http://example.org/a", "novel-redirect-invalid"),
            ("//user:password@example.org/a", "novel-redirect-invalid"),
            ("/cdn-cgi/challenge-platform", "novel-site-denied"),
            ("/%63dn-cgi/challenge-platform", "novel-site-denied"),
            ("/chapter?token=private", "novel-site-denied"),
            ("/a", "novel-redirect-limit"),
        ] {
            let mut broker = Broker::from_reviewed_origins(&["https://example.org", "https://other.example.org"]).unwrap();
            let mut calls = 0;
            let result = broker.get_novel_with("https://example.org/a", &cancel, |_, _| {
                calls += 1;
                Ok(NovelHop::Redirect(next.to_owned()))
            });
            assert_eq!(result, Err(expected), "{next}");
            assert_eq!(calls, 1, "{next}");
        }
        let mut broker = Broker::from_reviewed_origins(&["https://example.org"]).unwrap();
        assert_eq!(broker.get_novel_with("https://example.org/a", &cancel, |_, _| {
            cancel.store(true, Ordering::Release);
            Ok(NovelHop::Redirect("/b".into()))
        }), Err("broker-cancelled"));
        assert_eq!(broker.attempts, 1);
    }

    #[test]
    fn bounded_session_refuses_cancelled_late_and_oversized_results() {
        let cancel = AtomicBool::new(false);
        let mut broker = Broker::from_reviewed_origins(&["https://example.org"]).unwrap();
        let url = "https://example.org/fixture?q=1";
        assert_eq!(broker.get_with(url, &cancel, |target, timeout| {
            assert_eq!(target.as_str(), url);
            assert!(timeout <= MAX_CALL && !timeout.is_zero());
            Ok(vec![1, 2, 3])
        }).unwrap(), vec![1, 2, 3]);
        assert_eq!(broker.get_with(url, &cancel, |_, _| Ok(vec![0; MAX_BODY+1])), Err("broker-body-limit"));
        assert_eq!(broker.get_with(url, &cancel, |_, _| {
            cancel.store(true, Ordering::Release); Ok(vec![1])
        }), Err("broker-cancelled"));
        assert_eq!(broker.get_with(url, &cancel, |_, _| panic!("cancelled")), Err("broker-cancelled"));
        cancel.store(false, Ordering::Release);
        broker.started = Instant::now() - MAX_SESSION;
        assert_eq!(broker.get_with(url, &cancel, |_, _| panic!("expired")), Err("broker-timeout"));
    }

    #[test]
    fn reads_only_bounded_body_and_never_fetches_unreviewed_destinations() {
        assert_eq!(read_body(&vec![0; MAX_BODY][..], MAX_BODY).unwrap().len(), MAX_BODY);
        assert_eq!(read_body(&vec![0; MAX_BODY+1][..], MAX_BODY), Err("broker-body-limit"));
        assert_eq!(read_body(&vec![0; MAX_NOVEL_COVER][..], MAX_NOVEL_COVER).unwrap().len(), MAX_NOVEL_COVER);
        assert_eq!(read_body(&vec![0; MAX_NOVEL_COVER+1][..], MAX_NOVEL_COVER), Err("broker-body-limit"));
        let mut broker = Broker::from_reviewed_origins(&["https://example.org"]).unwrap();
        let cancel = AtomicBool::new(false);
        assert_eq!(broker.get("https://localhost.invalid/fixture", &cancel), Err("broker-origin"));
        assert_eq!(broker.get("https://127.0.0.1/fixture", &cancel), Err("broker-url"));
    }
}
