use std::time::{Duration, Instant};

use serde_json::Value;

use crate::mpv::{Kind, Mpv};

pub(super) const UNAVAILABLE: &str =
    "The selected Windows audio output is unavailable. Reconnect it or choose another output, then press Play.";

#[derive(Clone, Debug, PartialEq, Eq, serde::Deserialize)]
#[serde(tag = "mode", rename_all = "kebab-case", deny_unknown_fields)]
pub enum AudioOutput {
    Default {},
    WasapiShared { device: String },
    WasapiExclusive { device: String },
}

impl Default for AudioOutput {
    fn default() -> Self { Self::Default {} }
}

impl AudioOutput {
    pub(super) fn device(&self) -> Option<&str> {
        match self {
            Self::Default {} => None,
            Self::WasapiShared { device } | Self::WasapiExclusive { device } => Some(device),
        }
    }

    pub(super) fn supported(&self) -> bool {
        self.device().is_none_or(|id| cfg!(windows) && exact_id(id))
    }
}

#[derive(Debug, serde::Serialize)]
pub struct AudioOutputDevice {
    id: String,
    label: String,
}

fn exact_id(input: &str) -> bool {
    let Some(guid) = input.strip_prefix("wasapi/{").and_then(|id| id.strip_suffix('}')) else {
        return false;
    };
    guid.len() == 36 && guid.bytes().enumerate().all(|(i, b)| {
        if matches!(i, 8 | 13 | 18 | 23) { b == b'-' } else { b.is_ascii_hexdigit() }
    })
}

pub(super) fn list(mpv: &Mpv) -> Result<Vec<AudioOutputDevice>, &'static str> {
    let raw = mpv.get_property("audio-device-list", Kind::Json).ok_or(UNAVAILABLE)?;
    parse_devices(&raw).ok_or(UNAVAILABLE)
}

fn parse_devices(raw: &Value) -> Option<Vec<AudioOutputDevice>> {
    let mut devices: Vec<AudioOutputDevice> = Vec::new();
    for row in raw.as_array()? {
        let Some(id) = row.get("name").and_then(Value::as_str).filter(|id| exact_id(id)) else {
            continue;
        };
        if devices.iter().any(|existing| existing.id == id) { continue; }
        let label = row.get("description").and_then(Value::as_str).unwrap_or_default();
        let label: String = label.chars().filter(|c| !c.is_control()).take(128).collect();
        let label = label.trim();
        devices.push(AudioOutputDevice {
            id: id.into(),
            label: if label.is_empty() { "Windows audio output" } else { label }.into(),
        });
    }
    Some(devices)
}

fn present(mpv: &Mpv, id: &str) -> bool {
    mpv.get_property("audio-device-list", Kind::Json).as_ref()
        .and_then(Value::as_array).is_some_and(|rows| {
            rows.iter().any(|row| row.get("name").and_then(Value::as_str) == Some(id))
        })
}

pub(super) struct Guard {
    id: String,
    checked: Instant,
    active: bool,
}

impl Guard {
    pub(super) fn bind(mpv: &Mpv, output: &AudioOutput) -> Result<Option<Self>, String> {
        let Some(id) = output.device() else { return Ok(None); };
        if !output.supported() || !present(mpv, id) {
            return Err(UNAVAILABLE.into());
        }
        let exclusive = matches!(output, AudioOutput::WasapiExclusive { .. });
        // The pinned mpv aeb726b's ao_init_best forces the exact driver/device
        // when audio-device names both; never give it a null or default fallback.
        mpv.set_property("audio-fallback-to-null", "no").map_err(|_| UNAVAILABLE)?;
        mpv.set_property("audio-exclusive", if exclusive { "yes" } else { "no" })
            .map_err(|_| UNAVAILABLE)?;
        mpv.set_property("audio-device", id).map_err(|_| UNAVAILABLE)?;
        Ok(Some(Self { id: id.into(), checked: Instant::now(), active: false }))
    }

    pub(super) fn present(&self, mpv: &Mpv) -> bool { present(mpv, &self.id) }

    pub(super) fn healthy(&mut self, mpv: &Mpv) -> bool {
        if self.checked.elapsed() < Duration::from_millis(100) {
            return true;
        }
        self.checked = Instant::now();
        let ao = mpv.get_property("current-ao", Kind::String);
        let exact_present = self.present(mpv);
        output_health(&mut self.active, ao.as_ref().and_then(Value::as_str), exact_present)
    }
}

fn output_health(active: &mut bool, driver: Option<&str>, exact_present: bool) -> bool {
    if !exact_present { return false; }
    match driver {
        Some("wasapi") => { *active = true; true }
        None => !*active,
        Some(_) => false,
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    const ID: &str = "wasapi/{ab123456-1234-abcd-4567-123456abcdef}";

    #[test]
    fn exact_endpoints_exclude_default_alias_names_numbers_and_other_drivers() {
        let devices = parse_devices(&json!([
            {"name":"auto","description":"Autoselect"},
            {"name":"wasapi","description":"Default"},
            {"name":"wasapi/1","description":"First"},
            {"name":"wasapi/Speakers","description":"Name alias"},
            {"name":"dsound/{ab123456-1234-abcd-4567-123456abcdef}","description":"Legacy"},
            {"name":ID,"description":" USB DAC "},
            {"name":ID,"description":"Duplicate"}
        ])).unwrap();
        assert_eq!(serde_json::to_value(devices).unwrap(), json!([{"id":ID,"label":"USB DAC"}]));
        assert!(serde_json::from_value::<AudioOutput>(json!({"mode":"default","device":ID})).is_err());
    }

    #[test]
    fn loss_or_other_driver_fails_closed_even_when_default_stays_available() {
        let mut active = false;
        assert!(output_health(&mut active, None, true));
        assert!(output_health(&mut active, Some("wasapi"), true));
        assert!(!output_health(&mut active, None, true));
        assert!(!output_health(&mut active, Some("wasapi"), false));
        assert!(!output_health(&mut active, Some("null"), true));
        assert!(!output_health(&mut active, Some("dsound"), true));
    }
}
