use std::io::Read;
use std::time::Duration;

use serde::Deserialize;
use serde_json::{Value, json};

const HOST: &str = "https://api.deezer.com";
const MAX_BODY: usize = 512 * 1024;
const UNAVAILABLE: &str = "Deezer music metadata is unavailable.";

#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Lookup {
    Search { query: String },
    Related { artist: u64 },
    Top { artist: u64 },
}

impl Lookup {
    fn endpoint(&self) -> Result<(String, Option<&str>, &'static str), &'static str> {
        let valid_artist = |id: u64| id > 0 && id <= 9_007_199_254_740_991;
        match self {
            Self::Search { query } if !query.trim().is_empty() && query.len() <= 400
                && !query.chars().any(char::is_control) && !query.contains("://") =>
                Ok((format!("{HOST}/search"), Some(query.trim()), "12")),
            Self::Related { artist } if valid_artist(*artist) =>
                Ok((format!("{HOST}/artist/{artist}/related"), None, "8")),
            Self::Top { artist } if valid_artist(*artist) =>
                Ok((format!("{HOST}/artist/{artist}/top"), None, "6")),
            _ => Err("Invalid Deezer metadata lookup."),
        }
    }

    pub(crate) fn run(self) -> Result<Value, &'static str> {
        let (url, query, limit) = self.endpoint()?;
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .timeout_global(Some(Duration::from_secs(5)))
            .max_redirects(0)
            .build()
            .into();
        let mut request = agent.get(url).query("limit", limit).header("Accept", "application/json");
        if let Some(query) = query {
            request = request.query("q", query);
        }
        let response = request.call().map_err(|_| UNAVAILABLE)?;
        if response.status() != 200 {
            return Err(UNAVAILABLE);
        }
        let mut bytes = Vec::new();
        response.into_body().into_reader().take(MAX_BODY as u64 + 1)
            .read_to_end(&mut bytes).map_err(|_| UNAVAILABLE)?;
        if bytes.len() > MAX_BODY {
            return Err(UNAVAILABLE);
        }
        let reply: Value = serde_json::from_slice(&bytes).map_err(|_| UNAVAILABLE)?;
        let rows = reply["data"].as_array().ok_or(UNAVAILABLE)?;
        Ok(Value::Array(rows.iter().take(12).filter_map(|row| self.project(row)).collect()))
    }

    fn project(&self, row: &Value) -> Option<Value> {
        let id = row.get("id")?.as_u64()?;
        if matches!(self, Self::Related { .. }) {
            return Some(json!({ "id": id }));
        }
        Some(json!({
            "id": id, "title": row["title"].as_str()?, "artist": row["artist"]["name"].as_str()?,
            "artistId": row["artist"]["id"].as_u64()?,
            "album": row["album"]["title"].as_str(), "duration": row["duration"].as_u64(),
            "isrc": row["isrc"].as_str(),
        }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_fixed_metadata_paths_and_bounded_search_are_admitted() {
        let search = Lookup::Search { query: "愛と Eve & limit=999".into() };
        assert_eq!(search.endpoint().unwrap(), ("https://api.deezer.com/search".into(), Some("愛と Eve & limit=999"), "12"));
        assert!(Lookup::Search { query: "https://other.invalid".into() }.endpoint().is_err());
        assert!(Lookup::Search { query: "a\nb".into() }.endpoint().is_err());
        assert!(Lookup::Top { artist: 0 }.endpoint().is_err());
        assert_eq!(Lookup::Related { artist: 17 }.endpoint().unwrap().0, "https://api.deezer.com/artist/17/related");
    }

    #[test]
    fn picks_only_public_track_identity_and_never_audio_or_accounts() {
        let row = json!({
            "id": 25, "title": "AIYOU", "artist": { "name": "Eve", "id": 17, "profile": "ignored" },
            "album": { "title": "AIYOU" }, "duration": 162,
            "preview": "https://ignored.invalid/audio", "headers": {"secret": "ignored"}
        });
        let result = Lookup::Top { artist: 17 }.project(&row).unwrap();
        assert_eq!(result, json!({"id":25,"title":"AIYOU","artist":"Eve","artistId":17,"album":"AIYOU","duration":162,"isrc":null}));
        assert_eq!(Lookup::Related { artist: 17 }.project(&row).unwrap(), json!({"id":25}));
    }
}
