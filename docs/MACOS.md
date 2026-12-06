# DashHub on macOS

This document describes the intended behavior of the macOS backend. The native integration is new: verify the CI checks and the manual checklist before publishing a release.

## Supported features

- Editor, hub, profiles, sequences, automations, extensions, HTTP API and network access controls use the same Python server as Windows/Linux.
- Computer actions retain the existing `windows.*` IDs: app picker and icons, open/quit applications, open files and websites, run user-level commands, volume/mute, input gain toggle, screen sleep, sleep, lock, screenshot shortcut, close window, show desktop, Activity Monitor, Finder, System Settings, shutdown/restart/logout and empty Trash. Power and Trash actions may require Automation authorization or an OS confirmation. Hardware may not expose software volume/input gain. The microphone action lowers/restores gain, not a hardware privacy switch.
- Quartz keyboard and mouse controls require Accessibility permission. The `cmd`, `command`, `win` and `super` aliases refer to Command on macOS; `ctrl` remains Control. Logical shortcuts are resolved using the active native keyboard layout (TIS/UCKeyTranslate), including AZERTY and QWERTZ. If no Unicode layout is available, ANSI keycodes are used as fallback. IMEs, unusual layouts, media keys and physical keyboards need manual testing. Text uses Unicode events.
- Clipboard supports text, images and file URLs via NSPasteboard. Reading/watching remains opt-in as before; no content is sent to view-only screens.
- Now Playing is opt-in on macOS. It supports the running Apple Music and Spotify desktop apps through AppleScript. Spotify artwork is fetched from its HTTPS CDN when available; Apple Music artwork is read through the public Music scripting dictionary when available; streaming tracks may not expose artwork. Arbitrary browser/system-wide media detection is not implemented. Spotify's separate account API extension remains available.
- Battery supports the MacBook battery and compatible connected Bluetooth HID peripherals that report a battery percentage via IORegistry. Logitech G HUB and DualSense are best-effort and need device testing.
- CPU, memory, disk, network and swap metrics are available. GPU utilization is best-effort via IORegistry performance counters; the GPU widget is available but missing counters are omitted. Shared GPU allocation is reported separately from VRAM; dedicated VRAM is not fabricated.
- Internal DashHub notification banners/history continue to work. macOS does not provide a public system-wide notification reading API.
- SteelSeries Sonar/Arctis Linux mixer is intentionally unavailable on macOS.
- Sleep/wake uses NSWorkspace notifications to trigger Cast recovery. Discord IPC discovery searches macOS temporary directories.

## Permissions

On first launch, the macOS onboarding step explains each permission, requests Accessibility explicitly and can request Music/Spotify Automation while the target app is open. It includes a real Accessibility check and links to the relevant System Settings panes. Network access is verified in the screen discovery step rather than inferred from a private TCC database. You can reopen this guide from Editor > Settings > macOS permissions, without replacing your layout. Only grant the permissions needed for features you use:

- Local Network: device discovery and Cast.
- Accessibility: sending keyboard/mouse events and some window actions.
- Automation: Apple Music/Spotify and System Events/Finder commands, when requested by macOS.
- Screen Recording: if macOS requires it for a chosen capture workflow.

Depending on macOS and the bundle signature, DashHub or its bundled server may appear as the requesting process. The application does not modify TCC, grant itself access, or require sudo. Denied permissions should produce a useful error rather than executing the action. Builds are ad-hoc signed until an Apple Developer ID is configured; notarization and stable identities remain release tasks.

## Testing

The shared test.yml workflow runs all server and extension regression scripts, Chromium UI tests and dependency validation on Ubuntu, Windows, macOS ARM and Intel. Windows/Linux also build and exercise the bundled server and compile Tauri; the macOS workflow adds WebKit, native DMGs and signing/architecture checks. Both workflow gates must pass before merging; configure branch protection to require them. A Cargo.lock mismatch was identified during native CI: the check currently resolves it like the release workflow and uploads the resolved lockfile for review; commit a verified lockfile and restore --locked when synchronized.

The `test-macos.yml` workflow uses native Apple Silicon and Intel runners, tests the WebKit interface, tests native module imports and isolated clipboard/input/media contracts, builds the PyInstaller server and checks its startup, and checks Rust compilation. It does not publish an installer.

Before release, run the following on an actual Mac:

- [ ] Install the DMG into Applications; start from Finder; confirm a browser/Cast client works and the app can be quit and reopened.
- [ ] Close the editor with the red button; verify the server stays reachable, then reopen from menu bar/Dock (see PR #2).
- [ ] Enable start at sign-in, log out/in, test hidden start and explicit Quit.
- [ ] Test wake after sleep, network changes, Cast reconnect and Discord IPC/auth/voice actions.
- [ ] Verify keyboard shortcuts on US and non-US layouts, Unicode, mouse, denied/granted Accessibility; check no events are injected on denial.
- [ ] Verify app picker/icons and app launch/quit, volume/output and input devices, clipboard text/image/files and view-only redaction.
- [ ] Test Music/Spotify permission prompts, playback, seek and cover availability; verify no app launches unexpectedly.
- [ ] Test internal notifications, agent hooks/approvals/timeouts, Logitech and DualSense batteries.
- [ ] Test updater, permissions across updates and Gatekeeper with the actual distribution signature.

The release workflow now builds separate native Apple Silicon (aarch64) and Intel (x64) DMGs and matching signed updater archives. Both must pass the native build/smoke tests before publishing a release. Claude account usage when credentials live only in Keychain, system-wide media capture, per-app audio mixing, universal Bluetooth batteries and full GPU telemetry are not implemented by this port.
