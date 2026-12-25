#!/usr/bin/env bash
# Install all prod crons on the VM (replaces cron-job.org / Render schedulers).
# - Postgres backup (daily 03:00 UTC)
# - Appointment + routine reminders (every 2 minutes)
# - kAI weekly (daily 06:00 UTC — per-patient 7-day windows from first scan)
# - kAI monthly (daily 07:00 UTC — per-patient month windows from first scan)
# - Weekly reminders to opted-in patients (Sunday 04:30 UTC = 10:00 am IST)
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CALL="$REPO_ROOT/scripts/cron-http-call.sh"
BACKUP="$REPO_ROOT/scripts/pg-backup.sh"

if [[ ! -f "$REPO_ROOT/.env" ]] || ! grep -q '^CRON_SECRET=' "$REPO_ROOT/.env" 2>/dev/null; then
  echo "Add CRON_SECRET=... to $REPO_ROOT/.env before installing cron." >&2
  exit 1
fi

chmod +x "$CALL" "$BACKUP"

LOG_DIR="${LOG_DIR:-/var/log}"
for f in skinfit-pg-backup.log skinfit-cron-reminders.log skinfit-cron-kai-weekly.log skinfit-cron-kai-monthly.log skinfit-cron-weekly-reminders.log skinfit-cron-wa-followups.log; do
  touch "$LOG_DIR/$f" 2>/dev/null || sudo touch "$LOG_DIR/$f"
  sudo chown "$(whoami):$(whoami)" "$LOG_DIR/$f" 2>/dev/null || true
done

# Reminders run every 2 minutes so AM/PM routine windows are hit reliably.
LINES="$(cat <<EOF
# skinfit-vm-cron (managed by scripts/install-vm-cron.sh)
0 3 * * * $BACKUP >> $LOG_DIR/skinfit-pg-backup.log 2>&1
*/2 * * * * $CALL appointment-reminders >> $LOG_DIR/skinfit-cron-reminders.log 2>&1
0 6 * * * $CALL kai-weekly >> $LOG_DIR/skinfit-cron-kai-weekly.log 2>&1
0 7 * * * $CALL kai-monthly >> $LOG_DIR/skinfit-cron-kai-monthly.log 2>&1
30 4 * * 0 $CALL weekly-reminders >> $LOG_DIR/skinfit-cron-weekly-reminders.log 2>&1
*/5 * * * * $CALL whatsapp-followups >> $LOG_DIR/skinfit-cron-wa-followups.log 2>&1
EOF
)"

TMP="$(mktemp)"
(crontab -l 2>/dev/null \
  | grep -v 'skinfit-vm-cron' \
  | grep -v 'scripts/pg-backup.sh' \
  | grep -v 'cron-http-call.sh' \
  | grep -v 'cron-reminders-tick.sh' \
  || true
 echo "$LINES") >"$TMP"
crontab "$TMP"
rm -f "$TMP"

echo "Installed VM crontab (skinfit-vm-cron):"
crontab -l | grep -A10 'skinfit-vm-cron' || crontab -l
echo ""
echo "Test HTTP crons (calls web container directly — avoids nginx 301 on http://127.0.0.1):"
echo "  bash $CALL appointment-reminders"
echo "  bash $CALL kai-weekly"
echo "Backup test: bash $BACKUP"
echo ""
echo "If docker mode fails, use: CRON_MODE=http CRON_BASE_URL=https://YOUR_DOMAIN CRON_INSECURE=0 bash $CALL kai-weekly"
