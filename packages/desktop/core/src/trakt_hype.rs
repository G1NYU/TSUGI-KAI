//! Public Trakt insights. No user token or local viewing history enters these requests.
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{io::Read, sync::{LazyLock, Mutex}, time::{Duration, Instant}};

#[derive(Clone, Debug, Eq, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Themes {
    good: Vec<String>,
    bad: Vec<String>,
    comment_count: u64,
}

static CACHE: LazyLock<Mutex<Vec<(String, Instant, Themes)>>> = LazyLock::new(|| Mutex::new(Vec::new()));

pub fn client_id() -> Option<&'static str> {
    option_env!("TSUGI_TRAKT_CLIENT_ID").filter(|id| (24..=100).contains(&id.len()) &&
        id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'))
}

fn target(kind: &str, item_id: &str) -> Option<(&'static str, &'static str, Option<u64>)> {
    let (api, entity, namespace) = match kind {
        "movie" => ("movies", "movie", "movie:"),
        "series" => ("shows", "show", "tv:"),
        _ => return None,
    };
    if let Some(id) = item_id.strip_prefix("tt") {
        return (!id.is_empty() && id.len() <= 12 && id.bytes().all(|b| b.is_ascii_digit()))
            .then_some((api, entity, None));
    }
    let id = item_id.strip_prefix("tmdb:")?;
    let id = id.strip_prefix(namespace).unwrap_or(id);
    let number = id.parse::<u64>().ok()?;
    (number > 0 && id.len() <= 10 && number.to_string() == id).then_some((api, entity, Some(number)))
}

fn resolve_tmdb(rows: &Value, entity: &str, tmdb: u64) -> Option<u64> {
    let mut ids = rows.as_array()?.iter().filter_map(|row| {
        let ids = &row[entity]["ids"];
        (row["type"] == entity && ids["tmdb"].as_u64() == Some(tmdb))
            .then(|| ids["trakt"].as_u64().filter(|id| *id > 0)).flatten()
    });
    let selected = ids.next()?;
    ids.all(|id| id == selected).then_some(selected)
}

fn parse(value: Value) -> Option<Themes> {
    fn lines(value: &Value) -> Option<Vec<String>> {
        Some(value.as_array()?.iter().filter_map(|row| {
            let text = row["sentiment"].as_str()?.trim();
            (!text.is_empty() && text.chars().count() <= 500 && !text.chars().any(char::is_control))
                .then(|| text.to_owned())
        }).take(3).collect())
    }
    Some(Themes {
        good: lines(&value["good"])?,
        bad: lines(&value["bad"])?,
        comment_count: value["comment_count"].as_u64()?,
    })
}

pub fn load(kind: &str, item_id: &str) -> Result<Value, &'static str> {
    let key = client_id().ok_or("trakt-not-configured")?;
    let (api, entity, tmdb) = target(kind, item_id).ok_or("trakt-identity")?;
    let cache_key = format!("{api}:{}", tmdb.map_or_else(|| item_id.to_owned(), |id| id.to_string()));
    if let Ok(cache) = CACHE.lock() {
        if let Some((_, _, themes)) = cache.iter().find(|(id, at, _)| id == &cache_key && at.elapsed() < Duration::from_secs(3600)) {
            return Ok(serde_json::json!({"itemId": item_id, "mediaType": kind, "themes": themes}));
        }
    }
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .https_only(true).max_redirects(0).http_status_as_error(false)
        .timeout_global(Some(Duration::from_secs(6))).build().into();
    let get = |path: &str| -> Result<Option<Value>, &'static str> {
        let response = agent.get(format!("https://api.trakt.tv/{path}"))
            .header("trakt-api-key", key).header("trakt-api-version", "2")
            .header("Content-Type", "application/json").header("User-Agent", "TSUGI")
            .call().map_err(|_| "trakt-unavailable")?;
        match response.status().as_u16() {
            200 => {},
            404 => return Ok(None),
            429 => return Err("trakt-rate-limit"),
            _ => return Err("trakt-unavailable"),
        }
        let mut bytes = Vec::new();
        response.into_body().into_reader().take(262_145).read_to_end(&mut bytes).map_err(|_| "trakt-unavailable")?;
        if bytes.len() > 262_144 { return Err("trakt-unavailable"); }
        serde_json::from_slice(&bytes).map(Some).map_err(|_| "trakt-unavailable")
    };
    let id = if let Some(tmdb) = tmdb {
        let Some(id) = get(&format!("search/tmdb/{tmdb}?type={entity}"))?.as_ref()
            .and_then(|rows| resolve_tmdb(rows, entity, tmdb)) else {
                return Ok(serde_json::json!({"itemId": item_id, "mediaType": kind, "themes": null}));
            };
        id.to_string()
    } else { item_id.to_owned() };
    let themes = get(&format!("{api}/{id}/sentiments"))?.map(|value| parse(value).ok_or("trakt-unavailable")).transpose()?;
    if let (Some(themes), Ok(mut cache)) = (&themes, CACHE.lock()) {
        cache.retain(|(id, at, _)| id != &cache_key && at.elapsed() < Duration::from_secs(3600));
        if cache.len() >= 32 { cache.remove(0); }
        cache.push((cache_key, Instant::now(), themes.clone()));
    }
    Ok(serde_json::json!({"itemId": item_id, "mediaType": kind, "themes": themes}))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn exact_public_targets_only() {
        assert_eq!(target("movie", "tt0133093"), Some(("movies", "movie", None)));
        assert_eq!(target("series", "tmdb:tv:1399"), Some(("shows", "show", Some(1399))));
        for (kind, id) in [("anime", "tt1"), ("movie", "tmdb:tv:1399"), ("movie", "tt1?token=x"), ("series", "tmdb:42:1:2")] {
            assert!(target(kind, id).is_none());
        }
        let row = |trakt| json!({"type":"show","show":{"ids":{"tmdb":1399,"trakt":trakt}}});
        assert_eq!(resolve_tmdb(&json!([row(10)]), "show", 1399), Some(10));
        assert_eq!(resolve_tmdb(&json!([row(10),row(11)]), "show", 1399), None);
        assert_eq!(resolve_tmdb(&json!([row(10)]), "movie", 1399), None);
    }
    #[test]
    fn shows_only_bounded_provider_text() {
        let value = parse(json!({"good":[{"sentiment":"Measured pacing","comment_ids":[4]}],
            "bad":[{"sentiment":"   "},{"sentiment":"Slow opening"}],"comment_count":24})).unwrap();
        assert_eq!(value.good, ["Measured pacing"]);
        assert_eq!(value.bad, ["Slow opening"]);
        assert_eq!(value.comment_count, 24);
        assert!(parse(json!({"fake": true})).is_none());
    }
}
