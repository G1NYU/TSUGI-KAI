use std::collections::BTreeMap;

use serde::Deserialize;
use url::Url;

pub fn request_id(value: &str) -> bool {
    value.len() == 36 && value.bytes().enumerate().all(|(index, ch)| {
        if matches!(index, 8 | 13 | 18 | 23) { ch == b'-' } else { ch.is_ascii_hexdigit() }
    })
}

pub const PAGE: &str = "https://tsugi-community.localhost/discussion";

#[derive(Deserialize)]
pub struct Community {
    repo: String,
    repo_id: String,
    category: String,
    category_id: String,
    threads: BTreeMap<String, u32>,
    welcome_thread: Option<u32>,
    #[serde(default)]
    media_threads: bool,
}

fn slug(value: &str) -> bool {
    !value.is_empty() && value.len() <= 100 && value.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
}

fn node(value: &str) -> bool {
    !value.is_empty() && value.len() <= 100 && value.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'='))
}

/// A query or fragment can carry credentials, or change which chapter this is.
pub fn source_chapter_url(raw: &str) -> Option<Url> {
    let url = Url::parse(raw).ok()?;
    let url::Host::Domain(domain) = url.host()? else { return None };
    let tld = domain.trim_end_matches('.').rsplit_once('.')?.1;
    (url.scheme() == "https" && url.username().is_empty() && url.password().is_none() &&
        url.port().is_none() && url.query().is_none() && url.fragment().is_none() &&
        !url.path().trim_matches('/').is_empty() &&
        !tld.is_empty() && !matches!(tld, "local" | "localhost" | "lan" | "test" | "example" | "invalid" | "internal" | "home" | "corp" | "onion"))
        .then_some(url)
}

fn source_chapter(key: &str) -> bool {
    key.strip_prefix("source-chapter:").is_some_and(|id| id.len() == 64 &&
        id.bytes().all(|ch| ch.is_ascii_digit() || matches!(ch, b'a'..=b'f')))
}

fn chapter_number(value: &str) -> bool {
    let (whole, fraction) = match value.split_once('.') {
        Some((whole, fraction)) if !fraction.is_empty() && fraction.len() <= 4 && !fraction.ends_with('0') &&
            fraction.bytes().all(|b| b.is_ascii_digit()) => (whole, Some(fraction)),
        Some(_) => return false,
        None => (value, None),
    };
    (whole == "0" && fraction.is_some()) ||
        (!whole.starts_with('0') && !whole.is_empty() && whole.len() <= 7 && whole.bytes().all(|b| b.is_ascii_digit()))
}

fn media_target(key: &str) -> Option<(&'static str, String)> {
    let (kind, id) = key.split_once(':')?;
    let positive_id = |id: &str| !id.starts_with('0') && !id.is_empty() &&
        id.len() <= 10 && id.bytes().all(|b| b.is_ascii_digit());
    match kind {
        "manga-chapter" => {
            let (catalogue, rest) = id.split_once(':')?;
            let (series, chapter) = rest.split_once(':')?;
            if !positive_id(series) || !chapter_number(chapter) { return None; }
            let origin = match catalogue {
                "mal" => "https://myanimelist.net/manga/",
                "anilist" => "https://anilist.co/manga/",
                "mangabaka" => "https://mangabaka.org/manga/",
                _ => return None,
            };
            Some(("Manga chapter", format!("{origin}{series}")))
        }
        "manga" if request_id(id) && !id.bytes().any(|b| b.is_ascii_uppercase()) =>
            Some(("Manga chapter", format!("https://mangadex.org/chapter/{id}"))),
        "movie" | "series" => {
            let label = if kind == "movie" { "Film" } else { "Series" };
            let tmdb = if kind == "movie" { "movie" } else { "tv" };
            if let Some(number) = id.strip_prefix("tmdb:").filter(|number| positive_id(number)) {
                return Some((label, format!("https://www.themoviedb.org/{tmdb}/{number}")));
            }
            let number = id.strip_prefix("tt")?;
            (!number.is_empty() && number.len() <= 12 && number.bytes().all(|b| b.is_ascii_digit()))
                .then(|| (label, format!("https://www.imdb.com/title/{id}/")))
        }
        "anime" => {
            let (provider, id) = id.split_once(':')?;
            let origin = match provider {
                "mal" => "https://myanimelist.net/anime/",
                "anilist" => "https://anilist.co/anime/",
                _ => return None,
            };
            positive_id(id).then(|| ("Anime title", format!("{origin}{id}")))
        }
        _ => None,
    }
}

fn html_text(value: &str) -> String {
    value.replace('&', "&amp;").replace('"', "&quot;").replace('<', "&lt;").replace('>', "&gt;")
}

impl Community {
    fn parse(value: &str) -> Option<Self> {
        if value.len() > 32_768 { return None; }
        let config: Self = serde_json::from_str(value).ok()?;
        let (owner, repo) = config.repo.split_once('/')?;
        (slug(owner) && slug(repo) && node(&config.repo_id) && node(&config.category_id)
            && !config.category.is_empty() && config.category.len() <= 100
            && (config.welcome_thread.is_some() || config.media_threads || !config.threads.is_empty())
            && config.threads.keys().all(|key| key != "welcome" && !key.is_empty() && key.len() <= 200)
            && config.threads.values().all(|number| *number > 0) && config.welcome_thread != Some(0)).then_some(config)
    }

