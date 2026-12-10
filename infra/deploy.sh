#!/bin/bash
# Runs on the EC2 host (as root, through SSM) to deploy one commit of main.
# Usage: deploy.sh <full commit sha>. Images are the ones CI pushed for that commit.
set -euo pipefail

commit="${1:-}"
if [[ ! "$commit" =~ ^[0-9a-f]{40}$ ]]; then
  echo "Usage: deploy.sh <40-character commit sha>" >&2
  exit 2
fi

app=civic-report-triage
app_folder="${APP_FOLDER:-/srv/$app}"
raw_files="https://raw.githubusercontent.com/dariooliveirajr/$app/$commit"

mkdir -p "$app_folder/infra"
cd "$app_folder"

# The Compose file and the Caddyfile of exactly this commit.
curl -fsSL -o docker-compose.prod.yml "$raw_files/docker-compose.prod.yml"
curl -fsSL -o infra/Caddyfile "$raw_files/infra/Caddyfile"

# Region from the instance metadata (IMDSv2), parameters from Parameter Store.
metadata_token="$(curl -fsS -X PUT http://169.254.169.254/latest/api/token \
  -H "X-aws-ec2-metadata-token-ttl-seconds: 60")"
export AWS_REGION="$(curl -fsS -H "X-aws-ec2-metadata-token: $metadata_token" \
  http://169.254.169.254/latest/meta-data/placement/region)"

# Prints the parameter's value, or nothing if it does not exist.
parameter() {
  aws ssm get-parameter --name "/$app/$1" --with-decryption \
    --query Parameter.Value --output text 2>/dev/null || true
}

postgres_password="$(parameter POSTGRES_PASSWORD)"
if [ -z "$postgres_password" ]; then
  echo "Parameter /$app/POSTGRES_PASSWORD is missing (infra/README.md, step 1)" >&2
  exit 1
fi
domain="$(parameter DOMAIN)"

# .env is readable by root only; it is rewritten on every deploy.
umask 077
{
  echo "IMAGE_TAG=sha-$commit"
  echo "POSTGRES_PASSWORD=$postgres_password"
  echo "POSTGRES_DATA=$app_folder/data-volume/pgdata"
  echo "LLM_API_KEY=$(parameter LLM_API_KEY)"
  echo "EMBEDDING_API_KEY=$(parameter EMBEDDING_API_KEY)"
  if [ -n "$domain" ]; then
    # Caddy takes 80 and 443; nginx is reachable from the host only.
    echo "DOMAIN=$domain"
    echo "COMPOSE_PROFILES=https"
    echo "WEB_PORT=127.0.0.1:8080"
  else
    echo "WEB_PORT=80"
  fi
} > .env

compose() { docker compose -f docker-compose.prod.yml "$@"; }
compose pull --quiet
# Starts db, runs the migrations, then replaces api and web; --wait fails the
# deploy if a container does not become healthy.
compose up -d --wait --wait-timeout 180 --remove-orphans
docker image prune -f >/dev/null

echo "Deployed ${commit:0:7}"
compose ps --format '{{.Service}}: {{.Status}}'
