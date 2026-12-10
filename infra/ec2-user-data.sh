#!/bin/bash
# First-boot setup for the civic-report-triage host (Amazon Linux 2023, x86_64).
# Passed as EC2 user data; see infra/README.md step 5. Safe to run again.
set -euo pipefail

app_folder=/srv/civic-report-triage
data_device=/dev/sdf
data_folder="$app_folder/data-volume"
# Same version the stack was tested with locally.
compose_version=v5.7.1

# Docker from the Amazon Linux repository; Compose as a pinned, checksum-verified plugin.
dnf install -y docker
systemctl enable --now docker

plugin_folder=/usr/local/lib/docker/cli-plugins
mkdir -p "$plugin_folder"
if [ ! -x "$plugin_folder/docker-compose" ]; then
  release="https://github.com/docker/compose/releases/download/$compose_version"
  binary=docker-compose-linux-x86_64
  cd /tmp
  curl -fsSL -o "$binary" "$release/$binary"
  curl -fsSL -o "$binary.sha256" "$release/$binary.sha256"
  # The checksum file names the binary; the * marks binary mode.
  sed 's/ \*/  /' "$binary.sha256" | sha256sum --check --status
  install -m 0755 "$binary" "$plugin_folder/docker-compose"
  cd - >/dev/null
fi

# The second EBS volume holds Postgres, so the data outlives the instance.
for _ in $(seq 1 30); do [ -e "$data_device" ] && break; sleep 2; done
if ! blkid "$data_device" >/dev/null 2>&1; then
  mkfs -t xfs "$data_device"
fi
mkdir -p "$data_folder"
uuid="$(blkid -s UUID -o value "$data_device")"
grep -q "$uuid" /etc/fstab || echo "UUID=$uuid $data_folder xfs defaults,nofail 0 2" >> /etc/fstab
mount -a
mkdir -p "$data_folder/pgdata"

# The SSM agent ships with Amazon Linux 2023: deploys and shell access go through
# Systems Manager, so the instance needs no SSH port and no key pair.
systemctl enable --now amazon-ssm-agent
