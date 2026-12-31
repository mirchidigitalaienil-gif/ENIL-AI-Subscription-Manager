# Move ENIL AI from SQLite to PostgreSQL on the server

Run on the server, in the new project folder. Do it in a quiet hour.
Stop at the first error.

## 1. Check how the app runs now

It is not in Docker: it is a systemd user service, `enil-ai`, in
`~/enil-ai-app`, opened at `http://10.158.204.57:8086`. Confirm that and note its
settings:

```bash
systemctl --user cat enil-ai
systemctl --user status enil-ai --no-pager
```

Note `DB_PATH`, `APP_ORIGIN`, `SECURE_COOKIES` and `APP_TIMEZONE`. Without
`DB_PATH`, the database is `~/enil-ai-app/data/enil.sqlite`.

Compare the server's code with this project's `main` branch. A difference means
someone changed it on the server: bring that change over first.

```bash
cd ~/enil-ai-app && sha256sum server.mjs store.mjs report.mjs workbook.mjs public/*.mjs
```

Put the new code in a separate folder (for example `~/enil-ai-docker`) so the
old install stays usable.

## 2. Settings

```bash
cp .env.example .env && chmod 600 .env
sed -i "s/^DB_PASSWORD=.*/DB_PASSWORD=$(openssl rand -hex 24)/" .env
nano .env        # APP_BIND, APP_ORIGIN, SECURE_COOKIES to match step 1
```

## 3. Build and start only the database

```bash
docker compose build web
docker compose up -d --wait db
```

The old app is still running at this point.

## 4. Stop the old app and back up

Stop it, then copy the database files together (use your `DB_PATH` if set):

```bash
systemctl --user stop enil-ai
mkdir -m 700 -p ~/enil-backup
cp -a ~/enil-ai-app/data/enil.sqlite* ~/enil-backup/
```

## 5. Copy the data

The copy is made from a scratch copy of the backup, so the backup stays untouched.

```bash
rm -rf /tmp/enil-copy && cp -a ~/enil-backup /tmp/enil-copy && chmod -R a+rwX /tmp/enil-copy
docker compose run --rm --no-deps -v /tmp/enil-copy:/import web node migrate-sqlite.mjs /import/enil.sqlite
rm -rf /tmp/enil-copy
```

It prints the row count of every table and ends with `Copy complete.`
If it fails, nothing is written to PostgreSQL; run `systemctl --user start enil-ai`.

## 6. Start and check

```bash
docker compose up -d
docker compose ps
docker compose logs --tail=30 web
```

Sign in, check the subscriptions, users and teams, and open one invoice. When it
is right, stop the old service from starting at boot and taking the port back:

```bash
systemctl --user disable enil-ai
```

## Roll back

```bash
docker compose stop web
systemctl --user enable --now enil-ai
```

Anything entered since step 4 is not in SQLite.

## Back up from now on

The old SQLite backup no longer covers new data. Schedule this:

```bash
docker compose exec -T db pg_dump -U enil -Fc enil > ~/enil-backup/enil-$(date +%F).dump
```

The server's nightly script `~/apps/backup-all` does not include this app. Add
it there, or run the command above from cron.
