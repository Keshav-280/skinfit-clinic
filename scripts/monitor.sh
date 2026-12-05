#!/usr/bin/env bash
# Emails when the site, scanning, disk, backup or AI credit breaks, and again when it recovers.
# It runs on the server it watches: if the whole server is down it cannot send anything.
# Usage: bash scripts/monitor.sh          check now
#        bash scripts/monitor.sh test     send a test email
# Cron:  */5 * * * * /opt/skinfit/scripts/monitor.sh >> /var/log/skinfit-monitor.log 2>&1
set -uo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT" || exit 1

export ALERT_EMAIL="${ALERT_EMAIL:-keshav10580@gmail.com}"
SITE_URL="${MONITOR_SITE_URL:-https://my.skinfitwellness.in/login}"
BACKUP_DIR="${BACKUP_DIR:-/opt/skinfit/backups/postgres}"
STATE_FILE="${MONITOR_STATE_FILE:-$HOME/.skinfit-monitor.json}"
COMPOSE=(docker compose -f docker/docker-compose.yml -f docker/docker-compose.prod.yml)

# Runs the checker in the first container that can take it.
checker() {
  local svc
  for svc in ml-worker web; do
    if "${COMPOSE[@]}" exec -T "$svc" true </dev/null >/dev/null 2>&1; then
      "${COMPOSE[@]}" exec -T -e ALERT_EMAIL -e MONITOR_HOST -e MONITOR_STATE -e MONITOR_TEST \
        "$svc" node -e "$(cat scripts/monitor-alert.cjs)" </dev/null
      return
    fi
  done
  echo "[$(date -Is)] no app container is running, so no email can be sent" >&2
  return 1
}

if [ "${1:-}" = "test" ]; then
  MONITOR_TEST=1 checker
  exit
fi

SITE="$(curl -s -o /dev/null -m 25 -w '%{http_code}' "$SITE_URL" || true)"
SERVICES="$("${COMPOSE[@]}" ps --status running --services 2>/dev/null | tr '\n' ' ')"
DISK="$(df --output=pcent / | tail -n 1 | tr -dc '0-9')"
NEWEST="$(find "$BACKUP_DIR" -name 'skinfit-*.sql.gz' -type f -size +1k -printf '%T@\n' 2>/dev/null | sort -n | tail -n 1)"
if [ -n "$NEWEST" ]; then AGE=$((($(date +%s) - ${NEWEST%.*}) / 60)); else AGE=-1; fi

export MONITOR_HOST="{\"site\":\"$SITE\",\"services\":\"$SERVICES\",\"disk\":${DISK:-0},\"backupAgeMin\":$AGE}"
export MONITOR_STATE="$(cat "$STATE_FILE" 2>/dev/null || echo '{}')"

if OUT="$(checker)" && [ -n "$OUT" ]; then
  printf '%s' "$OUT" >"$STATE_FILE"
else
  echo "[$(date -Is)] check did not finish: $MONITOR_HOST" >&2
  exit 1
fi
