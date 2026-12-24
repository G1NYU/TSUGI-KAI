//! Explicit browsing of the provider's public moods and genres directory.
use crate::youtube::music_metadata_response;
use serde_json::{Value, json};
use std::collections::BTreeSet;
use std::time::Duration;

const DIRECTORY: &str = "FEmusic_moods_and_genres";
const CATEGORY: &str = "FEmusic_moods_and_genres_category";
const SECTION_PATH: &str = "/contents/singleColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents";

fn token(value: &str) -> bool {
    if !(8..=512).contains(&value.len()) {
        return false;
    }
    let body = value.trim_end_matches('=');
    let body = body.trim_end_matches("%3D").trim_end_matches("%3d");
    !body.is_empty()
        && body
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
        && value.len() - body.len() <= 6
}

fn label(value: &Value) -> Option<&str> {
    let v = value.as_str()?.trim();
    (!v.is_empty()
        && v.chars().count() <= 140
        && !v.contains("://")
        && !v.chars().any(char::is_control))
    .then_some(v)
}

fn groups(root: &Value) -> Option<Vec<Value>> {
    let sections = root
        .pointer(SECTION_PATH)?
        .as_array()
        .filter(|sections| sections.len() <= 20)?;
    let mut groups = Vec::new();
    let mut seen = BTreeSet::new();
    for row in sections {
        let grid = &row["gridRenderer"];
        let Some(title) = label(&grid["header"]["gridHeaderRenderer"]["title"]["runs"][0]["text"])
        else {
            continue;
        };
        let Some(items) = grid["items"].as_array().filter(|rows| rows.len() <= 80) else {
            continue;
        };
        let options: Vec<_> = items
            .iter()
            .filter_map(|row| {
                let item = &row["musicNavigationButtonRenderer"];
                let endpoint = &item["clickCommand"]["browseEndpoint"];
                let value = endpoint["params"].as_str().filter(|v| token(v))?;
                let title = label(&item["buttonText"]["runs"][0]["text"])?;
                if endpoint["browseId"].as_str() != Some(CATEGORY) || !seen.insert(value) {
                    return None;
                }
                Some(json!({"title":title,"token":value}))
            })
            .collect();
        if !options.is_empty() {
            groups.push(json!({"title":title,"items":options}));
        }
    }
    Some(groups)
}

fn category_body(groups: &[Value], value: &str) -> Option<Value> {
    if !token(value)
        || !groups
            .iter()
            .filter_map(|group| group["items"].as_array())
            .flatten()
            .any(|entry| entry["token"].as_str() == Some(value))
    {
        return None;
    }
    Some(json!({"browseId":CATEGORY,"params":value}))
}

pub(crate) fn request(operation: &str, value: &str) -> Result<Value, &'static str> {
    if !((operation == "mood-list" && value.is_empty())
        || (operation == "mood-page" && token(value)))
    {
        return Err("Invalid YouTube Music mood request.");
    }
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(10)))
        .build()
        .into();
    let directory = music_metadata_response(&agent, "browse", json!({"browseId":DIRECTORY}))?;
    let available = groups(&directory)
        .filter(|groups| !groups.is_empty())
        .ok_or("YouTube Music did not provide a mood directory.")?;
    if operation == "mood-list" {
        return Ok(json!({"groups":available}));
    }
    // A renderer or an old directory cannot choose an arbitrary browse body.
    // Re-check the exact offered token before opening the fixed category.
    let body = category_body(&available, value).ok_or("This category is no longer available.")?;
    let result = music_metadata_response(&agent, "browse", body)?;
    if result
        .pointer(SECTION_PATH)
        .and_then(Value::as_array)
        .is_none()
    {
        return Err("YouTube Music did not provide this category.");
    }
    Ok(json!({"contents":result["contents"]}))
}

#[cfg(test)]
#[test]
fn mood_directory_accepts_only_the_provider_owned_fixed_category() {
    fn item(title: &str, id: &str, params: &str) -> Value {
        json!({"musicNavigationButtonRenderer":{"buttonText":{"runs":[{"text":title}]},"clickCommand":{"browseEndpoint":{"browseId":id,"params":params}}}})
    }
    let value = "ggMPOg1uXzVuc0dnZlhpV3Ba";
    let grid = json!({"gridRenderer":{"header":{"gridHeaderRenderer":{"title":{"runs":[{"text":"Moods"}]}}},"items":[
        item("Chill",CATEGORY,value),
        item("Repeated Chill",CATEGORY,value),
        item("Something unrelated","FEmusic_home","abcdefghijk"),
        item("Unverified","", "ggMPOg1uXzZQbDB5eThLRTQ3"),
        item("Malformed",CATEGORY,"choice&url=outside")
    ]}});
    let response = json!({"contents":{"singleColumnBrowseResultsRenderer":{"tabs":[{"tabRenderer":{"content":{"sectionListRenderer":{"contents":[grid]}}}}]}}});
    let groups = groups(&response).unwrap();
    assert_eq!(
        groups,
        vec![json!({"title":"Moods","items":[{"title":"Chill","token":value}]})]
    );
    assert_eq!(
        category_body(&groups, value),
        Some(json!({"browseId":CATEGORY,"params":value}))
    );
    assert!(category_body(&groups, "abcdefghijk").is_none());
}
