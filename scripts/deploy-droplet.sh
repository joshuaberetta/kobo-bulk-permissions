#!/bin/sh
# Deploy script for the droplet behind bulk-perms.imtools.info.
#
# Installed on the droplet as /home/kobo/deploy-bulk-perms.sh and run by GitHub Actions
# over SSH as a forced command (the deploy key in ~kobo/.ssh/authorized_keys can run
# nothing else). This copy is for reference: after changing it, copy it to the droplet.
#
# Pulls main, rebuilds the app container with the commit and its date baked in
# (shown in the page's top-right corner), and restarts it. Caddy is left running.
set -eu
cd /home/kobo/kobo-bulk-permissions
exec 9>/tmp/deploy-bulk-perms.lock
flock -n 9 || { echo "another deploy is running"; exit 1; }
git fetch --quiet origin main
git merge --ff-only origin/main
GIT_SHA=$(git rev-parse --short HEAD)
GIT_DATE=$(git log -1 --format=%cs)
echo "deploying $GIT_SHA ($GIT_DATE)"
docker compose -f docker-compose.prod.yml build \
  --build-arg GIT_SHA="$GIT_SHA" --build-arg GIT_DATE="$GIT_DATE" app
docker compose -f docker-compose.prod.yml up -d app
docker image prune -f >/dev/null
docker compose -f docker-compose.prod.yml ps app
