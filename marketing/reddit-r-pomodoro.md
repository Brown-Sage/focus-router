# r/pomodoro post draft

**Title:**
I made a pomodoro app where unblocking distracting sites costs you the coins you earned by focusing (free, open source, Linux)

**Body:**

Pomodoro apps have one weakness: the moment a session gets uncomfortable, you alt-tab and "just check" reddit. So I built Focus Router — it blocks distractions at the **DNS level**, meaning your entire system can't resolve those sites while you're in a focus session. Not just one browser. All of them.

The part I think this community will appreciate: it's gamified in a way with actual teeth.
- Finish focus sessions → earn XP, level up, build daily streaks
- Need a site mid-session? An unblock pass costs coins you earned from previous sessions. 25 focused minutes buys very little scrolling.
- Optional strict mode: sessions cannot be skipped. You either finish or abandon without reward.
- Weekly stats show focus minutes and how many block attempts got denied (my favorite number).

Crash safety matters for a DNS blocker, so there's a watchdog: if anything goes wrong, your DNS reverts within ~15 seconds. No bricked internet.

Free, no accounts, no tracking — everything is stored locally. It's beta, currently Linux only (deb/rpm/AUR/zip): https://github.com/Brown-Sage/focus-router

Happy to answer questions or take feature requests. What would make this useful for *your* pomodoro routine?

*[ATTACH: screenshot of timer + XP/streak strip]*

---

## Posting notes (do not paste)
- r/pomodoro is friendly to tool-sharers; lead with the habit angle, not the tech.
- Good time: weekday mornings US.
- If asked about phone support: honest answer — desktop first, mobile on roadmap but DNS-level control on phones needs VPN-profile approach (different architecture).
