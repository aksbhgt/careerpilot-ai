# Database backup and recovery

This is a manual, local-only procedure for the existing Supabase PostgreSQL
database. It does not change application behavior, configure automatic backups,
or upload data anywhere. The database contains sensitive profile, resume,
interview-answer, and consent data (see `supabase/schema.sql` and
`supabase/legal_consent.sql`); protect every archive accordingly.

## What this protects—and what it does not

`pg_dump` creates a logical archive of one PostgreSQL database, including
objects and rows the connecting database role can read. The custom-format
archive can be inspected with `pg_restore` and restored selectively. The
commands below omit ownership and ACLs; they do not capture cluster-global
roles, role passwords, tablespaces, or Supabase project settings.

This is **not a complete Supabase project backup**:

- Supabase Storage object bytes are outside PostgreSQL. A database export may
  contain Storage metadata, but it does not back up the stored files.
- Do not assume it is a complete Auth backup. `auth.users` rows may depend on
  the dump's scope and database permissions; Auth configuration, provider
  settings, API keys, and other project settings are not recreated by this
  procedure. Treat Auth recovery as a separate task and verify its scope before
  relying on it.
- Extensions and Supabase-managed schemas may require a compatible local
  Supabase environment to restore. The export does not replace the checked-in
  schema and migrations under `supabase/`.

Supabase's [backup documentation](https://supabase.com/docs/guides/platform/backups)
lists automatic daily backups for Pro, Team, and Enterprise plans and advises
Free-plan projects to make their own regular exports. It describes PITR as a
paid add-on, not a Free-plan guarantee. Confirm current plan capabilities in the
project dashboard; do not assume provider backups or PITR are available.

## Prerequisites

- Install the PostgreSQL 17 client package, which provides `pg_dump`,
  `pg_restore`, `psql`, and `createdb`. On Ubuntu 24.04, use the versioned
  binaries under `/usr/lib/postgresql/17/bin/`. Match the client to the
  database server major version; `pg_dump` refuses to dump a server newer than
  itself.
- Use a trusted local machine. The backup archive is GPG-encrypted at rest;
  full-disk encryption provides additional protection. Keep archives outside
  synced folders, source control, shared workspaces, and web-accessible paths.
- The database connection details and database password obtained privately
  from the existing project's Supabase **Connect** panel. Use a direct
  connection where available; if the network cannot reach it, use the Session
  Pooler details. Do not use a transaction pooler for this procedure.
- An interactive terminal so PostgreSQL can prompt for the password. Never put
  the password, a full password-bearing connection URI, or a service-role key
  in a command, script, environment variable, shell history, or this document.
  Do not set `PGPASSWORD`.

## Create and verify a local export

Save the following as a private script outside the repository and execute it
with `bash /path/to/script.sh` from a terminal. Do not source it or paste it
directly into an interactive shell: a separate Bash process runs the `EXIT`
cleanup trap as soon as the script completes or exits on an error. The script
contains only non-secret connection settings; `pg_dump` and GPG prompt for
passwords/passphrases.

Set `PGHOST`, `PGPORT`, and `PGUSER` to the non-secret values shown in the
project's Supabase Connect panel. For a direct connection the username is
commonly `postgres`; the Session Pooler username includes the project
reference. `PGSSLMODE=require` requires TLS for the database connection.

