# Move ENIL AI from SQLite to PostgreSQL on the server

Run on the server, in the new project folder. Do it in a quiet hour.
Stop at the first error.

## 1. Find how the app runs now

```bash
docker ps -a | grep -i enil
ps aux | grep -E '[n]ode .*server\.mjs'
```

Note how it is started (container, systemd, pm2 or by hand), which port and
address it uses, its settings (`APP_ORIGIN`, `SECURE_COOKIES`, `APP_TIMEZONE`,
`DB_PATH`), and where `enil.sqlite` is. The default is `data/enil.sqlite` in the
app folder. If it is inside a container, it is wherever `docker inspect` shows
the mount, or copy it out with `docker cp` after stopping the container.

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

Stop it the way you found it in step 1, then copy the database files together:

```bash
mkdir -m 700 -p ~/enil-backup
cp -a /path/to/data/enil.sqlite* ~/enil-backup/
```

## 5. Copy the data

The copy is made from a scratch copy of the backup, so the backup stays untouched.

```bash
rm -rf /tmp/enil-copy && cp -a ~/enil-backup /tmp/enil-copy && chmod -R a+rwX /tmp/enil-copy
docker compose run --rm --no-deps -v /tmp/enil-copy:/import web node migrate-sqlite.mjs /import/enil.sqlite
rm -rf /tmp/enil-copy
```

It prints the row count of every table and ends with `Copy complete.`
If it fails, nothing is written to PostgreSQL; start the old app again.

## 6. Start and check

```bash
docker compose up -d
docker compose ps
docker compose logs --tail=30 web
```

Sign in, check the subscriptions, users and teams, and open one invoice.

## Roll back

```bash
docker compose stop web
```

Start the old app again as before. Anything entered since step 4 is not in SQLite.

## Back up from now on

The old SQLite backup no longer covers new data. Schedule this:

```bash
docker compose exec -T db pg_dump -U enil -Fc enil > ~/enil-backup/enil-$(date +%F).dump
```
