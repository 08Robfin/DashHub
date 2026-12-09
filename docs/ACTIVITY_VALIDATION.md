# Activity validation

## Environment and scope

Linux Debian 13, kernel 6.18.64, x86-64, Python 3.12.16; AMD EPYC 9V74, nine logical CPUs available to the job and 9.73 GiB RAM. Native X11 tests used a private 1280×800 Xvfb desktop. The browser test used Debian Chromium Headless Shell 156 against a real local DashHub process, with isolated settings and SQLite history. No physical Cast display, Windows gaming machine, controller, Mac, or real Wayland session was available.

| Check | Result |
|---|---|
| Activity unit, reducer, native-contract and storage tests | 51 passed. Includes concurrent agents, DST, interrupted intervals, zero unapproved storage access at construction, privacy, and quota compaction. |
| Existing Python suites | 39 of 40 scripts passed. The existing network suite couldn't ping loopback: the VM denies the socket required by `ping`. The general UI suite also hit an environment-only HTTP 500 because this VM denies network-interface enumeration in the unchanged Network settings route; the separate Activity and Dynamic Lyrics browser runs passed. |
| Activity browser smoke | Passed. Enabled through Extensions, added three profiles, displayed all 51 presets at once, issued 8 coalesced metrics requests, changed filters, exported and deleted history. Light/dark and 1024×600, 1280×800 and 390×844 verified. |
| Native focus and idle | Passed on Xvfb. Two real windows, same-window title update, app-only paths omit title, XScreenSaver timer reset from 0.410 s to 0.000 s on synthetic pointer input. Not a real lock, wake or game-controller test. |
| Full Activity runtime | Passed both from source and Linux PyInstaller server. Enabled with no DB before opt-in; tracked a controlled native editor window, local Git branch switch and manually categorized game fixture; counted idle and return; ran the gaming threshold automation only once; verified permitted anonymous summaries and denied identifying state in view and control; restart persisted data; export, purge, disable and re-enable worked. The packaged rerun also verified pause/resume, a manual focus session, and the foreground state used by automatic profiles. |
| Packaged lifecycle | Linux onedir built and launched; `packaging/test_bundle.py` passed. This VM's Python distribution adds a trust file to `ssl.py`; the unchanged file had to be included as test-environment support (not a project dependency). No Windows installer or Tauri desktop window was exercised. |
| Agent inputs | Real server through existing hook and Codex scan routes, with **synthetic provider data**. In the Claude/Codex fixture, two tasks and two confirmed file edits (+3/−1 lines), 10.00 s union vs 14.02 s cumulative; replay, failed patch and synthetic secrets excluded. Real signed-in AI sessions, provider cost reporting and inline assistance weren't tested. |
| Existing lyrics tests | 14 JS unit tests and the independent Chromium lyrics scenario passed. |

The virtual X windows were named and categorized deliberately for a deterministic real native signal. Neither the X smoke nor the separate seeded-history web smoke claims to represent every IDE, live game, supported launcher, or device.

### Screenshots

All figures contain synthetic history. Chromium in this scenario had no foreground desktop provider; the Current Activity tile correctly says unavailable.

- [General Activity · dark · 1024×600](media/activity/activity-general-1024-dark.webp)
- [Developer Insights · dark · 1024×600](media/activity/activity-developer-1024-dark.webp)
- [Gaming Insights · light · 1280×800](media/activity/activity-gaming-1280-light.webp)
- [Gaming Insights · light · 390×844](media/activity/activity-gaming-phone-light.webp)
- [Local history settings](media/activity/activity-details.webp)