    pub fn configured() -> Option<Self> {
        option_env!("TSUGI_GISCUS_CONFIG").and_then(Self::parse)
    }

    pub fn thread_keys(&self) -> impl Iterator<Item = &str> {
        self.threads.keys().map(String::as_str).chain(self.welcome_thread.map(|_| "welcome"))
    }

    pub fn media_threads(&self) -> bool {
        self.media_threads
    }

    pub fn page(&self, key: &str, context: Option<&str>) -> Option<String> {
        let thread = if key == "welcome" { self.welcome_thread } else { self.threads.get(key).copied() };
        let (mapping, term, backlink) = if let Some(thread) = thread {
            ("number", thread.to_string(), format!("https://github.com/{}/discussions/{thread}", self.repo))
        } else {
            if !self.media_threads { return None; }
            let (label, public_url) = if source_chapter(key) {
                ("Source chapter", format!("https://github.com/{}", self.repo))
            } else { media_target(key)? };
            ("specific", format!("TSUGI {label} · {key}"), public_url)
        };
        let category = html_text(&self.category);
        let heading = context.map(str::trim).filter(|label| (key.starts_with("manga:") || key.starts_with("manga-chapter:") || source_chapter(key)) && !label.is_empty())
            .map(|label| html_text(&label.chars().take(200).collect::<String>()))
            .unwrap_or_else(|| "TSUGI Community".to_owned());
        let scope = if source_chapter(key) { "<p>This discussion is for this source’s chapter.</p>" } else { "" };
        Some(format!(r#"<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>TSUGI Community</title>
<meta name="giscus:backlink" content="{backlink}">
<style>
:root{{color-scheme:dark;background:#0e0f11;color:#f1eeea;font:14px 'Segoe UI',sans-serif}}
body{{margin:0 auto;max-width:760px;padding:24px clamp(16px,5vw,40px)}}
h1{{font-size:26px;margin:0 0 6px;letter-spacing:-.03em;overflow-wrap:anywhere}}p{{color:#a7aab2;margin:0 0 16px;line-height:1.55}}
.giscus,.giscus-frame{{width:100%;min-height:150px}}.giscus-frame{{display:block;border:0}}
</style>
<main><h1>{heading}</h1><p>Replies are public on GitHub. Sign in with GitHub to join the discussion.</p>{scope}
<div class="giscus"></div>
<script src="https://giscus.app/client.js" data-repo="{repo}" data-repo-id="{repo_id}" data-category="{category}"
 data-category-id="{category_id}" data-mapping="{mapping}" data-term="{term}" data-strict="1"
 data-reactions-enabled="1" data-emit-metadata="0" data-input-position="top"
 data-theme="dark_dimmed" data-lang="en" crossorigin="anonymous" async></script>
</main></html>"#, repo=self.repo, repo_id=self.repo_id, category_id=self.category_id))
    }
}

pub fn permits_navigation(value: &str) -> bool {
    let Ok(url) = Url::parse(value) else { return false; };
    if url.scheme() != "https" || url.port().is_some() || !url.username().is_empty() || url.password().is_some() {
        return false;
    }
    match (url.host_str(), url.path()) {
        (Some("tsugi-community.localhost"), "/discussion") => true,
        (Some("giscus.app"), "/api/oauth/authorize" | "/api/oauth/authorized") => true,
        (Some("github.com"), "/login" | "/session" | "/sessions/two-factor" | "/sessions/verified-device") => true,
        (Some("github.com"), path) => path.starts_with("/login/oauth/") || path.starts_with("/sessions/two-factor/"),
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const CONFIG: &str = r#"{"repo":"owner/tsugi-community","repo_id":"R_a123","category":"Watch & Read","category_id":"DIC_def","threads":{"manga:chapter-en":42,"manga:chapter-fr":43}}"#;

    #[test]
    fn exact_thread_only() {
        let config = Community::parse(CONFIG).unwrap();
        let english = config.page("manga:chapter-en", None).unwrap();
        assert!(english.contains("data-mapping=\"number\" data-term=\"42\""));
        assert!(english.contains("data-category=\"Watch &amp; Read\""));
        assert!(english.contains("https://giscus.app/client.js"));
        assert!(config.page("manga:chapter-fr", None).unwrap().contains("data-term=\"43\""));
        assert!(config.page("manga:unknown", None).is_none());
        assert!(Community::parse(&CONFIG.replace("owner/tsugi-community", "owner/\"payload")).is_none());
    }

    #[test]
    fn chapter_heading_is_local_text_and_never_changes_thread_identity() {
        let config = Community::parse(CONFIG).unwrap();
        let chapter = config.page("manga:chapter-en", Some("Title <tag> & \"quoted\" · Chapter 2")).unwrap();
        assert!(chapter.contains("<h1>Title &lt;tag&gt; &amp; &quot;quoted&quot; · Chapter 2</h1>"));
        assert!(chapter.contains("data-mapping=\"number\" data-term=\"42\""));
        assert!(chapter.contains("<title>TSUGI Community</title>"));
        assert!(!chapter.contains("Title <tag>"));
    }

    #[test]
    fn preview_keeps_welcome_and_resolves_only_public_media_ids() {
        let config = Community::parse(include_str!("../../../../tools/tsugi-updater-qa/giscus-community.json")).unwrap();
        assert_eq!(config.thread_keys().collect::<Vec<_>>(), ["welcome"]);
        let html = config.page("welcome", None).unwrap();
        assert!(html.contains("G1NYU/TSUGI-Community/discussions/1"));
        assert!(html.contains("data-mapping=\"number\" data-term=\"1\""));
        assert!(config.media_threads());
        let en = config.page("manga:12345678-1234-4234-8234-123456789012", None).unwrap();
        let fr = config.page("manga:12345678-1234-4234-8234-123456789013", None).unwrap();
        assert_ne!(en, fr);
        assert!(en.contains("data-mapping=\"specific\" data-term=\"TSUGI Manga chapter · manga:12345678-1234-4234-8234-123456789012\""));
        assert!(en.contains("https://mangadex.org/chapter/12345678-1234-4234-8234-123456789012"));
        assert!(config.page("movie:tt0133093", None).unwrap().contains("https://www.imdb.com/title/tt0133093/"));
        assert!(config.page("series:tmdb:1399", None).unwrap().contains("https://www.themoviedb.org/tv/1399"));
        assert!(config.page("anime:mal:5114", None).unwrap().contains("https://myanimelist.net/anime/5114"));
        for key in ["manga:chapter-fr", "movie:local:741", "series:tmdb:1:2", "anime:other:2", "anime:mal:2\""] {
            assert!(config.page(key, None).is_none(), "{key}");
        }
    }

    #[test]
    fn canonical_chapters_allow_only_supported_catalogues_and_normalized_numbers() {
        let config = Community::parse(include_str!("../../../../tools/tsugi-updater-qa/giscus-community.json")).unwrap();
        let base = "manga-chapter:mal:147438:23.5";
        let html = config.page(base, Some("Dungeon Reset · Chapter 23.5")).unwrap();
        assert!(html.contains("https://myanimelist.net/manga/147438"));
        assert!(html.contains("data-term=\"TSUGI Manga chapter · manga-chapter:mal:147438:23.5\""));
        assert!(html.contains("<h1>Dungeon Reset · Chapter 23.5</h1>"));
        for key in ["manga-chapter:mal:147438:0", "manga-chapter:mal:147438:23.50", "manga-chapter:mal:147438:01",
            "manga-chapter:unknown:147438:23", "manga-chapter:mal:147438:23/4", "manga-chapter:mal:147438:23.5:en"] {
            assert!(config.page(key,None).is_none(), "{key}");
        }
    }

    #[test]
    fn source_chapter_does_not_expose_a_source_url_or_open_generic_discussions() {
        let config = Community::parse(include_str!("../../../../tools/tsugi-updater-qa/giscus-community.json")).unwrap();
        let key = format!("source-chapter:{}", "a".repeat(64));
        let html = config.page(&key, Some("A manga · Chapter 8")).unwrap();
        assert!(html.contains(&format!("data-term=\"TSUGI Source chapter · {key}\"")));
        assert!(html.contains("https://github.com/G1NYU/TSUGI-Community"));
        assert!(html.contains("This discussion is for this source’s chapter."));
        assert!(config.page("source-chapter:local-file", None).is_none());
        assert!(source_chapter_url("https://reader.example.org/series/chapter-8").is_some());
        for raw in ["https://reader.example.org/chapter?token=private", "https://reader.example.org/#chapter",
            "https://reader.example.org/", "http://reader.example.org/chapter", "https://reader.example.test/chapter",
            "https://127.0.0.1/chapter", "https://private.internal/chapter", "https://user@reader.example.org/chapter"] {
            assert!(source_chapter_url(raw).is_none(), "{raw}");
        }
    }

    #[test]
    fn navigation_allows_only_the_discussion_and_oauth() {
        for url in [
            PAGE, "https://tsugi-community.localhost/discussion?giscus=opaque",
            "https://giscus.app/api/oauth/authorize", "https://giscus.app/api/oauth/authorized",
            "https://github.com/login", "https://github.com/login/oauth/authorize", "https://github.com/sessions/two-factor/app",
        ] { assert!(permits_navigation(url), "{url}"); }
        for url in [
            "http://tsugi-community.localhost/discussion", "https://tsugi-community.localhost/private",
            "https://github.com.evil.example/login", "https://github.com@evil.example/login",
            "https://github.com:8080/login", "https://github.com/owner/repo",
            "http://127.0.0.1:8000", "file:///test", "https://giscus.app/other",
        ] { assert!(!permits_navigation(url), "{url}"); }
    }
}
