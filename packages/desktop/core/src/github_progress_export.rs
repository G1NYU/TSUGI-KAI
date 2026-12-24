use serde::Deserialize;

const MAX_BYTES: usize = 8 * 1024 * 1024;
const INVALID: &str = "github-backup-invalid";
const TARGET: &str = "github-backup-not-private";

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Export {
    repository: String,
    token: String,
    payload: String,
}

impl std::fmt::Debug for Export {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str("GitHubProgressExport [redacted]")
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Backup {
    format: String,
    version: u8,
    manga: Vec<Manga>,
    categories: Vec<String>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Manga {
    identity: String,
    source_id: String,
    title: String,
    categories: Vec<String>,
    chapters: Vec<Chapter>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Chapter {
    identity: String,
    name: String,
    is_read: bool,
    is_bookmarked: bool,
    last_page_read: i32,
    page_count: i32,
    last_read_at: String,
}

fn label(value: &str) -> bool {
    !value.trim().is_empty() && value.chars().count() <= 500
        && !value.chars().any(char::is_control) && !value.contains("://")
        && !["github_pat_", "ghp_", "gho_", "ghu_", "ghs_", "ghr_", "rfk_", "nvapi-", "AIza"].iter().any(|prefix| value.contains(prefix))
}

fn decimal(value: &str) -> Option<i64> {
    value.parse::<i64>().ok().filter(|n| n.to_string() == value)
}

fn hex(value: &str, size: usize) -> bool {
    value.len() == size && value.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn backup_path(export: &Export, request: &str) -> Result<String, &'static str> {
    use std::collections::HashSet;
    let (owner, repo) = export.repository.split_once('/').ok_or(INVALID)?;
    if owner.is_empty() || owner.len() > 39 || !owner.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
        || owner.starts_with('-') || owner.ends_with('-') || repo.is_empty() || repo.len() > 100
        || matches!(repo, "." | "..") || !repo.bytes().all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b)) {
        return Err(INVALID);
    }
    let token = export.token.strip_prefix("github_pat_").ok_or("github-backup-token")?;
    if !(20..=244).contains(&token.len()) || !token.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_') {
        return Err("github-backup-token");
    }
    if !crate::community::request_id(request) || export.payload.len() > MAX_BYTES {
        return Err(INVALID);
    }
    let backup: Backup = serde_json::from_str(&export.payload).map_err(|_| INVALID)?;
    if backup.format != "tsugi-manga-progress" || backup.version != 2 || !backup.categories.is_empty() || backup.manga.len() > 1000 {
        return Err(INVALID);
    }
    let mut titles = HashSet::new();
    let mut total = 0;
    for manga in &backup.manga {
        total += manga.chapters.len();
        if !hex(&manga.identity, 64) || !titles.insert(&manga.identity)
            || decimal(&manga.source_id).is_none() || !label(&manga.title)
            || !manga.categories.is_empty() || manga.chapters.len() > 10_000 || total > 100_000 {
            return Err(INVALID);
        }
        let mut chapters = HashSet::new();
        for chapter in &manga.chapters {
            let time = decimal(&chapter.last_read_at).filter(|n| *n >= 0).ok_or(INVALID)?;
            if !hex(&chapter.identity, 64) || !chapters.insert(&chapter.identity)
                || !label(&chapter.name) || chapter.last_page_read < 0 || chapter.page_count < 0
                || !(chapter.is_read || chapter.is_bookmarked || chapter.last_page_read > 0 || time > 0) {
                return Err(INVALID);
            }
        }
    }
    Ok(format!("tsugi-manga-progress-{}.json", request.to_ascii_lowercase()))
}

fn verify_repository(value: &serde_json::Value, repository: &str) -> Result<(), &'static str> {
    if value["private"] == true && value["visibility"] == "private" && value["archived"] == false
        && value["fork"] == false && value["disabled"] == false
        && value["id"].as_u64().is_some_and(|id| id > 0)
        && value["full_name"].as_str().is_some_and(|name| name.eq_ignore_ascii_case(repository)) {
        Ok(())
    } else { Err(TARGET) }
}

impl Export {
    pub fn run(self, request: &str) -> Result<String, &'static str> {
        use base64::{Engine as _, engine::general_purpose::STANDARD};
        use std::{io::Read, time::Duration};