The native Chromium matrix also runs `web/test_activity.py`. The WebKit-only suite keeps testing the general dashboard and editor without requiring an extra Chromium installation. See [the pull request checks](https://github.com/alexistb2904/DashHub/pull/6/checks) for current hosted CI status.

## Runtime benchmark

Five fresh DashHub source processes ran sequentially against the same disposable X11 window. Each had about four seconds of warm-up and a 36-second measurement window; the second half added two loopback SSE clients. Process counters were sampled every 500 ms. The same HTTP ping ran in all modes; enabled modes also queried a cached day report during the second half, so they did more work. Percentages are fractions of **one logical CPU**. The baseline uses the starting `main` revision; the comparison that isolates enabling Activity is against the same feature branch with Activity off.

| Mode | CPU total (s) | Mean CPU | Sampled peak CPU | Mean RSS (MiB) | RSS range (MiB) | Max threads / sampled children | Context switches |
|---|---:|---:|---:|---:|---:|---:|---:|
| Baseline | 0.65 | 1.79% | 12.11% | 53.70 | 53.46–53.96 | 8 / 1 | 511 |
| Disabled | 0.25 | 0.69% | 5.93% | 54.29 | 54.10–54.48 | 6 / 2 | 508 |
| Essential | 0.44 | 1.21% | 17.68% | 56.21 | 55.78–56.67 | 9 / 1 | 555 |
| Standard | 0.36 | 0.99% | 7.57% | 56.08 | 55.64–56.51 | 9 / 1 | 581 |
| Advanced | 0.35 | 0.96% | 13.67% | 56.18 | 55.79–56.60 | 9 / 1 | 587 |

| Mode | Ping median / p95 (ms) | Metrics median / p95 (ms) | DB / WAL (bytes) | SSE client 1 events / bytes | SSE client 2 events / bytes |
|---|---:|---:|---:|---:|---:|
| Baseline | 0.94 / 27.73 | — | 0 / 0 | 22 / 13,544 | 21 / 13,523 |
| Disabled | 0.78 / 4.53 | — | 0 / 0 | 10 / 4,956 | 10 / 4,956 |
| Essential | 0.82 / 7.42 | 1.50 / 4.58 | 45,056 / 20,632 | 32 / 18,052 | 32 / 18,051 |
| Standard | 0.87 / 6.21 | 1.50 / 15.05 | 45,056 / 20,632 | 33 / 18,073 | 33 / 18,072 |
| Advanced | 0.83 / 4.02 | 1.75 / 10.87 | 45,056 / 20,632 | 33 / 18,073 | 33 / 18,073 |

The Standard run used **+0.30 percentage points of one core** and **+1.79 MiB** RSS compared with Activity disabled. That is within the requested targets in this one short run. The separate first trial, with other VM work overlapping, measured **2.99%** absolute for Standard vs **1.24%** disabled. Baseline variability and those two trials are not enough to claim a stable CPU ceiling or no gaming impact. SSE totals include the initial snapshot and existing DashHub events and are not Activity-only traffic. The host's process write-bytes counter reported zero in each trial even though SQLite WAL bytes demonstrably increased; the WAL values are the useful storage observation here. Context switches are recorded, not hardware wakeups; child snapshots don't count short-lived subprocesses between samples. No FPS, frametime, GPU, or production-length leak data were collected.

A separate **125.46-second Standard stability run** completed with 1.45 s CPU (1.16% of one core), RSS 55.80–56.98 MiB, median / p95 metrics latency 1.48 / 5.03 ms and a 45,352-byte WAL. It used the longer observation window, not a paired baseline and is not proof against memory leaks.

## Stress results

On the same VM, the SQLite stress harness inserted **24,000 synthetic 0.9-second sessions**, with high-cardinality app and project labels. Recorded **1.093 s ingestion**, **156.5 ms** for the cold yearly report, **0.0084 ms average** for 1,000 warm hits and **14.01 ms average** for 50 automation-total reads. Under pressure it retained all **21,600 seconds** and the **24,000-session count**, kept 6,000 detailed rows and one coarse rollup, and accepted another write. The measured database was **8,200,192 bytes**, with **0 bytes** of WAL after maintenance. The 63,408 KiB peak of the entire synthetic Python process includes test input; it is not service memory overhead. The test suite also covers a five-year seeded history, hundreds of labels and concurrent agents.

## Reproduce

From the repository root, install `server/requirements.txt`, Playwright's Chromium and the web dependencies. Run:

```sh
pnpm --dir web build
python packaging/test_all.py
python web/test_activity.py --capture /tmp/activity-captures
```

For the native smoke, use a throwaway localhost TCP Xvfb with a private Xauthority and set `DISPLAY`, `XAUTHORITY`, and `DASHHUB_TEST_X11_DISPLAY` consistently. Do not point the scenario at your usual desktop. Run:

```sh
python server/activity_x11_smoke.py
python server/activity_runtime.py
python server/bench_activity.py --baseline ../dashhub-main --seconds 36
```

The benchmark needs a detached clean checkout of the same starting `main` revision and a foreground window on the throwaway display. To test the same functional scenario against a packaged server, run `python packaging/build.py --skip-web` and set `DASHHUB_TEST_EXE` to the built server executable before running `activity_runtime.py`. The Activity runtime and benchmark scripts start DashHub with a temporary home; do not point any synthetic Agents fixture at your real credentials or transcripts.
