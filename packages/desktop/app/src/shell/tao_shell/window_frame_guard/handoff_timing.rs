//! Pure timing predicates for the isolated Windows Movies Home capture-overlap lab.
use std::time::Duration;

// Preserve the original retry and fallback deadlines for unconfirmed frames.
const EARLY_PROBE: Duration = Duration::from_millis(200);
pub(super) const COMPOSITOR_SETTLE: Duration = Duration::from_millis(360);
const RESTORE_SETTLE: Duration = Duration::from_millis(280);
// Scoped Restore still requires an opaque replacement of the exact size and
// released input. The first successful sample alone cannot shorten the dwell.
const SCOPED_RESTORE_PROBE: Duration = Duration::from_millis(45);
const SCOPED_RESTORE_SETTLE: Duration = Duration::from_millis(160);
// Probe sooner when HWND and WebView2 already have the shrink target. Never
// advance the ordinary 200 ms probe or the 360 ms fallback if this fails.
const FIRST_RESTORE_PROBE: Duration = Duration::from_millis(90);
// Only a successful current early probe can take this faster lane.
const EARLY_RESTORE_SETTLE: Duration = Duration::from_millis(200);
// A current replacement must survive another native timer interval. These
// thresholds only apply to guarded Movies Home, never to the ordinary cover.
const READY_INTERVAL: Duration = Duration::from_millis(25);
const READY_MAXIMIZE: Duration = Duration::from_millis(250);
const READY_SCOPED_RESTORE: Duration = Duration::from_millis(100);
pub(super) const HANDOFF_LIMIT: Duration = Duration::from_millis(875);

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) struct ProbeIdentity {
    pub(super) epoch: u64,
    geometry: u64,
    early_restore: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum HandoffAction {
    Wait,
    Probe,
    Handoff,
    Timeout,
}

#[derive(Default)]
pub(super) struct ReplacementTiming {
    restoring: bool,
    scoped: bool,
    attempted_early: bool,
    attempted_restore_probe: bool,
    early_restore_completed: bool,
    geometry: u64,
    pending: Option<ProbeIdentity>,
    ready_since: Option<Duration>,
}

impl ReplacementTiming {
    pub(super) fn new(restoring: bool) -> Self {
        Self { restoring, ..Self::default() }
    }

    pub(super) fn scoped_restore() -> Self {
        Self { restoring: true, scoped: true, ..Self::default() }
    }

    pub(super) fn action(
        &mut self,
        elapsed: Duration,
        geometry_matches: bool,
        frame_ready: bool,
        pointer_held: bool,
        capture_busy: bool,
    ) -> HandoffAction {
        if elapsed >= HANDOFF_LIMIT {
            return HandoffAction::Timeout;
        }
        if !geometry_matches || !frame_ready || pointer_held || capture_busy || self.probing() {
            self.ready_since = None;
        } else if self.geometry == 0 && (self.scoped || !self.restoring) {
            // The caller rechecks HWND, WebView2 bounds and epoch every tick.
            // A geometry change disqualifies this transition from early handoff.
            let first = *self.ready_since.get_or_insert(elapsed);
            let floor = if self.scoped { READY_SCOPED_RESTORE } else { READY_MAXIMIZE };
            if elapsed >= floor && elapsed.saturating_sub(first) >= READY_INTERVAL {
                return HandoffAction::Handoff;
            }
        }
        if !geometry_matches {
            return HandoffAction::Wait;
        }
        if frame_ready {
            let settle = if self.scoped {
                SCOPED_RESTORE_SETTLE
            } else if self.early_restore_completed {
                EARLY_RESTORE_SETTLE
            } else if self.restoring {
                RESTORE_SETTLE
            } else {
                COMPOSITOR_SETTLE
            };
            return if elapsed >= settle && !pointer_held {
                HandoffAction::Handoff
            } else {
                HandoffAction::Wait
            };
        }
        let probe_at = if self.attempted_early {
            COMPOSITOR_SETTLE
        } else if self.scoped && !self.attempted_restore_probe {
            SCOPED_RESTORE_PROBE
        } else if self.restoring && !self.attempted_restore_probe {
            FIRST_RESTORE_PROBE
        } else {
            EARLY_PROBE
        };
        if !capture_busy && !self.probing() && elapsed >= probe_at {
            HandoffAction::Probe
        } else {
            HandoffAction::Wait
        }
    }

    pub(super) fn begin(&mut self, epoch: u64, elapsed: Duration) -> ProbeIdentity {
        let early_restore = self.restoring && !self.attempted_restore_probe && elapsed < EARLY_PROBE;
        self.attempted_restore_probe |= early_restore;
        self.attempted_early |= !early_restore && elapsed < COMPOSITOR_SETTLE;
        self.ready_since = None;
        self.early_restore_completed = false;
        let token = ProbeIdentity { epoch, geometry: self.geometry, early_restore };
        self.pending = Some(token);
        token
    }

    pub(super) fn probing(&self) -> bool {
        self.pending.is_some()
    }

    pub(super) fn complete(&mut self, token: ProbeIdentity, active_epoch: u64, geometry_matches: bool) -> bool {
        if self.pending != Some(token) {
            return false;
        }
        self.pending = None;
        let current = token.epoch == active_epoch && token.geometry == self.geometry && geometry_matches;
        self.early_restore_completed = current && token.early_restore;
        current
    }

    pub(super) fn geometry_changed(&mut self) {
        self.geometry = self.geometry.wrapping_add(1);
        self.pending = None;
        self.ready_since = None;
        self.early_restore_completed = false;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn at(ms: u64) -> Duration { Duration::from_millis(ms) }

    #[test]
    fn single_sample_keeps_dwm_dwell_and_held_caption_guard() {
        let mut timing = ReplacementTiming::default();
        assert_eq!(timing.action(at(199), true, false, false, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(200), true, false, false, false), HandoffAction::Probe);
        let token = timing.begin(7, at(200));
        assert!(timing.complete(token, 7, true));
        assert_eq!(timing.action(at(359), true, true, false, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(360), true, true, true, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(361), false, true, false, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(361), true, true, false, false), HandoffAction::Handoff);
    }

    #[test]
    fn protected_restore_releases_a_current_frame_earlier_only_after_caption_release() {
        let mut timing = ReplacementTiming::new(true);
        assert_eq!(timing.action(at(200), true, false, false, false), HandoffAction::Probe);
        let token = timing.begin(7, at(200));
        assert!(timing.complete(token, 7, true));
        assert_eq!(timing.action(at(279), true, true, false, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(280), true, true, true, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(280), false, true, false, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(280), true, false, false, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(280), true, true, false, false), HandoffAction::Handoff);
        assert_eq!(timing.action(at(360), true, false, false, false), HandoffAction::Probe);
        assert_eq!(timing.action(at(875), false, false, true, true), HandoffAction::Timeout);
    }

    #[test]
    fn early_restore_checks_geometry_before_capturing_and_retiring() {
        let mut timing = ReplacementTiming::new(true);
        assert_eq!(timing.action(at(89), true, false, false, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(90), false, false, false, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(90), true, false, false, false), HandoffAction::Probe);
        let token = timing.begin(7, at(90));
        assert!(timing.complete(token, 7, true));
        assert_eq!(timing.action(at(199), true, true, false, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(200), false, true, false, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(200), true, true, true, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(200), true, true, false, false), HandoffAction::Handoff);
    }

    #[test]
    fn stale_restore_capture_leaves_the_tested_fallback_schedule_and_floor() {
        let mut timing = ReplacementTiming::new(true);
        let stale = timing.begin(7, at(91));
        timing.geometry_changed();
        assert!(!timing.complete(stale, 7, true));
        assert_eq!(timing.action(at(199), true, false, false, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(200), true, false, false, true), HandoffAction::Wait);
        assert_eq!(timing.action(at(200), true, false, false, false), HandoffAction::Probe);
        let normal = timing.begin(7, at(200));
        assert!(timing.complete(normal, 7, true));
        assert_eq!(timing.action(at(279), true, true, false, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(280), true, true, false, false), HandoffAction::Handoff);
        assert_eq!(timing.action(at(360), true, false, false, false), HandoffAction::Probe);
    }

    #[test]
    fn invalid_or_failed_early_probe_uses_the_ordinary_late_retry() {
        let mut timing = ReplacementTiming::default();
        assert_eq!(timing.action(at(204), false, false, false, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(204), true, false, false, true), HandoffAction::Wait);
        let token = timing.begin(7, at(205));
        assert_eq!(timing.action(at(400), true, false, false, true), HandoffAction::Wait);
        assert!(!timing.complete(token, 7, false));
        // A PNG decode failure also leaves frame_ready false at the same point.
        assert_eq!(timing.action(at(359), true, false, false, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(360), true, false, false, false), HandoffAction::Probe);
        let retry = timing.begin(7, at(360));
        assert!(timing.complete(retry, 7, true));
        assert_eq!(timing.action(at(520), true, true, false, false), HandoffAction::Handoff);
    }

    #[test]
    fn disallowed_geometry_change_and_new_transition_reject_stale_completions() {
        let mut timing = ReplacementTiming::default();
        let obsolete = timing.begin(7, at(210));
        timing.geometry_changed();
        assert!(!timing.complete(obsolete, 7, true));
        let next = timing.begin(8, at(385));
        assert!(!timing.complete(obsolete, 8, true));
        assert!(timing.probing());
        assert!(!timing.complete(next, 9, true));
        assert!(!timing.probing());
    }

    #[test]
    fn scoped_restore_still_requires_matching_frame_and_released_press() {
        let mut timing = ReplacementTiming::scoped_restore();
        assert_eq!(timing.action(at(44), true, false, false, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(45), true, false, false, false), HandoffAction::Probe);
        let token = timing.begin(7, at(45));
        assert!(timing.complete(token, 7, true));
        assert_eq!(timing.action(at(159), true, true, false, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(160), true, true, true, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(160), false, true, false, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(160), true, false, false, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(160), true, true, false, false), HandoffAction::Handoff);
    }

    #[test]
    fn earlier_scoped_probe_keeps_the_same_release_floor_and_failed_probe_fallback() {
        let mut timing = ReplacementTiming::scoped_restore();
        assert_eq!(timing.action(at(44), true, false, false, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(45), false, false, false, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(45), true, false, false, true), HandoffAction::Wait);
        assert_eq!(timing.action(at(45), true, false, false, false), HandoffAction::Probe);
        let token = timing.begin(7, at(45));
        assert!(timing.complete(token, 7, true));
        assert_eq!(timing.action(at(159), true, true, false, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(160), true, true, true, false), HandoffAction::Wait);
        assert_eq!(timing.action(at(160), true, true, false, false), HandoffAction::Handoff);

        let mut failed = ReplacementTiming::scoped_restore();
        let token = failed.begin(7, at(45));
        assert!(!failed.complete(token, 7, false));
        assert_eq!(failed.action(at(199), true, false, false, false), HandoffAction::Wait);
        assert_eq!(failed.action(at(200), true, false, false, false), HandoffAction::Probe);
        assert_eq!(failed.action(at(875), false, false, false, true), HandoffAction::Timeout);
    }

    #[test]
    fn matching_ready_samples_can_release_the_cover_earlier() {
        for (mut timing, probe, first, release) in [
            (ReplacementTiming::scoped_restore(), 50, 75, 100),
            (ReplacementTiming::default(), 200, 225, 250),
        ] {
            let token = timing.begin(7, at(probe));
            assert!(timing.complete(token, 7, true));
            assert_eq!(timing.action(at(first), true, true, false, false), HandoffAction::Wait);
            assert_eq!(timing.action(at(release - 1), true, true, false, false), HandoffAction::Wait);
            assert_eq!(timing.action(at(release), true, true, false, false), HandoffAction::Handoff);
        }
    }

    #[test]
    fn interrupted_ready_samples_cannot_shortcut_the_cover() {
        for (matches, ready, held, busy) in [
            (false, true, false, false), (true, false, false, false),
            (true, true, true, false), (true, true, false, true),
        ] {
            let mut timing = ReplacementTiming::default();
            let token = timing.begin(7, at(200));
            assert!(timing.complete(token, 7, true));
            assert_eq!(timing.action(at(225), true, true, false, false), HandoffAction::Wait);
            assert_eq!(timing.action(at(250), matches, ready, held, busy), HandoffAction::Wait);
            assert_eq!(timing.action(at(275), true, true, false, false), HandoffAction::Wait);
            timing.geometry_changed();
            assert_eq!(timing.action(at(300), true, true, false, false), HandoffAction::Wait);
        }
    }

    #[test]
    fn recovery_never_holds_the_cover_past_the_existing_hard_timeout() {
        let mut timing = ReplacementTiming::default();
        assert_eq!(timing.action(at(874), false, false, true, true), HandoffAction::Wait);
        assert_eq!(timing.action(at(875), false, false, true, true), HandoffAction::Timeout);
    }
}
