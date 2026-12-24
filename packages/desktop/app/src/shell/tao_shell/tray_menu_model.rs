//! Commands shown by the Windows notification-area menu. No media metadata
//! or queue contents are needed to display it.
use aiostreams_desktop_core::bridge::{MusicFloatingAction, MusicTaskbarState};

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub(super) enum Choice {
    Open = 1,
    Previous = 2,
    PlayPause = 3,
    Next = 4,
    Exit = 5,
    VolumeDown = 6,
    VolumeUp = 7,
}

impl Choice {
    pub(super) fn from_id(id: u32) -> Option<Self> {
        match id {
            1 => Some(Self::Open),
            2 => Some(Self::Previous),
            3 => Some(Self::PlayPause),
            4 => Some(Self::Next),
            5 => Some(Self::Exit),
            6 => Some(Self::VolumeDown),
            7 => Some(Self::VolumeUp),
            _ => None,
        }
    }

    fn media_action(self) -> Option<MusicFloatingAction> {
        match self {
            Self::Previous => Some(MusicFloatingAction::Previous),
            Self::PlayPause => Some(MusicFloatingAction::Toggle),
            Self::Next => Some(MusicFloatingAction::Next),
            _ => None,
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub(super) enum Item {
    Separator,
    Action {
        choice: Choice,
        label: &'static str,
        enabled: bool,
    },
}

fn command(choice: Choice, label: &'static str, enabled: bool) -> Item {
    Item::Action {
        choice,
        label,
        enabled,
    }
}

pub(super) fn menu(state: Option<MusicTaskbarState>) -> Vec<Item> {
    let mut items = vec![command(Choice::Open, "&Open TSUGI Kai", true)];
    if let Some(state) = state.filter(MusicTaskbarState::valid) {
        items.push(Item::Separator);
        for (choice, label, action) in [
            (
                Choice::Previous,
                "&Previous track",
                MusicFloatingAction::Previous,
            ),
            (
                Choice::PlayPause,
                if state.paused { "P&lay" } else { "P&ause" },
                MusicFloatingAction::Toggle,
            ),
            (Choice::Next, "&Next track", MusicFloatingAction::Next),
        ] {
            items.push(command(choice, label, state.allows(&action)));
        }
        if let Some(percent) = state.volume_percent {
            items.push(command(Choice::VolumeDown, "Volume &down 5%", !state.loading && percent > 0));
            items.push(command(Choice::VolumeUp, "Volume &up 5%", !state.loading && percent < 100));
        }
    }
    items.push(Item::Separator);
    items.push(command(Choice::Exit, "E&xit TSUGI Kai", true));
    items
}

/// A native popup can outlive the snapshot it displayed. Revalidate both
/// the track owner and the verb on its Play/Pause row before queuing a command.
pub(super) fn dispatch(
    choice: Choice,
    shown: Option<MusicTaskbarState>,
    current: Option<MusicTaskbarState>,
) -> Option<(u64, MusicFloatingAction)> {
    let (shown, current) = (shown?, current?);
    if !shown.valid() || !current.valid() || shown.loading || current.loading || shown.epoch != current.epoch {
        return None;
    }
    if matches!(choice, Choice::VolumeDown | Choice::VolumeUp) {
        let volume = current.volume_percent?;
        if shown.volume_percent != Some(volume) { return None; }
        let next = match choice {
            Choice::VolumeDown => volume.saturating_sub(5),
            Choice::VolumeUp => volume.saturating_add(5).min(100),
            _ => unreachable!(),
        };
        return (next != volume)
            .then_some((current.epoch, MusicFloatingAction::Volume { value: f64::from(next) / 100.0 }));
    }
    let action = choice.media_action()?;
    if !shown.allows(&action) || !current.allows(&action) || (choice == Choice::PlayPause && shown.paused != current.paused) {
        return None;
    }
    Some((current.epoch, action))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn playing() -> MusicTaskbarState {
        MusicTaskbarState {
            epoch: 7,
            paused: false,
            loading: false,
            next: true,
            progress: None,
            volume_percent: Some(60),
        }
    }
    #[test]
    fn idle_menu_has_no_dummy_player() {
        assert_eq!(
            menu(None),
            [
                command(Choice::Open, "&Open TSUGI Kai", true),
                Item::Separator,
                command(Choice::Exit, "E&xit TSUGI Kai", true)
            ],
        );
        assert_eq!(
            menu(Some(MusicTaskbarState {
                epoch: u64::MAX,
                ..playing()
            })),
            menu(None)
        );
        assert_eq!(Choice::from_id(0), None);
        assert!(dispatch(Choice::PlayPause, None, None).is_none());
    }
    #[test]
    fn media_rows_describe_real_state_and_capabilities() {
        assert!(menu(Some(playing())).contains(&command(Choice::PlayPause, "P&ause", true)));
        let paused = MusicTaskbarState {
            paused: true,
            next: false,
            ..playing()
        };
        assert!(menu(Some(paused)).contains(&command(Choice::PlayPause, "P&lay", true)));
        assert!(menu(Some(paused)).contains(&command(Choice::Next, "&Next track", false)));
        assert!(dispatch(Choice::Next, Some(paused), Some(paused)).is_none());
        let loading = MusicTaskbarState {
            loading: true,
            ..playing()
        };
        assert!(menu(Some(loading)).contains(&command(Choice::Previous, "&Previous track", false)));
        assert!(dispatch(Choice::Previous, Some(loading), Some(playing())).is_none());
    }
    #[test]
    fn volume_uses_the_current_owner_and_stops_at_bounds() {
        let active = Some(playing());
        assert!(matches!(dispatch(Choice::VolumeUp, active, active),
            Some((7, MusicFloatingAction::Volume { value })) if value == 0.65));
        let near_max = Some(MusicTaskbarState { volume_percent: Some(98), ..playing() });
        assert!(matches!(dispatch(Choice::VolumeUp, near_max, near_max),
            Some((7, MusicFloatingAction::Volume { value })) if value == 1.0));
        assert!(dispatch(Choice::VolumeUp, active, near_max).is_none());
        let muted = Some(MusicTaskbarState { volume_percent: Some(0), ..playing() });
        assert!(dispatch(Choice::VolumeDown, muted, muted).is_none());
        assert!(menu(muted).contains(&command(Choice::VolumeDown, "Volume &down 5%", false)));
        assert!(matches!(Choice::from_id(7), Some(Choice::VolumeUp)));
    }
    #[test]
    fn old_menus_cannot_toggle_a_new_track_or_the_opposite_play_state() {
        let active = Some(playing());
        assert!(matches!(
            dispatch(Choice::PlayPause, active, active),
            Some((7, MusicFloatingAction::Toggle))
        ));
        let next_track = Some(MusicTaskbarState {
            epoch: 8,
            ..playing()
        });
        let paused = Some(MusicTaskbarState {
            paused: true,
            ..playing()
        });
        assert!(dispatch(Choice::PlayPause, active, next_track).is_none());
        assert!(dispatch(Choice::PlayPause, active, paused).is_none());
        assert!(dispatch(Choice::PlayPause, active, None).is_none());
        assert!(dispatch(Choice::Exit, active, active).is_none());
    }
}
