//! Native popup positioning policy in Win32 virtual-screen coordinates.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) struct Point(pub i32, pub i32);

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) struct Bounds(pub i32, pub i32, pub i32, pub i32);

impl Bounds {
    pub(super) fn valid(self) -> bool {
        self.0 < self.2 && self.1 < self.3
    }

    fn contains(self, point: Point) -> bool {
        self.0 <= point.0 && point.0 < self.2 && self.1 <= point.1 && point.1 < self.3
    }

    fn center(self) -> Point {
        Point(self.0.midpoint(self.2), self.1.midpoint(self.3))
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Anchor {
    Pointer(Point),
    Icon(Bounds),
}

impl Anchor {
    pub(super) fn monitor_point(self) -> Point {
        match self {
            Self::Pointer(point) => point,
            Self::Icon(rect) => rect.center(),
        }
    }
}

pub(super) fn resolve_anchor(
    keyboard: bool,
    pointer: Option<Point>,
    explorer: Option<Bounds>,
) -> Option<Anchor> {
    let explorer = explorer.filter(|rect| rect.valid());
    match (keyboard, pointer, explorer) {
        (true, _, rect) => rect.map(Anchor::Icon),
        // Preserve the usual Explorer button clearance when the pointer really
        // is on that icon. A mirror/dock can invoke us from a different point.
        (false, Some(point), Some(rect)) if rect.contains(point) => Some(Anchor::Icon(rect)),
        (false, Some(point), _) => Some(Anchor::Pointer(point)),
        (false, None, rect) => rect.map(Anchor::Icon),
    }
}

#[derive(Debug, Eq, PartialEq)]
pub(super) struct Placement {
    pub point: Point,
    pub right_aligned: bool,
    pub bottom_aligned: bool,
}

pub(super) fn place(anchor: Anchor, work: Option<Bounds>) -> Placement {
    let origin = anchor.monitor_point();
    let work = work.filter(|rect| rect.valid());
    let (right, bottom) = work.map_or((false, false), |rect| {
        let middle = rect.center();
        (origin.0 >= middle.0, origin.1 >= middle.1)
    });
    let point = match anchor {
        Anchor::Pointer(point) => point,
        Anchor::Icon(rect) => Point(
            if right { rect.2 } else { rect.0 },
            if bottom { rect.1 } else { rect.3 },
        ),
    };
    // Place on the chosen monitor, inside its work area, even if the click
    // was in a dock or the tray icon ends exactly at a monitor seam.
    let point = work.map_or(point, |r| {
        Point(point.0.clamp(r.0, r.2 - 1), point.1.clamp(r.1, r.3 - 1))
    });
    Placement {
        point,
        right_aligned: right,
        bottom_aligned: bottom,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const EXPLORER: Bounds = Bounds(1740, 1104, 1764, 1128);
    const SCREEN: Bounds = Bounds(0, 28, 2048, 1104);

    #[test]
    fn custom_top_bar_click_beats_explorer_bottom_rect() {
        let anchor = resolve_anchor(false, Some(Point(508, 12)), Some(EXPLORER)).unwrap();
        assert_eq!(
            place(anchor, Some(SCREEN)),
            Placement {
                point: Point(508, 28),
                right_aligned: false,
                bottom_aligned: false,
            }
        );
    }

    #[test]
    fn native_mouse_and_keyboard_keep_icon_clearance() {
        for anchor in [
            resolve_anchor(false, Some(Point(1750, 1115)), Some(EXPLORER)).unwrap(),
            resolve_anchor(true, Some(Point(508, 12)), Some(EXPLORER)).unwrap(),
        ] {
            assert_eq!(
                place(anchor, Some(SCREEN)),
                Placement {
                    point: Point(1764, 1103),
                    right_aligned: true,
                    bottom_aligned: true,
                }
            );
        }
    }

    #[test]
    fn secondary_negative_coordinates_and_display_scale_do_not_move_anchor() {
        let anchor = resolve_anchor(false, Some(Point(-2955, -63)), Some(EXPLORER)).unwrap();
        assert_eq!(anchor.monitor_point(), Point(-2955, -63));
        assert_eq!(
            place(anchor, Some(Bounds(-3200, -50, 0, 1720))),
            Placement {
                point: Point(-2955, -50),
                right_aligned: false,
                bottom_aligned: false,
            }
        );
    }

    #[test]
    fn bottom_left_and_top_right_choose_open_space() {
        let left = place(Anchor::Pointer(Point(80, 1142)), Some(SCREEN));
        assert!(!left.right_aligned && left.bottom_aligned);
        let right = place(Anchor::Pointer(Point(1980, 10)), Some(SCREEN));
        assert!(right.right_aligned && !right.bottom_aligned);
    }

    #[test]
    fn invalid_or_missing_rect_never_redirects_mouse_to_origin() {
        let invalid = Bounds(0, 0, 0, 0);
        let pointer = Point(172, 37);
        assert_eq!(
            resolve_anchor(false, Some(pointer), Some(invalid)),
            Some(Anchor::Pointer(pointer))
        );
        assert_eq!(
            resolve_anchor(false, None, Some(EXPLORER)),
            Some(Anchor::Icon(EXPLORER))
        );
        assert_eq!(resolve_anchor(true, Some(pointer), None), None);
        assert_eq!(resolve_anchor(false, None, Some(invalid)), None);
    }
}
