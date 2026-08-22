# Show HN draft

**Title:**
Show HN: Focus Router – system-wide DNS blocking with gamified focus sessions

**Body:**

Hi HN! I built Focus Router, an open-source (MIT) Linux app that blocks distracting websites at the DNS level during pomodoro focus sessions — and makes temporary unblocks cost points you earned by actually focusing.

https://github.com/Brown-Sage/focus-router

Browser-extension blockers fail for me in a predictable way: they only cover one browser and disabling them is one click away. Focus Router instead runs a small privileged helper that becomes your system's DNS resolver while you're in a session and answers blocklisted domains with 0.0.0.0 — every browser and app on the machine obeys. It also blackholes major DoH resolvers during sessions so "Secure DNS" doesn't become an escape hatch.

The gamification is designed around loss aversion rather than stickers: completing 25-minute sessions earns XP/levels/streaks and coins; if you need a site mid-session you spend coins on a timed unblock pass (domain-level or global pause). Strict mode removes the skip button entirely.

Engineering details I suspect will resonate here:

- The helper is a standalone Node service installed as a systemd unit. It speaks a token-authenticated HTTP API on localhost; tokens are generated per-machine with 0600 perms.
- Crash safety was the hard requirement: a watchdog in the helper lifts all blocking and reverts DNS within ~15s of missed heartbeats. Clean quit, SIGTERM, and crash paths all restore connectivity. Your internet always comes back.
- DNS switching supports systemd-resolved, NetworkManager, and bare resolv.conf.
- Stats live in local SQLite via node:sqlite — no native build deps. No accounts, no telemetry, nothing leaves the machine.

Known trade-offs, honestly: UDP only (no TCP fallback yet), determined users with root can defeat it (it's a habit tool, not parental controls), and it's Linux-only today (macOS port planned once code-signing is budgeted).

Installers: .deb / .rpm / AUR / portable zip from the releases page.

Happy to answer questions about the DNS layer, the security model, or why Electron (answer: fastest path to a working tray UI + bundled runtime for a solo project; the privileged side deliberately has zero Electron involvement).

*[ATTACH: screenshot]*

---

## Posting notes (do not paste)
- Title must start "Show HN:"; post early US morning Tue–Thu (best window).
- First comment should be yours: one paragraph "why I built this" + honest limitation list (HN rewards candor).
- Don't mention other launches/votes anywhere else publicly (no cross-linking from Reddit threads to the HN post).
- Prepare answers for: "why not just use hosts file?" (systemd-resolved management + watchdog + session-scoped rules + DoH blackholing), "why Electron?" (in body), "isn't root helper dangerous?" (localhost bind, token auth, watchdog reverts, source available).