        fn read(response: ureq::http::Response<ureq::Body>, expected: u16) -> Result<serde_json::Value, &'static str> {
            let writing = expected == 201;
            match response.status().as_u16() {
                n if n == expected => {},
                401 => return Err("github-backup-token"),
                403 | 404 => return Err("github-backup-access"),
                409 | 422 if writing => return Err("github-backup-conflict"),
                _ => return Err("github-backup-response"),
            }
            let bad_body = if writing { "github-backup-unconfirmed" } else { "github-backup-response" };
            let mut bytes = Vec::new();
            response.into_body().into_reader().take(131_073).read_to_end(&mut bytes).map_err(|_| bad_body)?;
            if bytes.len() > 131_072 { return Err(bad_body); }
            serde_json::from_slice(&bytes).map_err(|_| bad_body)
        }

        let filename = backup_path(&self, request)?;
        let root = format!("https://api.github.com/repos/{}", self.repository);
        let auth = format!("Bearer {}", self.token);
        let agent: ureq::Agent = ureq::Agent::config_builder().https_only(true).max_redirects(0)
            .proxy(None).http_status_as_error(false).timeout_global(Some(Duration::from_secs(27))).build().into();
        let response = agent.get(&root).header("Authorization", &auth).header("Accept", "application/vnd.github+json")
            .header("User-Agent", "TSUGI-Windows").header("X-GitHub-Api-Version", "2022-11-28")
            .call().map_err(|_| "github-backup-network")?;
        verify_repository(&read(response, 200)?, &self.repository)?;
        let response = agent.put(format!("{root}/contents/{filename}")).header("Authorization", &auth)
            .header("Accept", "application/vnd.github+json").header("User-Agent", "TSUGI-Windows")
            .header("X-GitHub-Api-Version", "2022-11-28").header("Content-Type", "application/json")
            .send(serde_json::json!({"message":"Back up TSUGI manga progress", "content":STANDARD.encode(self.payload.as_bytes())}).to_string())
            .map_err(|_| "github-backup-unconfirmed")?;
        let written = read(response, 201)?;
        if written["content"]["path"] != filename || !written["commit"]["sha"].as_str().is_some_and(|sha| hex(sha, 40)) {
            return Err("github-backup-unconfirmed");
        }
        Ok(filename)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    const ID: &str = "00000000-0000-4000-8000-000000000001";
    fn export() -> Export {
        Export {
            repository: "owner/backup".into(), token: format!("github_pat_{}", "x".repeat(40)),
            payload: json!({"format":"tsugi-manga-progress","version":2,"categories":[],"manga":[{
                "identity":"a".repeat(64),"sourceId":"-7","title":"A title","categories":[],
                "chapters":[{"identity":"b".repeat(64),"name":"Chapter 1","isRead":false,
                "isBookmarked":true,"lastPageRead":3,"pageCount":10,"lastReadAt":"2"}]
            }]}).to_string(),
        }
    }
    #[test]
    fn exact_format_no_secret_logging_and_no_arbitrary_path() {
        let good = export();
        assert_eq!(backup_path(&good, ID).unwrap(), format!("tsugi-manga-progress-{ID}.json"));
        assert!(!format!("{good:?}").contains(&good.token));
        assert!(backup_path(&good, "../main").is_err());
        let mut bad = export();
        bad.payload = bad.payload.replace("\"name\":", "\"url\":\"https://sample.invalid/secret\",\"name\":");
        assert_eq!(backup_path(&bad, ID), Err(INVALID));
        bad = export();
        bad.repository = "owner/../backup".into();
        assert_eq!(backup_path(&bad, ID), Err(INVALID));
        bad = export();
        bad.token = "ghp_unscoped".into();
        assert_eq!(backup_path(&bad, ID), Err("github-backup-token"));
    }
    #[test]
    fn private_repository_only() {
        let metadata = json!({"id":9,"full_name":"Owner/Backup","private":true,"visibility":"private","archived":false,"fork":false,"disabled":false});
        assert!(verify_repository(&metadata, "owner/backup").is_ok());
        for (key, value) in [("private",json!(false)),("visibility",json!("internal")),("fork",json!(true)),("archived",json!(true)),("full_name",json!("other/backup")),("id",json!(0))] {
            let mut invalid = metadata.clone();
            invalid[key] = value;
            assert_eq!(verify_repository(&invalid, "owner/backup"), Err(TARGET));
        }
    }
}
