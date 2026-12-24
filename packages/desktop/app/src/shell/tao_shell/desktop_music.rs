//! Preferences and idle-sleep policy for the packaged Windows app.
use aiostreams_desktop_core::bridge::MusicDesktopPreferences;
use std::{
    fs::{self, File},
    io::{self, Read, Write},
    path::PathBuf,
};
use windows_sys::Win32::System::Power::{
    ES_CONTINUOUS, ES_SYSTEM_REQUIRED, SetThreadExecutionState,
};

pub(super) struct DesktopMusic {
    path: PathBuf,
    pub(super) preferences: MusicDesktopPreferences,
    pub(super) hardware_acceleration_active: bool,
    awake: bool,
    playing: bool,
    shortcut_error: bool,
}
impl DesktopMusic {
    pub(super) fn open(path: PathBuf) -> Self {
        let preferences = (|| {
            let mut data = Vec::new();
            File::open(&path).ok()?.take(4097).read_to_end(&mut data).ok()?;
            if data.len() > 4096 { return None; }
            serde_json::from_slice::<MusicDesktopPreferences>(&data)
                .ok()
                .filter(|value| value.valid())
        })().unwrap_or_default();
        Self { path, hardware_acceleration_active: preferences.hardware_acceleration, preferences, awake: false, playing: false, shortcut_error: false }
    }

    fn save(&mut self, next: MusicDesktopPreferences) -> io::Result<()> {
        let temp = self.path.with_extension("writing");
        let result = (|| {
            let mut file = File::create(&temp)?;
            serde_json::to_writer(&mut file, &next)?;
            file.flush()?;
            file.sync_all()?;
            drop(file);
            fs::rename(&temp, &self.path)
        })();
        if result.is_err() { let _ = fs::remove_file(temp); }
        result?;
        self.preferences = next;
        Ok(())
    }

    pub(super) fn restore_shortcuts(&mut self, set_keys: impl Fn([Option<char>; 3]) -> bool) {
        self.shortcut_error = !set_keys(self.preferences.keys());
    }

    pub(super) fn configure(
        &mut self,
        next: MusicDesktopPreferences,
        tray_ready: bool,
        set_keys: impl Fn([Option<char>; 3]) -> bool,
    ) -> Result<(), &'static str> {
        if !next.valid() { return Err("invalid-shortcuts"); }
        let enabling_tray = (next.close_to_tray && !self.preferences.close_to_tray)
            || (next.minimize_to_tray && !self.preferences.minimize_to_tray);
        if enabling_tray && !tray_ready { return Err("tray-unavailable"); }
        let previous_keys = self.preferences.keys();
        let update_keys = previous_keys != next.keys() || self.shortcut_error;
        if update_keys && !set_keys(next.keys()) { return Err("shortcut-conflict"); }
        if self.save(next).is_err() {
            if update_keys { self.shortcut_error = !set_keys(previous_keys); }
            return Err("write-failed");
        }
        self.shortcut_error = false;
        self.awake(self.playing && next.prevent_sleep);
        Ok(())
    }

    pub(super) fn shortcut_error(&self) -> Option<&'static str> {
        self.shortcut_error.then_some("shortcut-conflict")
    }

    pub(super) fn playback(&mut self, active: bool) {
        self.playing = active;
        self.awake(active && self.preferences.prevent_sleep);
    }

    fn awake(&mut self, active: bool) {
        if self.awake == active { return; }
        // Only the system idle timer is affected: allow the monitor to turn off
        // normally, and never override explicit user sleep actions.
        let flags = ES_CONTINUOUS | if active { ES_SYSTEM_REQUIRED } else { 0 };
        if unsafe { SetThreadExecutionState(flags) } != 0 { self.awake = active; }
    }
}
impl Drop for DesktopMusic {
    fn drop(&mut self) { self.awake(false); }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{cell::RefCell, time::{SystemTime, UNIX_EPOCH}};

    #[test]
    fn registration_conflicts_and_write_failures_keep_saved_preferences() {
        let nonce = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let directory = std::env::temp_dir().join(format!("tsugi-music-settings-{}-{nonce}", std::process::id()));
        fs::create_dir(&directory).unwrap();
        let path = directory.join("preferences.json");
        let mut settings = DesktopMusic::open(path.clone());
        let next = MusicDesktopPreferences {
            hardware_acceleration: false, play_pause_key: Some('K'), ..settings.preferences
        };
        assert_eq!(settings.configure(next, true, |_| false), Err("shortcut-conflict"));
        assert!(!path.exists());
        assert_eq!(settings.configure(next, true, |_| true), Ok(()));
        assert!(settings.hardware_acceleration_active, "GPU preference cannot hot-switch an active WebView");
        assert!(!DesktopMusic::open(path.clone()).hardware_acceleration_active);
        let unsafe_hide = MusicDesktopPreferences { close_to_tray: true, ..next };
        assert_eq!(settings.configure(unsafe_hide, false, |_| true), Err("tray-unavailable"));

        // Force a write failure without touching another file. Registration is
        // rolled back, and the active preferences remain the last saved value.
        let temp = path.with_extension("writing");
        fs::create_dir(&temp).unwrap();
        let requested = MusicDesktopPreferences { next_key: Some('L'), ..next };
        let transitions = RefCell::new(Vec::new());
        assert_eq!(settings.configure(requested, true, |keys| {
            transitions.borrow_mut().push(keys);
            true
        }), Err("write-failed"));
        assert_eq!(*transitions.borrow(), [requested.keys(), next.keys()]);
        assert_eq!(settings.preferences, next);
        fs::remove_dir(temp).unwrap();
        fs::remove_file(path).unwrap();
        fs::remove_dir(directory).unwrap();
    }
}
