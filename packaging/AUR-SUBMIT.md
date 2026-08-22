# Submitting focus-router-bin to the AUR

Everything is prepped and validated. This is the one manual step left.

**Already done (no action needed):**
- PKGBUILD fixed + fully built locally against the real v1.2.0 zip
  (`makepkg -f` succeeds; package layout verified: /opt/focus-router,
  /usr/bin symlink, desktop file, hicolor icons).
- sha256 pinned: `ac2fa8ff846fa10b9a66c1f3eedaffb6486ba34219e0358cf00ef9efcbdce0d9`
- `.SRCINFO` generated with `makepkg --printsrcinfo`.

## One-time setup
1. Create an account on https://aur.archlinux.org (or log in).
2. Account → My Account → add your **SSH public key**
   (the one whose private key `ssh -T aur@aur.archlinux.org` would use).
3. Verify: `ssh aur@aur.archlinux.org` → should greet you as user Brown-Sage.

## Submission (per release)
```bash
cd ~/Projects/Projects_ideas/focus-router/packaging
git clone git@aur.archlinux.org:focus-router-bin.git aur   # first time only

cp PKGBUILD .SRCINFO aur/
cd aur
git diff --staged 2>/dev/null || true      # review after staging
git add PKGBUILD .SRCINFO
git commit -m "focus-router-bin 1.2.0-1"
git push origin master                     # AUR's default branch is master, not main
```

If the repo doesn't exist yet, the first push to
`git@aur.archlinux.org:focus-router-bin.git` creates it automatically.

## Future releases (the routine)
1. Bump `pkgver` (+ reset `pkgrel=1`) in packaging/PKGBUILD.
2. After the GitHub release CI finishes:
   ```bash
   curl -sL https://github.com/Brown-Sage/focus-router/releases/download/v<VER>/focus-router-<VER>-linux-x64.zip | sha256sum
   ```
3. Put hash into `sha256sums`, regenerate `.SRCINFO`
   (`makepkg --printsrcinfo > .SRCINFO` inside packaging/),
   copy both into aur/, commit, push.
4. Sanity build before pushing: symlink the zip as
   `packaging/focus-router-${pkgver}.zip` and run `makepkg -f`.