```bash
#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
unset PGPASSWORD

PG_BIN='/usr/lib/postgresql/17/bin'
PG_DUMP="$PG_BIN/pg_dump"
PG_RESTORE="$PG_BIN/pg_restore"
export PGHOST='replace-with-host-from-connect-panel'
export PGPORT='replace-with-port-from-connect-panel'
export PGUSER='replace-with-username-from-connect-panel'
export PGDATABASE='postgres'
export PGSSLMODE='require'

BACKUP_DIR="$HOME/careerpilot-db-backups"
mkdir -p -m 700 "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
ENCRYPTED="$BACKUP_DIR/careerpilot-db-$STAMP.dump.gpg"
CHECKSUM="$ENCRYPTED.sha256"
ENCRYPTED_PARTIAL="$ENCRYPTED.partial"
CHECKSUM_PARTIAL="$CHECKSUM.partial"

for path in "$ENCRYPTED" "$CHECKSUM" "$ENCRYPTED_PARTIAL" "$CHECKSUM_PARTIAL"; do
  if [ -e "$path" ]; then
    printf 'Backup path already exists; refusing to overwrite: %s\n' "$path" >&2
    exit 1
  fi
done

TMP_DIR=''
DUMP=''
LISTING=''
VERIFY_DUMP=''
ARCHIVE_MOVE_STARTED=0
CHECKSUM_MOVE_STARTED=0
ARCHIVE_PUBLISHED=0
CHECKSUM_PUBLISHED=0
SUCCESS=0
cleanup() {
  status=$?
  trap - EXIT
  REMOVE_ARCHIVE=0
  REMOVE_CHECKSUM=0
  if [ "$SUCCESS" -eq 0 ]; then
    if [ "$ARCHIVE_PUBLISHED" -eq 1 ] || {
      [ "$ARCHIVE_MOVE_STARTED" -eq 1 ] &&
        [ ! -e "$ENCRYPTED_PARTIAL" ] &&
        [ -e "$ENCRYPTED" ];
    }; then
      REMOVE_ARCHIVE=1
    fi
    if [ "$CHECKSUM_PUBLISHED" -eq 1 ] || {
      [ "$CHECKSUM_MOVE_STARTED" -eq 1 ] &&
        [ ! -e "$CHECKSUM_PARTIAL" ] &&
        [ -e "$CHECKSUM" ];
    }; then
      REMOVE_CHECKSUM=1
    fi
  fi
  for path in "$ENCRYPTED_PARTIAL" "$CHECKSUM_PARTIAL" "$DUMP" "$LISTING" "$VERIFY_DUMP"; do
    if [ -n "$path" ]; then
      rm -f -- "$path" || printf 'Could not remove temporary file: %s\n' "$path" >&2
    fi
  done
  if [ "$REMOVE_ARCHIVE" -eq 1 ]; then
    rm -f -- "$ENCRYPTED" || printf 'Could not remove incomplete archive: %s\n' "$ENCRYPTED" >&2
  fi
  if [ "$REMOVE_CHECKSUM" -eq 1 ]; then
    rm -f -- "$CHECKSUM" || printf 'Could not remove incomplete checksum: %s\n' "$CHECKSUM" >&2
  fi
  if [ -n "$TMP_DIR" ]; then
    rmdir -- "$TMP_DIR" || printf 'Could not remove temporary directory: %s\n' "$TMP_DIR" >&2
  fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

TMP_DIR="$(mktemp -d /dev/shm/careerpilot-db.XXXXXX)"
DUMP="$TMP_DIR/careerpilot-db-$STAMP.dump"
LISTING="$TMP_DIR/careerpilot-db-$STAMP.list"
VERIFY_DUMP="$TMP_DIR/careerpilot-db-$STAMP.verify.dump"

"$PG_DUMP" \
  --host="$PGHOST" \
  --port="$PGPORT" \
  --username="$PGUSER" \
  --dbname="$PGDATABASE" \
  --format=custom \
  --no-owner \
  --no-acl \
  --file="$DUMP" \
  --password

test -s "$DUMP"
"$PG_RESTORE" --list "$DUMP" > "$LISTING"
test -s "$LISTING"

gpg --symmetric --cipher-algo AES256 --output "$ENCRYPTED_PARTIAL" "$DUMP"
gpg --decrypt --output "$VERIFY_DUMP" "$ENCRYPTED_PARTIAL"
"$PG_RESTORE" --list "$VERIFY_DUMP" > /dev/null

(
  cd "$BACKUP_DIR"
  sha256sum "$(basename "$ENCRYPTED_PARTIAL")" > "$(basename "$CHECKSUM_PARTIAL")"
  sha256sum --check "$(basename "$CHECKSUM_PARTIAL")"
)
HASH="$(awk '{print $1}' "$CHECKSUM_PARTIAL")"
printf '%s  %s\n' "$HASH" "$(basename "$ENCRYPTED")" > "$CHECKSUM_PARTIAL"

ARCHIVE_MOVE_STARTED=1
mv --no-clobber -- "$ENCRYPTED_PARTIAL" "$ENCRYPTED"
if [ -e "$ENCRYPTED_PARTIAL" ]; then
  ARCHIVE_MOVE_STARTED=0
  printf 'Final archive already exists; refusing to overwrite it.\n' >&2
  exit 1
fi
ARCHIVE_PUBLISHED=1
ARCHIVE_MOVE_STARTED=0

CHECKSUM_MOVE_STARTED=1
mv --no-clobber -- "$CHECKSUM_PARTIAL" "$CHECKSUM"
if [ -e "$CHECKSUM_PARTIAL" ]; then
  CHECKSUM_MOVE_STARTED=0
  printf 'Final checksum already exists; refusing to overwrite it.\n' >&2
  exit 1
fi
CHECKSUM_PUBLISHED=1
CHECKSUM_MOVE_STARTED=0

(
  cd "$BACKUP_DIR"
  sha256sum --check "$(basename "$CHECKSUM")"
)
SUCCESS=1
printf 'Verified backup published: %s\n' "$ENCRYPTED"
```

