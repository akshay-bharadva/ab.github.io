# Backups

The free Supabase plan has no backups you can download, and a project left paused for a long time can be lost. Your tasks and notes live there now, so the **Encrypted database backup** workflow (`.github/workflows/backup.yml`) saves a copy every Sunday:

1. `pg_dump` of the `public`, `os` and `app` schemas: site content, messages, PersonalOS and settings.
2. A check that the dump can be read and contains the PersonalOS tables.
3. Encryption with [age](https://age-encryption.org) to **your public key**. Only your private key, which never leaves your hands, can decrypt it.
4. A push to a **separate private repository**, keeping the newest 12 (about three months).
5. A row in `app.backups`, so the admin shows "Backup 2 days ago" on Overview and Security. After 8 days without one the status turns amber.

The unencrypted dump only exists briefly on the GitHub runner and is deleted at the end of the step. The workflow refuses to push to a public repository or to this one. `npm run test:db` runs the same script against a test database on every deploy, then decrypts the newest file and restores it. That checks that encryption, the 12-file limit and a working restore (with row-level security still on) all hold.

**Drive files are not included** (this covers memory photos, whiteboard pictures and inventory photos and receipts, which are kept in Drive). The dump holds each file's name, folder and details, but not the file itself, which lives in Supabase Storage. Keep your own copy of anything irreplaceable (Drive → a file → Download) until file backups are added.

## Set it up (about ten minutes, once)

**1. Make a key pair on your computer.**
```sh
winget install FiloSottile.age     # or: brew install age / apt install age
age-keygen -o portfolio-backup-key.txt
```
It prints `Public key: age1…`; that's the part GitHub gets. Put **`portfolio-backup-key.txt` in your password manager** (it's the only way to read the backups), keep a second copy offline, and delete the loose file. Never commit it.

**2. Create a private repository for the backups**, for example `ab-backups`, with "Add a README" ticked so it isn't empty.

**3. Create a token that can only write to that repository.** GitHub → Settings → Developer settings → Fine-grained tokens → Generate:
- Repository access: *Only select repositories* → `ab-backups`
- Permissions: **Contents: Read and write** (Metadata: read is added automatically)
- Expiration: a year, with a calendar reminder to renew it

**4. Get the database connection string.** Supabase dashboard → **Connect** → **Session pooler**, then copy the URI and put your database password in it. Use the session pooler: GitHub's runners have no IPv6, and the direct connection on the free plan is IPv6-only. The transaction pooler (port 6543) doesn't work with `pg_dump`.

**5. Add them to this repository**: Settings → Secrets and variables → Actions.

| Name | Where | Value |
|---|---|---|
| `SUPABASE_DB_URL` | Secrets | the session pooler URI from step 4 |
| `BACKUP_REPO_TOKEN` | Secrets | the token from step 3 |
| `BACKUP_AGE_RECIPIENT` | Variables | `age1…` from step 1 (public, so it's a variable) |
| `BACKUP_REPO` | Variables | `akshay-bharadva/ab-backups` |

**6. Run it once.** Open Actions → *Encrypted database backup* → *Run workflow*. When it's green, the backup repo has `backups/db-….dump.age` and the admin's Security page shows the time. If a run fails, GitHub emails you.

## Restore

You need the private key from your password manager, and `age` plus PostgreSQL's `pg_restore` (any version at least as new as the server).

**Decrypt:**
```sh
age --decrypt --identity portfolio-backup-key.txt --output db.dump db-2026-12-13T034100Z.dump.age
pg_restore --list db.dump | grep "TABLE os"     # quick look at what's inside
```

**Into a new Supabase project** (the usual case, e.g. the old project was lost):
1. Create the project and run `supabase/migrations/*.sql` in order in the SQL editor. This creates the schemas, functions and policies.
2. Create your user (Authentication → Users), and expose the `os` schema (Settings → Data API).
3. Load the data only:
   ```sh
   pg_restore --data-only --no-owner -d "<session pooler URI>" db.dump
   ```
   Errors about duplicate `app.schema_version` rows are expected (the migrations already wrote them) and can be ignored.
4. Make yourself the owner again. User ids aren't in the backup, because Supabase keeps them in its own `auth` schema:
   ```sql
   delete from app.owner;
   insert into app.owner (id) select id from auth.users where email = 'you@example.com';
   ```
5. Sign in to `/admin`, enrol your authenticators again, and update the site's `NEXT_PUBLIC_SUPABASE_*` variables and the `SUPABASE_*` secrets to the new project.

**Just to look**, without Supabase: `docker run -d -e POSTGRES_PASSWORD=x -p 5433:5432 postgres:17`, then `pg_restore --no-owner -d postgres://postgres:x@localhost:5433/postgres db.dump` (errors about missing `auth` functions are expected there).

Do a test restore every few months, so the first real one isn't also the first try.
