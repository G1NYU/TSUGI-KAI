//! Research-only provider-hosted comparison. Not TSUGI's native music engine.
//! No native IPC, provider scripts, credential import, media interception or fallback.
#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

const HOME: &str = "https://music.youtube.com/";
const TITLE: &str = "Tsugi - Provider playback evaluation";

fn track_url(id: &str) -> Option<String> {
    (id.len() == 11 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'))
        .then(|| format!("{HOME}watch?v={id}"))
}

// Restrict the entire top-level navigation to exact first-party HTTPS origins.
// The provider controls its ordinary page, subresources, consent and playback.
// There is deliberately no native bridge or application-specific protocol.
fn allowed_navigation(value: &str) -> bool {
    let Some(rest) = value.strip_prefix("https://") else { return false };
    let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
    !value.bytes().any(|b| b.is_ascii_control() || b == b'\\' || b == b' ')
        && matches!(authority,
            "music.youtube.com" | "www.youtube.com" |
            "consent.youtube.com" | "consent.google.com" |
            "music.youtube.com:443" | "www.youtube.com:443" |
            "consent.youtube.com:443" | "consent.google.com:443")
}

#[cfg(windows)]
fn show_error(message: &str) {
    use windows_sys::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR, MB_OK};
    let text: Vec<u16> = message.encode_utf16().chain(Some(0)).collect();
    let title: Vec<u16> = TITLE.encode_utf16().chain(Some(0)).collect();
    unsafe {
        MessageBoxW(std::ptr::null_mut(), text.as_ptr(), title.as_ptr(), MB_OK | MB_ICONERROR);
    }
}

#[cfg(windows)]
fn run(start: String) -> Result<(), &'static str> {
    use tao::{
        dpi::LogicalSize,
        event::{Event, WindowEvent},
        event_loop::{ControlFlow, EventLoopBuilder},
        window::WindowBuilder,
    };
    use wry::{NewWindowResponse, WebContext, WebViewBuilder};

    // Separate from TSUGI and every installed browser profile. No sign-in flow
    // or profile import. Consent and ordinary site state stay in this profile.
    let profile = dirs::data_local_dir()
        .ok_or("Could not locate local application data.")?
        .join("Tsugi-Provider-Evaluation")
        .join("WebView2");
    std::fs::create_dir_all(&profile)
        .map_err(|_| "Could not create the separate evaluation browser profile.")?;

    let event_loop = EventLoopBuilder::new().build();
    let window = WindowBuilder::new()
        .with_title(TITLE)
        .with_inner_size(LogicalSize::new(1200.0, 800.0))
        .with_min_inner_size(LogicalSize::new(640.0, 480.0))
        .with_minimizable(false)
        .build(&event_loop)
        .map_err(|_| "Could not open the evaluation window.")?;
    let mut context = WebContext::new(Some(profile));

    // Load the provider's actual HTTPS website, not a local clone, hidden
    // player, audio-only embed, custom user agent, or modified media request.
    let view = WebViewBuilder::new_with_web_context(&mut context)
        .with_devtools(false)
        .with_navigation_handler(|url| allowed_navigation(&url))
        .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
        .with_url(start)
        .build(&window)
        .map_err(|_| "Could not start WebView2. Check that the Microsoft Edge WebView2 Runtime is installed.")?;

    event_loop.run(move |event, _, flow| {
        // Keep the browser and its private context alive for this visible
        // window only. Do not keep a background or tray player running.
        let _keep_alive = (&view, &context);
        *flow = ControlFlow::Wait;
        match event {
            Event::WindowEvent { window_id, event, .. } if window_id == window.id() => {
                match event {
                    WindowEvent::CloseRequested | WindowEvent::Destroyed => *flow = ControlFlow::Exit,
                    WindowEvent::Resized(_) if window.is_minimized() || !window.is_visible() => {
                        *flow = ControlFlow::Exit;
                    }
                    _ => {}
                }
            }
            _ => {}
        }
    })
}

#[cfg(windows)]
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    // Offline policy check for the packaged executable. No network or browser
    // is started. This is not a playback test.
    if args.as_slice() == ["--check-policy"] {
        std::process::exit(if allowed_navigation(HOME) && !allowed_navigation("https://example.test/") { 0 } else { 1 });
    }
    let start = match args.as_slice() {
        [] => Some(HOME.to_owned()),
        [flag, id] if flag == "--track" => track_url(id),
        _ => None,
    };
    let Some(start) = start else {
        show_error("Launch the evaluation directly, or provide --track followed by an exact YouTube video ID.");
        std::process::exit(2);
    };
    if let Err(message) = run(start) {
        show_error(message);
        std::process::exit(1);
    }
}

#[cfg(not(windows))]
fn main() {
    eprintln!("{TITLE} is a Windows-only research executable.");
    std::process::exit(1);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exact_track_or_no_navigation() {
        assert_eq!(track_url("AbCdEf_12-3").as_deref(), Some("https://music.youtube.com/watch?v=AbCdEf_12-3"));
        for bad in ["", "short", "abcdefghijkl", "abcdefghij/", "abcdefghij?", "https://example.test/", "abcdefghijé"] {
            assert!(track_url(bad).is_none());
        }
    }

    #[test]
    fn only_provider_navigation_and_consent() {
        for good in [HOME, "https://music.youtube.com/watch?v=AbCdEf_12-3",
            "https://www.youtube.com/watch?v=AbCdEf_12-3", "https://consent.google.com/",
            "https://consent.youtube.com/", "https://music.youtube.com:443/"] {
            assert!(allowed_navigation(good), "{good}");
        }
        for bad in ["", "http://music.youtube.com/", "file:///C:/Windows/", "javascript:alert(1)",
            "https://accounts.google.com/", "https://music.youtube.com.evil.test/",
            "https://music.youtube.com@evil.test/", "https://evil.test/?music.youtube.com",
            "https://music.youtube.com:444/", "https://music.youtube.com\\@evil.test/",
            "https://music.youtube.com/\n", "https://music.youtube.com%2e/", "tsugi://open"] {
            assert!(!allowed_navigation(bad), "{bad}");
        }
    }
}