`pg_dump` prompts for the database password and GPG prompts for the encryption
passphrase; never pass either with command-line options, environment variables,
or shell history. The plaintext dump, listing, and decryption check are created
under `/dev/shm` (temporary memory-backed storage), not persistent disk. The
encrypted archive and its checksum remain in the private backup directory.
The encrypted archive and checksum are first written as `.partial` files,
decrypted/listed and checksum-verified; they are renamed to final names only
after verification succeeds. No-clobber renames preserve existing backups, and
the success message is emitted only after both final files and the final
checksum are verified. On failure, the trap removes this run's partial files
and any final files it published, never a pre-existing archive.
`pg_restore --list` proves the archive can be read, not that every row is
present or a database restore will succeed.

The script's trap removes its named plaintext files and temporary directory on
normal exit, command failure, and catchable signals. A forced kill or system
failure can prevent a trap from running; `/dev/shm` is temporary storage but
does not replace checking for leftover files after an interruption. If cleanup
reports an error, inspect and remove only the named temporary paths.

## Frequency and retention

For a low-volume project, make a manual export at least weekly and immediately
before a database migration or other planned schema change. This is a
recommendation, not a recovery-point guarantee; between exports, recent changes
may not be recoverable.

Use the UTC timestamped filenames above. Set a locally controlled retention
period consistent with the project's data-handling obligations before keeping
multiple copies. A practical starting point is four weekly archives plus a
pre-change archive only until the change is verified. Archives can retain
personal data after an in-app deletion, so do not keep them indefinitely.
Keep only the most recent verified archive if no retention period has been
approved. Do not automatically upload archives to third-party storage.

## Recovery into a disposable local database

Never use this procedure against the live Supabase project. First use a
disposable local PostgreSQL or local Supabase database with compatible
PostgreSQL and extension versions. Confirm its endpoint is local
(`127.0.0.1`), not a hosted project. Keep the original archive unchanged.

Run recovery from a separate private script with `bash /path/to/script.sh`, not
by sourcing it. It verifies the encrypted archive checksum, decrypts only to
`/dev/shm`, and removes that named temporary file on exit. Set `ENCRYPTED` to
the chosen archive and use the matching `.sha256` file. Set
`LOCAL_PGPORT` and `LOCAL_PGUSER` for the local instance. The example creates
a new database; if it already exists, choose another fresh name rather than
dropping or overwriting it.

Before creating the database, the script connects over TCP to the literal
`127.0.0.1` address, displays the server address and PostgreSQL version, and
aborts unless the server reports a loopback address. It then requires the
operator to type the exact disposable database name and loopback port. A
connection failure, unexpected server address, or mismatched confirmation
aborts before database creation. Keep the host literal in the verification,
`createdb`, and restore commands; hosted database endpoints are not allowed.

