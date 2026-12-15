#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077

if [[ ! -f .env ]]; then
  read -rp "Public DNS hostname (no https://): " domain
  read -rp "Turnstile site key: " site
  read -rsp "Turnstile secret key: " secret
  printf '\n'
  if [[ ! $domain =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ || ! $site =~ ^[a-zA-Z0-9_-]+$ || ! $secret =~ ^[a-zA-Z0-9_-]+$ ]]; then
    echo "Invalid hostname or missing/invalid keys." >&2
    exit 1
  fi
  if [[ $site =~ ^[123]x0{18} || $secret =~ ^[123]x0{18} ]]; then
    echo "Use your live widget keys." >&2
    exit 1
  fi
  admin_password=$(openssl rand -hex 32)
  app_password=$(openssl rand -hex 32)
  set -C
  printf '%s\n' "DOMAIN=$domain" "TURNSTILE_SITE_KEY=$site" "TURNSTILE_SECRET_KEY=$secret" \
    "PG_ADMIN_PASSWORD=$admin_password" "APP_DB_PASSWORD=$app_password" > .env
  set +C
fi

sudo docker compose config --quiet
sudo docker compose up --build --detach --wait
domain=$(sed -n 's/^DOMAIN=//p' .env)
curl --fail --silent --show-error --retry 12 --retry-delay 5 --retry-all-errors "https://$domain/healthz"
printf '\nSnapSpend is available at https://%s\n' "$domain"
