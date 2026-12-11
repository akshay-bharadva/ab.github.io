#!/usr/bin/env bash
# Encrypted database backup (docs/BACKUPS.md).
#
#   DB_URL         postgres://… connection string (the database password)
#   AGE_RECIPIENT  age public key (age1…); only its private key can decrypt
#   OUT_DIR        where the encrypted file goes (a clone of the backup repo)
#   KEEP           how many backups to keep in OUT_DIR (default 12)
#   RECORD         1 to log the backup in app.backups (default 1)
#
# The unencrypted dump only ever exists in a private temp folder and is
# removed on exit, whatever happens.
set -euo pipefail

: "${DB_URL:?DB_URL is not set}"
: "${AGE_RECIPIENT:?AGE_RECIPIENT is not set}"
: "${OUT_DIR:?OUT_DIR is not set}"
KEEP="${KEEP:-12}"
RECORD="${RECORD:-1}"

case "$AGE_RECIPIENT" in
  age1*) ;;
  *) echo "AGE_RECIPIENT must be an age public key (age1…), never the private key." >&2; exit 2 ;;
esac

tmp="$(mktemp -d)"
chmod 700 "$tmp"
trap 'rm -rf "$tmp"' EXIT

stamp="$(date -u +%Y-%m-%dT%H%M%SZ)"
name="db-$stamp.dump.age"

# Everything the site and PersonalOS own. No owners, so it restores into any
# role; grants and RLS policies are kept.
pg_dump "$DB_URL" --format=custom --no-owner --schema=public --schema=os --schema=app --file="$tmp/db.dump"

# Refuse to store a dump that isn't readable or is missing PersonalOS.
listing="$(pg_restore --list "$tmp/db.dump")"
for needed in "TABLE os tasks" "TABLE os notes" "TABLE public posts" "TABLE app owner"; do
  if ! grep -q "$needed" <<<"$listing"; then
    echo "The dump has no $needed. Not storing it." >&2
    exit 3
  fi
done

mkdir -p "$OUT_DIR"
age --encrypt --recipient "$AGE_RECIPIENT" --output "$OUT_DIR/$name" "$tmp/db.dump"
size="$(wc -c <"$OUT_DIR/$name" | tr -d ' ')"
echo "Encrypted backup: $name ($size bytes)"

# Keep the newest $KEEP (names sort by time).
mapfile -t all < <(cd "$OUT_DIR" && ls -1 db-*.dump.age | sort)
if (( ${#all[@]} > KEEP )); then
  for old in "${all[@]:0:${#all[@]}-KEEP}"; do
    rm -f "$OUT_DIR/$old"
    echo "Removed old backup: $old"
  done
fi

if [ "$RECORD" = "1" ]; then
  # Variables are only substituted in SQL read from stdin, not in -c.
  psql "$DB_URL" -v ON_ERROR_STOP=1 -q -X -v file="$name" -v size="$size" <<'SQL'
insert into app.backups (file, size_bytes) values (:'file', :size);
SQL
fi

if [ -n "${GITHUB_OUTPUT:-}" ]; then
  { echo "file=$name"; echo "size=$size"; } >>"$GITHUB_OUTPUT"
fi