```bash
#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
unset PGPASSWORD PGSSLMODE PGHOST PGPORT PGUSER PGDATABASE

PG_BIN='/usr/lib/postgresql/17/bin'
PG_PSQL="$PG_BIN/psql"
PG_RESTORE="$PG_BIN/pg_restore"
ENCRYPTED="$HOME/careerpilot-db-backups/careerpilot-db-YYYYMMDDTHHMMSSZ.dump.gpg"
CHECKSUM="$ENCRYPTED.sha256"
LOCAL_PGPORT='5432'
LOCAL_PGUSER='replace-with-local-database-user'
RESTORE_DB='careerpilot_restore_test'
BACKUP_DIR="$(dirname "$ENCRYPTED")"

SERVER_INFO="$("$PG_PSQL" \
  --host=127.0.0.1 \
  --port="$LOCAL_PGPORT" \
  --username="$LOCAL_PGUSER" \
  --dbname=postgres \
  --tuples-only \
  --no-align \
  --field-separator='|' \
  --set=ON_ERROR_STOP=1 \
  --password \
  --command="SELECT CASE
    WHEN inet_server_addr() IS NOT NULL
      AND inet_server_addr() <<= inet '127.0.0.0/8'
      THEN 'loopback'
    ELSE 'unexpected'
  END,
  coalesce(inet_server_addr()::text, 'NULL'),
  version();")"
IFS='|' read -r SERVER_SCOPE SERVER_ADDRESS SERVER_VERSION <<< "$SERVER_INFO"
printf 'Connected server address: %s\nPostgreSQL server: %s\n' "$SERVER_ADDRESS" "$SERVER_VERSION"
if [ "$SERVER_SCOPE" != 'loopback' ] || [ "$SERVER_ADDRESS" = 'NULL' ]; then
  printf 'Refusing restore: PostgreSQL did not confirm a loopback server address.\n' >&2
  exit 1
fi

CONFIRMATION="RESTORE $RESTORE_DB ON 127.0.0.1:$LOCAL_PGPORT"
read -r -p "Type '$CONFIRMATION' to confirm this disposable local target: " RESPONSE
if [ "$RESPONSE" != "$CONFIRMATION" ]; then
  printf 'Confirmation did not match; no database was created.\n' >&2
  exit 1
fi

TMP_DIR=''
RESTORE_DUMP=''
cleanup() {
  status=$?
  trap - EXIT
  if [ -n "$TMP_DIR" ]; then
    if [ -n "$RESTORE_DUMP" ]; then
      rm -f -- "$RESTORE_DUMP" || printf 'Could not remove temporary restore file: %s\n' "$RESTORE_DUMP" >&2
    fi
    rmdir -- "$TMP_DIR" || printf 'Could not remove temporary directory: %s\n' "$TMP_DIR" >&2
  fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

(
  cd "$BACKUP_DIR"
  sha256sum --check "$(basename "$CHECKSUM")"
)
TMP_DIR="$(mktemp -d /dev/shm/careerpilot-restore.XXXXXX)"
RESTORE_DUMP="$TMP_DIR/restore.dump"
gpg --decrypt --output "$RESTORE_DUMP" "$ENCRYPTED"
"$PG_RESTORE" --list "$RESTORE_DUMP" > /dev/null

"$PG_BIN/createdb" \
  --host=127.0.0.1 \
  --port="$LOCAL_PGPORT" \
  --username="$LOCAL_PGUSER" \
  --maintenance-db=postgres \
  --password \
  "$RESTORE_DB"

"$PG_RESTORE" \
  --host=127.0.0.1 \
  --port="$LOCAL_PGPORT" \
  --username="$LOCAL_PGUSER" \
  --dbname="$RESTORE_DB" \
  --password \
  --no-owner \
  --no-acl \
  --exit-on-error \
  --single-transaction \
  "$RESTORE_DUMP"
```

GPG and PostgreSQL prompt interactively; never put the GPG passphrase or local
database password in commands, environment variables, or shell history. The
destination is explicitly `127.0.0.1`; do not change it to a hosted project.
Do not add `--clean`: restore only into a newly created disposable database.
If the restore fails because Supabase-specific schemas, roles, or extensions
are absent, stop and prepare a compatible local Supabase environment; do not
try the live project as a workaround.

After a successful restore, verify expected tables, functions, and non-sensitive
row counts locally against the current definitions in `supabase/`. Do not print,
copy, or attach actual user rows. A successful local restore is evidence about
that archive and local target only; it is not a live-project restore test.

Supabase's [logical backup and restore guide](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
describes additional project configuration and managed-schema considerations.

## Recovery checklist

- [ ] Confirm the incident, affected project, desired recovery point, and
      authority to handle the data.
- [ ] Select the correct local archive; verify its timestamp, checksum, and
      `pg_restore --list` output.
- [ ] Confirm a compatible disposable local target on `127.0.0.1`; never use a
      live project connection string.
- [ ] Restore into a newly created local database and check for errors.
- [ ] Validate expected schema objects and non-sensitive counts locally.
- [ ] Identify separately required Auth configuration/users, Storage object
      bytes, extensions, and Supabase project settings; this procedure does
      not recover them.
- [ ] Record what was restored, what was not, and any observed recovery gaps.
      Do not claim a recovery time or data-loss guarantee until measured.
- [ ] Keep or retire the archive according to the approved retention policy.

## Tooling requirements

The commands above assume the PostgreSQL 17 client tools (`pg_dump`,
`pg_restore`, `psql`, `createdb`) and GnuPG are installed. Keep the client
major version aligned with the database server, and verify the installed tool
versions on the machine performing the export or restore. Archive listing and
checksum verification alone do not prove restore success; rehearse recovery
against a disposable local database when recovery requirements change.
