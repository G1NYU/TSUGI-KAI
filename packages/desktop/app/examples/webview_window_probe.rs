//! Windows-only fixture for the same child WebView2 layout used by TSUGI.
//! No user profile, network content, media providers, or installer.
#[cfg(windows)]
#[path = "../src/shell/tao_shell/window_frame_guard.rs"]
mod window_frame_guard;

#[cfg(windows)]
#[path = "../src/shell/tao_shell/webview_window.rs"]
mod webview_window;

#[cfg(not(windows))]
fn main() {
    eprintln!("This probe requires Windows with WebView2.");
    std::process::exit(1);
}

#[cfg(windows)]
fn main() {
    use std::{fs, time::{Duration, Instant, SystemTime, UNIX_EPOCH}};
    use tao::{
        dpi::LogicalSize,
        event::{Event, WindowEvent},
        event_loop::{ControlFlow, EventLoopBuilder},
        platform::run_return::EventLoopExtRunReturn,
        window::{Fullscreen, WindowBuilder},
    };
    use windows::Win32::Foundation::{HWND, RECT};
    use tao::platform::windows::WindowExtWindows;
    use windows::Win32::UI::WindowsAndMessaging::{GetClientRect, ShowWindowAsync, SW_RESTORE};
    use wry::{WebContext, WebViewBuilder, WebViewExtWindows};

    #[derive(serde::Deserialize)]
    struct Measure { phase: usize, width: f64, height: f64, controls: bool }

    let profile = std::env::temp_dir().join(format!("tsugi-window-fixture-{}-{}",
        std::process::id(), SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()));
    fs::create_dir(&profile).expect("new fixture directory");
    let mut event_loop = EventLoopBuilder::<Measure>::with_user_event().build();
    let window = WindowBuilder::new().with_title("TSUGI window fixture")
        .with_visible(false).with_decorations(false).with_inner_size(LogicalSize::new(700, 420))
        .build(&event_loop).expect("fixture parent window");
    let proxy = event_loop.create_proxy();
    let mut context = WebContext::new(Some(profile.clone()));
    let webview = WebViewBuilder::new_with_web_context(&mut context)
        .with_html(r#"<!doctype html><meta charset=utf-8><title>TSUGI window fixture</title>
            <style>body{margin:0;background:#344451}aside{position:fixed;right:8px;top:0;display:flex}
            button{width:44px;height:34px}</style><aside><button>Minimize</button><button>Restore</button><button>Close</button></aside>
            <script>window.measure=(phase)=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
              const controls=[...document.querySelectorAll('button')].every(b=>{
                const r=b.getBoundingClientRect();return b===document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
              });
              window.ipc.postMessage(JSON.stringify({phase,width:innerWidth*devicePixelRatio,height:innerHeight*devicePixelRatio,controls}));
            }));</script>"#)
        .with_ipc_handler(move |request| {
            if let Ok(value) = serde_json::from_str::<Measure>(request.body()) { let _ = proxy.send_event(value); }
        })
        .build_as_child(&window).expect("real child WebView2");
    let mut layout = webview_window::WindowWebview::attach(&window, &webview);
    let mut phase = 0;
    let mut passed = false;
    let mut sample = None;
    let mut poll_at = Instant::now();
    let mut deadline = poll_at + Duration::from_secs(12);
    let mut settle_at = Some(poll_at);
    let mut before_minimize = None;
    window.set_visible(true);

    event_loop.run_return(|event, _, flow| {
        *flow = ControlFlow::WaitUntil(poll_at);
        match event {
            Event::UserEvent(measure) if measure.phase == phase => sample = Some(measure),
            Event::WindowEvent { event: WindowEvent::Resized(_) | WindowEvent::Focused(true), .. } => {
                layout.sync(&window, &webview);
                settle_at = Some(Instant::now() + Duration::from_millis(500));
            }
            Event::WindowEvent { event: WindowEvent::Moved(_), .. } => {
                layout.parent_moved(&webview);
                settle_at = Some(Instant::now() + Duration::from_millis(500));
            }
            Event::MainEventsCleared if Instant::now() >= poll_at => {
                let now = Instant::now();
                if settle_at.is_some_and(|at| now >= at) {
                    settle_at = None;
                    layout.settle_minimize(&window, &webview);
                    layout.sync(&window, &webview);
                }
                let size = (!window.is_minimized()).then(|| window.inner_size());
                let controller = webview.controller();
                let mut visible = Default::default();
                let mut renderer = RECT::default();
                let mut child = RECT::default();
                unsafe {
                    controller.IsVisible(&mut visible).expect("controller visibility");
                    controller.Bounds(&mut renderer).expect("controller bounds");
                    GetClientRect(webview.hwnd(), &mut child).expect("WebView child client rect");
                }
                let matched = if phase == 3 {
                    // Keep the rendered surface intact through the native shrink, then throttle.
                    size.is_none() && !visible.as_bool()
                        && before_minimize.is_some_and(|(previous_child, previous_renderer)| {
                            child == previous_child && renderer == previous_renderer
                        })
                } else if let Some(size) = size {
                    let state = match phase {
                        1 => window.is_maximized(),
                        5 => window.fullscreen().is_some(),
                        _ => !window.is_maximized() && window.fullscreen().is_none(),
                    };
                    let dimensions = |r: RECT| (r.left, r.top, r.right - r.left, r.bottom - r.top);
                    let expected = (0, 0, size.width as i32, size.height as i32);
                    let matches_bounds = visible.as_bool() && dimensions(child) == expected && dimensions(renderer) == expected;
                    state && matches_bounds && sample.as_ref().is_some_and(|s| s.controls &&
                        (s.width - f64::from(size.width)).abs() <= 2. && (s.height - f64::from(size.height)).abs() <= 2.)
                } else { false };
                if matched {
                    println!("PASS WebView2 {}: client={size:?}", ["windowed", "maximize", "restore", "minimize", "restore from taskbar", "fullscreen", "exit fullscreen"][phase]);
                    sample = None;
                    phase += 1;
                    deadline = now + Duration::from_secs(12);
                    match phase {
                        1 | 2 => webview_window::toggle_maximize(&window).expect("native maximize toggle"),
                        3 => {
                            before_minimize = Some((child, renderer));
                            webview_window::minimize(&window).expect("native minimize");
                        }
                        4 => {
                            assert!(unsafe { ShowWindowAsync(HWND(window.hwnd() as _), SW_RESTORE) }.as_bool());
                        },
                        5 => window.set_fullscreen(Some(Fullscreen::Borderless(None))),
                        6 => window.set_fullscreen(None),
                        _ => { passed = true; *flow = ControlFlow::Exit; return; }
                    }
                } else if now >= deadline {
                    eprintln!("Unsettled phase {phase}: window={size:?} child={child:?} controller={renderer:?}, visible={}", visible.as_bool());
                    *flow = ControlFlow::Exit;
                    return;
                }
                if phase != 3 { let _ = webview.evaluate_script(&format!("window.measure?.({phase});")); }
                poll_at = now + Duration::from_millis(100);
                *flow = ControlFlow::WaitUntil(poll_at);
            }
            _ => {}
        }
    });
    drop(layout);
    drop(webview);
    drop(context);
    let _ = fs::remove_dir_all(profile);
    if !passed { std::process::exit(1); }
}
