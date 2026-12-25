#!/usr/bin/env bash
# Build the GiwaBets frontend on the VPS and publish it for Caddy.
#
# It only touches two folders: the git checkout ($REPO_DIR) and the built
# releases ($SITE_DIR). It never restarts or reloads PM2, Caddy or any other
# service. Caddy serves $SITE_DIR/current, and switching to a new build is one
# atomic symlink rename, so visitors never see a half-written build.
#
# Usage (on the VPS, after merging to main on GitHub):
#   bash /var/www/giwabets-frontend/deploy/deploy-vps.sh
#
# Roll back to an older build:
#   ls /var/www/giwabets-site/releases
#   ln -sfn /var/www/giwabets-site/releases/<name> /var/www/giwabets-site/current
set -euo pipefail

main() {
  local repo_dir="${REPO_DIR:-/var/www/giwabets-frontend}"
  local site_dir="${SITE_DIR:-/var/www/giwabets-site}"
  local branch="${BRANCH:-main}"
  local keep="${KEEP:-3}"
  [ "$keep" -ge 1 ] || { echo "KEEP must be at least 1" >&2; return 1; }

  # a build peaks around 1.8 GB of RAM; don't start one that could push the
  # other sites on this server into the out-of-memory killer
  local min_free_mb="${MIN_FREE_MB:-2500}" avail_mb
  avail_mb="$(awk '/^MemAvailable:/ {print int($2 / 1024)}' /proc/meminfo)"
  if [ "${avail_mb:-0}" -lt "$min_free_mb" ]; then
    echo "only ${avail_mb:-?} MB RAM available, need $min_free_mb MB; nothing changed (override with MIN_FREE_MB)" >&2
    return 1
  fi

  # only ever run git inside a checkout of this repo, never in another app's folder
  [ -f "$repo_dir/deploy/Caddyfile.giwabets" ] || {
    echo "$repo_dir is not a giwabets checkout; nothing changed (set REPO_DIR)" >&2
    return 1
  }
  cd "$repo_dir"
  git fetch --quiet origin "$branch"
  git checkout --quiet "$branch"
  git merge --quiet --ff-only "origin/$branch"
  local rev
  rev="$(git rev-parse --short HEAD)"

  # the site can't do anything without the contracts, so never publish it before they are there.
  # If this version of the code came without one of their addresses, the setup's own copy has it
  local name
  for name in games pvp; do
    if ! grep -q "\"$name\": \"0x" shared/gbets.json && grep -qs "\"$name\": \"0x" engine/live.json; then
      cp engine/live.json shared/gbets.json
    fi
  done
  grep -q '"games": "0x' shared/gbets.json || {
    echo "The GBETS contracts aren't set up yet. Run: node deploy/start-gbets.mjs" >&2
    return 1
  }

  # Same bun version the lockfile was tested with, run through npx so nothing
  # is installed globally. nice keeps the other sites responsive meanwhile.
  nice -n 10 npx --yes bun@1.2.14 install --frozen-lockfile

  local release
  release="$site_dir/releases/$(date +%Y%m%d-%H%M%S)-$rev"
  mkdir -p "$site_dir/releases"
  if ! nice -n 10 node node_modules/vite/bin/vite.js build --outDir "$release" --emptyOutDir --logLevel warn \
      || [ ! -f "$release/index.html" ]; then
    rm -rf -- "$release"
    echo "build failed, live site left unchanged" >&2
    return 1
  fi

  ln -sfn "$release" "$site_dir/current.tmp"
  mv -Tf "$site_dir/current.tmp" "$site_dir/current"
  echo "Live now: $release ($rev)"

  # keep the newest $keep releases, never the one that is live
  local live old
  live="$(readlink -f "$site_dir/current")"
  ls -1dt "$site_dir"/releases/*/ | tail -n +"$((keep + 1))" | while read -r old; do
    old="${old%/}"
    [ "$(readlink -f "$old")" = "$live" ] || rm -rf -- "$old"
  done
}

# everything runs inside main(), so a git pull that rewrites this file mid-run is safe
main "$@"; exit $?
