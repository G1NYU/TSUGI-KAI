//! Explicit radio from a verified artist or release, not a renderer-provided
//! playlist ID. The existing native metadata transport owns HTTP and identity.
use crate::youtube::{music_browse_id, music_metadata_response};
use serde_json::{Value, json};
use std::time::Duration;

pub(crate) fn request(operation: &str, catalogue_id: &str) -> Result<Value, &'static str> {
    let parse = match operation {
        "artist-rd" if catalogue_id.starts_with("UC") && music_browse_id(catalogue_id) => {
            music_artist_radio_body
        }
        "album-rd" if catalogue_id.starts_with("MPRE") && music_browse_id(catalogue_id) => {
            music_album_radio_body
        }
        _ => return Err("Invalid YouTube Music radio source."),
    };
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(10)))
        .build()
        .into();
    let source = music_metadata_response(&agent, "browse", json!({ "browseId": catalogue_id }))?;
    let result = music_metadata_response(&agent, "next", parse(&source)?)?;
    if result["contents"].is_null() {
        return Err("YouTube Music returned no accessible radio.");
    }
    Ok(json!({ "contents": result["contents"] }))
}

fn radio_id_chars(id: &str) -> bool {
    id.bytes()
        .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-')
}

fn watch_playlist_id<'a>(endpoint: &'a Value, prefix: &str) -> Option<&'a str> {
    let ids = ["watchEndpoint", "watchPlaylistEndpoint"]
        .map(|kind| endpoint[kind]["playlistId"].as_str());
    ids[0].or(ids[1]).filter(|id| {
        id.starts_with(prefix)
            && id.len() > prefix.len()
            && id.len() <= 180
            && radio_id_chars(id)
            && ids.iter().flatten().all(|other| other == id)
    })
}

fn music_artist_radio_body(artist: &Value) -> Result<Value, &'static str> {
    let missing = "YouTube Music did not provide artist radio.";
    let endpoint = artist.pointer("/header/musicImmersiveHeaderRenderer/startRadioButton/buttonRenderer/navigationEndpoint")
        .ok_or(missing)?;
    watch_playlist_id(endpoint, "RDEM")
        .map(catalogue_radio_body)
        .ok_or(missing)
}

fn music_album_radio_body(album: &Value) -> Result<Value, &'static str> {
    let missing = "YouTube Music did not provide album radio.";
    let sections = album.pointer("/contents/twoColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents")
        .and_then(Value::as_array).filter(|rows| rows.len() <= 32).ok_or(missing)?;
    let mut headers = sections
        .iter()
        .filter_map(|row| row.get("musicResponsiveHeaderRenderer"));
    let header = headers.next().ok_or(missing)?;
    if headers.next().is_some() {
        return Err(missing);
    }
    let buttons = header["buttons"]
        .as_array()
        .filter(|rows| rows.len() <= 16)
        .ok_or(missing)?;
    let mut album_play = buttons
        .iter()
        .filter_map(|row| row.get("musicPlayButtonRenderer"));
    let version = album_play
        .next()
        .and_then(|row| watch_playlist_id(&row["playNavigationEndpoint"], "OLAK5uy_"))
        .ok_or(missing)?;
    if album_play.next().is_some() {
        return Err(missing);
    }
    let mut menus = buttons.iter().filter_map(|row| row.get("menuRenderer"));
    let items = menus
        .next()
        .and_then(|row| row["items"].as_array())
        .filter(|rows| rows.len() <= 32)
        .ok_or(missing)?;
    if menus.next().is_some() {
        return Err(missing);
    }
    let mut mixed = items
        .iter()
        .filter_map(|row| row.get("menuNavigationItemRenderer"))
        .filter(|row| row["icon"]["iconType"] == "MIX");
    let id = mixed
        .next()
        .and_then(|row| watch_playlist_id(&row["navigationEndpoint"], "RDAMPLOLAK5uy_"))
        .ok_or(missing)?;
    if mixed.next().is_some() || id.strip_prefix("RDAMPL") != Some(version) {
        return Err(missing);
    }
    Ok(catalogue_radio_body(id))
}

fn catalogue_radio_body(id: &str) -> Value {
    json!({
        "playlistId": id,
        "enablePersistentPlaylistPanel": true,
        "isAudioOnly": true,
        "tunerSettingValue": "AUTOMIX_SETTING_NORMAL",
        "params": "wAEB"
    })
}

#[cfg(test)]
#[test]
fn music_artist_radio_accepts_only_the_provider_owned_artist_button() {
    fn header(endpoint: Value) -> Value {
        json!({"header":{"musicImmersiveHeaderRenderer":{"startRadioButton":{"buttonRenderer":{
            "navigationEndpoint":endpoint
        }}}}})
    }
    let body = music_artist_radio_body(&header(
        json!({"watchPlaylistEndpoint":{"playlistId":"RDEMfixture"}}),
    ))
    .unwrap();
    assert_eq!(body["playlistId"], "RDEMfixture");
    assert!(body.get("videoId").is_none());
    assert!(
        music_artist_radio_body(&header(
            json!({"watchEndpoint":{"playlistId":"RDEMfixture"},
          "watchPlaylistEndpoint":{"playlistId":"RDEMother"}})
        ))
        .is_err()
    );
    assert!(
        music_artist_radio_body(&header(
            json!({"watchEndpoint":{"playlistId":"https://example.test/other"}})
        ))
        .is_err()
    );
    assert!(
        music_artist_radio_body(
            &json!({"recommendations":{"watchEndpoint":{"playlistId":"RDEMfixture"}}})
        )
        .is_err()
    );
}

#[cfg(test)]
#[test]
fn music_album_radio_requires_the_exact_owned_version_and_single_mix_item() {
    fn album(station: &str) -> Value {
        let header = json!({"musicResponsiveHeaderRenderer":{"buttons":[
            {"musicPlayButtonRenderer":{"playNavigationEndpoint":{"watchPlaylistEndpoint":{"playlistId":"OLAK5uy_test"}}}},
            {"menuRenderer":{"items":[
                {"menuNavigationItemRenderer":{"icon":{"iconType":"MIX"},
                  "navigationEndpoint":{"watchPlaylistEndpoint":{"playlistId":station}}}},
                {"menuNavigationItemRenderer":{"icon":{"iconType":"MUSIC_SHUFFLE"},
                  "navigationEndpoint":{"watchPlaylistEndpoint":{"playlistId":"OLAK5uy_test"}}}}
            ]}}
        ]}});
        json!({"contents":{"twoColumnBrowseResultsRenderer":{"tabs":[{"tabRenderer":{"content":{
            "sectionListRenderer":{"contents":[header]}
        }}}]}}})
    }
    assert_eq!(
        music_album_radio_body(&album("RDAMPLOLAK5uy_test")).unwrap()["playlistId"],
        "RDAMPLOLAK5uy_test"
    );
    assert!(music_album_radio_body(&album("RDAMPLOLAK5uy_foreign")).is_err());
    assert!(music_album_radio_body(&album("RDEMforeign_artist")).is_err());
    let mut duplicate = album("RDAMPLOLAK5uy_test");
    let items = duplicate.pointer_mut("/contents/twoColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents/0/musicResponsiveHeaderRenderer/buttons/1/menuRenderer/items")
        .unwrap().as_array_mut().unwrap();
    items.push(items[0].clone());
    assert!(music_album_radio_body(&duplicate).is_err());
}
