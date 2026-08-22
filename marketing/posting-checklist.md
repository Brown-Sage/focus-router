# Launch posting checklist (beta announcements)

Order matters: AUR live first, then Reddit, then HN (never same-day as Reddit).

## 0. Before anything
- [ ] Take screenshots: main timer w/ XP strip; Stats tab (weekly bars + blocked counter); Sites tab. Use the app's own dark theme, 2x scale if possible.
- [ ] Optional GIF: start session → `dig reddit.com` returns 0.0.0.0 in terminal → end session → dig resolves again. This one clip answers half of all questions.

## 1. AUR
- [ ] Follow `packaging/AUR-SUBMIT.md` to push `focus-router-bin`.
- [ ] Verify: `yay -S focus-router-bin` in a clean env (or at least `paru -Si`), desktop entry + icon appear, app launches.
- [ ] Watch AUR comments for a few days after announcing.

## 2. Reddit (one sub per day, not all at once)
- Day 1: r/archlinux (most likely to catch packaging issues early — treat feedback as free review)
- Day 3: r/linux
- Day 5: r/pomodoro
- Rules: reply to every comment in first 3 hours; never mention other posts; honest limitation list stays in.
- Drafts in this folder. Replace *[ATTACH: ...]* markers with screenshots before posting.

## 3. Show HN
- At least 2 days after last Reddit post.
- Post Tue–Thu, ~07:00–09:00 US Eastern.
- Immediately add the "why I built this" first comment from hn-show.md notes.

## 4. After launch week
- Collect every question asked more than once → FAQ section in README.
- Log bug reports as GitHub issues before replying "will fix".

## Blocked / needs Arya
- distrobox or docker testing of .deb/.rpm on clean images (`sudo systemctl start docker`, then ask ox-alpha)
- Screenshots/GIF capture
- Actual posting (all four drafts ready)
