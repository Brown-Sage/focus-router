# r/archlinux post draft

**Title:**
focus-router-bin: DNS-level distraction blocker with gamified pomodoro sessions (open source, now on AUR)

**Body:**

Packaged my distraction blocker for the AUR: `focus-router-bin` (binary from GitHub releases; MIT).

What it does: during a pomodoro focus session, a tiny root helper takes over system DNS (systemd-resolved / NetworkManager / plain resolv.conf are all handled) and blackholes blocklisted domains — system-wide, every browser and app. Major DoH resolvers get blocked too so "Secure DNS" doesn't bypass it. When the session ends — or if the app crashes — a watchdog reverts everything within seconds. Your internet always comes back.

Gamification angle: completing focus sessions earns XP/levels/streaks/coins, and temporary unblock passes cost coins. Strict mode makes sessions unskippable if you want hard mode.

Arch specifics:
- `yay -S focus-router-bin`
- First focus session runs one pkexec prompt to install the `focus-router-helper` systemd service
- Uninstall helper any time:
  ```
  sudo systemctl disable --now focus-router-helper
  sudo rm /etc/systemd/system/focus-router-helper.service /opt/focus-router/helper.js
  ```

Local-first SQLite stats, no accounts, no telemetry. Source: https://github.com/Brown-Sage/focus-router

PKGBUILD feedback welcome — it's my first AUR package. It installs the prebuilt zip to /opt with desktop file + hicolor icons; happy to hear if you'd rather see a source build (`focus-router`) variant.

*[ATTACH: screenshot]*

---

## Posting notes (do not paste)
- Flair: "Packages" or "Other" depending on current flair options.
- Arch users will ask: why binary not source? Answer honestly: Electron source-build via makepkg is heavy/slow (~30+ min, huge deps); binary matches upstream release model like many -bin apps.
- Expect questions about the root helper's security model — link the README security section.
