# r/linux post draft

**Title:**
Focus Router — open-source app that blocks distracting websites at the DNS level for your whole system during pomodoro sessions

**Body:**

I built Focus Router because every browser extension blocker has the same flaw: it only works in one browser, and "just this once" disables are one click away.

Focus Router blocks distractions at the **DNS layer** instead. When you start a focus session, a small privileged helper becomes your machine's resolver and returns 0.0.0.0 for blocklisted domains — so every browser, every app, everywhere obeys. It even blackholes the major encrypted-DNS (DoH) providers during sessions, so flipping on Firefox's "Secure DNS" doesn't sneak you past it.

The twist that actually changed my habits: **unblocking costs coins**. You earn XP, levels, and daily streaks by completing pomodoros; if you truly need reddit mid-session, you spend coins on a 10-minute unblock pass or a 5-minute global pause. Distraction has a price now, and my streak is worth more than scrolling.

Safety details (because a root DNS helper sounds scary):
- Watchdog: if the app crashes or stops heartbeating, the helper lifts blocking and restores your DNS within ~15 seconds. Your internet always comes back.
- The helper binds localhost only, talks to the app over a token-authenticated API.
- Everything is local — SQLite stats on your disk, no accounts, no telemetry. MIT licensed.

It's in beta, Linux-first (Electron + TypeScript). Installers: .deb / .rpm / AUR (`focus-router-bin`) / portable .zip.

Repo + downloads: https://github.com/Brown-Sage/focus-router

Known limits, honestly: UDP DNS only (no TCP fallback), desktop-focused (no phone), and a very determined user with root can still break it — this is a habit tool, not jail.

Feedback welcome, especially on the coin economy and the install flow (one pkexec prompt on first session).

*[ATTACH: screenshot of timer UI + weekly stats]*

---

## Posting notes (do not paste)
- Flair: most r/linux posts don't need flair; follow sub rules (self-promotion allowed if transparent — this qualifies as showing your own work).
- Best time: Tue–Thu, morning EU / midday US.
- Reply fast to early comments; the first hour decides visibility.
