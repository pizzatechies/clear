#!/bin/sh
# Brings the server to the newest version on GitHub and applies changes made in /etc/clear/clear.env.
set -eu
here=$(dirname "$(readlink -f "$0")")
git -C "$here" pull --ff-only
docker compose --env-file /etc/clear/clear.env -f "$here/compose.yaml" up --build --detach --wait
# The web address settings are read only at the start.
docker compose --env-file /etc/clear/clear.env -f "$here/compose.yaml" restart https
docker image prune --force
