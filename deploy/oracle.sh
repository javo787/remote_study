#!/usr/bin/env bash
# Send the current commit to an Ubuntu server (Oracle Cloud VM) and (re)start it. Run from GitHub Codespaces:
#   ./deploy/oracle.sh ubuntu@SERVER_IP school.example.com
# Settings come from .env.production.local in the project root (never committed). Instructions: DEPLOY.md
set -euo pipefail

HOST="${1:?usage: deploy/oracle.sh user@server domain}"
DOMAIN="${2:?usage: deploy/oracle.sh user@server domain  (sign-in needs HTTPS, so a domain is required)}"
KEY="${SSH_KEY:-$HOME/.ssh/oracle}"
cd "$(dirname "$0")/.."

[[ "$DOMAIN" =~ ^[A-Za-z0-9.-]+$ ]] || { echo "Bad domain: $DOMAIN"; exit 1; }
[[ -f .env.production.local ]] || { echo "Create .env.production.local first (see DEPLOY.md)"; exit 1; }
for name in AUTH_SECRET MONGODB_URI; do
  grep -qE "^${name}=.+" .env.production.local || { echo "$name is empty in .env.production.local"; exit 1; }
done

SSH=(ssh -i "$KEY" -o StrictHostKeyChecking=accept-new "$HOST")

echo "1/4 Preparing the server (Docker, firewall)…"
"${SSH[@]}" 'bash -s' <<'REMOTE'
set -euo pipefail
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sudo sh
# Oracle's Ubuntu images reject everything but SSH until these ports are opened.
for port in 80 443; do
  sudo iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null || sudo iptables -I INPUT -p tcp --dport "$port" -j ACCEPT
done
if command -v netfilter-persistent >/dev/null; then sudo netfilter-persistent save >/dev/null; fi
REMOTE

echo "2/4 Copying the code (last commit) and settings…"
git archive HEAD | "${SSH[@]}" 'rm -rf anvil.new && mkdir anvil.new && tar -x -C anvil.new'
"${SSH[@]}" 'umask 077 && cat > anvil.new/.env' < .env.production.local
"${SSH[@]}" 'rm -rf anvil && mv anvil.new anvil'

echo "3/4 Building and starting (first time takes several minutes)…"
"${SSH[@]}" "cd anvil && sudo env DOMAIN='$DOMAIN' docker compose -p anvil -f docker-compose.yml -f deploy/docker-compose.https.yml up -d --build"

echo "4/4 Checking…"
for _ in $(seq 1 30); do
  if curl -fsS "https://$DOMAIN/api/health"; then echo; echo "Ready: https://$DOMAIN"; exit 0; fi
  sleep 10
done
echo "No answer at https://$DOMAIN yet. Check the DNS record, the Oracle security list (ports 80, 443) and:"
echo "  ssh -i $KEY $HOST 'cd anvil && sudo docker compose -p anvil logs --tail 80'"
exit 1
