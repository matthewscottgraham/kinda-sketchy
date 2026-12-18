//! Pen pressure on macOS. WebKit hands a tablet pen to the page as a mouse with pressure fixed at 0.5, so the
//! real pressure is read here from the native events, before they reach the web view, and passed to the page.

/// Starts passing pen pressure to the page. Call once, on the main thread, after the window exists.
#[cfg(target_os = "macos")]
pub fn install(app: &tauri::AppHandle) {
    use block2::RcBlock;
    use objc2_app_kit::{NSEvent, NSEventMask, NSEventSubtype, NSEventType};
    use std::ptr::NonNull;
    use tauri::Manager;

    let app = app.clone();
    let mask = NSEventMask::LeftMouseDown
        | NSEventMask::LeftMouseDragged
        | NSEventMask::LeftMouseUp
        | NSEventMask::TabletPoint;
    let handler = RcBlock::new(move |event: NonNull<NSEvent>| -> *mut NSEvent {
        // SAFETY: AppKit passes a valid event that lives for the length of this call.
        let e = unsafe { event.as_ref() };
        let kind = e.r#type();
        let pen = kind == NSEventType::TabletPoint || e.subtype() == NSEventSubtype::TabletPoint;
        if pen {
            let pressure = if kind == NSEventType::LeftMouseUp { 0.0 } else { e.pressure() };
            if let Some(window) = app.get_webview_window("main") {
                // Pages that do not listen ignore it. The value is a plain number, so nothing else can be injected.
                let _ = window.eval(format!("window.kindaSketchyPen?.({pressure:.4})"));
            }
        }
        // The event carries on to the web view unchanged.
        event.as_ptr()
    });
    // SAFETY: the handler returns the event it was given, which is a valid pointer.
    let monitor = unsafe { NSEvent::addLocalMonitorForEventsMatchingMask_handler(mask, &handler) };
    // The monitor lasts as long as the app.
    std::mem::forget(monitor);
}

/// Pens on other systems report pressure to the web view themselves.
#[cfg(not(target_os = "macos"))]
pub fn install(_app: &tauri::AppHandle) {}
