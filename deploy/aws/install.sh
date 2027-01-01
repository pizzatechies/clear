#!/bin/sh
# Sets up a new Ubuntu server for Clear. Needs /etc/clear/clear.env, which clear.yaml writes. Safe to run again.
set -eu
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
apt-get update
apt-get install -y git docker.io docker-buildx docker-compose-v2

grep -q '^POSTGRES_PASSWORD=' "$settings" || echo "POSTGRES_PASSWORD=$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')" >> "$settings"

ln -sf /opt/clear/deploy/aws/update.sh /usr/local/bin/clear-update
chmod +x /opt/clear/deploy/aws/update.sh
clear-update
