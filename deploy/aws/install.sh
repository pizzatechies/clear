#!/bin/sh
# Sets up a new Ubuntu server for Clear. Needs /etc/clear/clear.env, which clear.yaml writes. Safe to run again.
set -eu
# Not set while a server starts for the first time.
export HOME=/root
settings=/etc/clear/clear.env
chmod 600 "$settings"

# Building the website needs more memory than running it.
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

export DEBIAN_FRONTEND=noninteractive
tries=0
until apt-get update && apt-get install -y git docker.io docker-buildx docker-compose-v2; do
  tries=$((tries + 1))
  [ "$tries" -lt 10 ]
  sleep 20
done

random() { od -An "-N$1" -tx1 /dev/urandom | tr -d ' \n'; }
grep -q '^POSTGRES_PASSWORD=.' "$settings" || echo "POSTGRES_PASSWORD=$(random 24)" >> "$settings"
# Used once, to create the admin account. It can be changed in the app afterwards.
grep -q '^ADMIN_PASSWORD=.' "$settings" || sed -i "s/^ADMIN_PASSWORD=$/ADMIN_PASSWORD=$(random 8)/" "$settings"

ln -sf /opt/clear/deploy/aws/update.sh /usr/local/bin/clear-update
chmod +x /opt/clear/deploy/aws/update.sh
clear-update
