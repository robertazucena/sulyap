#!/bin/zsh
# Draft archive stories one Manila news day at a time (oldest first), via the newsroom function's
# `archive` step. Drafts land in the review queue like live ones.
#   BACKFILL_TOKEN=... tools/archive_draft.sh 2026-11-25 2026-12-08 [max per day]
set -e
from=$1; to=$2; max=${3:-8}
: ${BACKFILL_TOKEN:?set BACKFILL_TOKEN}
d=$from
while [[ "$d" < "$to" || "$d" == "$to" ]]; do
  next=$(date -j -v+1d -f %Y-%m-%d "$d" +%Y-%m-%d)
  printf "%s " "$d"
  curl -s -m 160 -X POST -H "x-backfill-token: $BACKFILL_TOKEN" \
    "https://awtbdzniyopcwolvrmuc.supabase.co/functions/v1/newsroom?step=archive&since=${d}T00:00:00%2B08:00&until=${next}T00:00:00%2B08:00&max=$max"
  echo
  d=$next
done
