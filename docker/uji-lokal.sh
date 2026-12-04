#!/usr/bin/env bash
# Uji lokal WP-03 (plan.md langkah 12-13). Semua data dan password di sini hanya untuk uji, bukan produksi.
#   wp03-db     : Postgres 17 tiruan Supabase (role "supa" non-superuser = "postgres" di Supabase), port 55433
#   wp03-app    : image 2m-all (Caddy + FastAPI + NestJS), port 18080  (= 2msembako.id)
#                 dijalankan tanpa CAP_SETPCAP, sama seperti container di Render
#   wp03-posweb : static site POS tiruan, port 13000 (/api/* -> wp03-app /pos-api/*)
#   wp03-api    : alias "api" untuk web POS versi lama (next start, image pos-web:latest), port 13001, pembanding tampilan
# Jalankan dari root repo:  bash docker/uji-lokal.sh      Bersihkan:  bash docker/uji-lokal.sh hapus
set -euo pipefail
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")/.."

NET=wp03
ALL="wp03-db wp03-app wp03-posweb wp03-api wp03-posweb-lama"
docker rm -f $ALL >/dev/null 2>&1 || true
if [[ "${1:-}" == "hapus" ]]; then docker network rm $NET >/dev/null 2>&1 || true; echo "Dibersihkan."; exit 0; fi
docker network create $NET >/dev/null 2>&1 || true

echo "== 1. Build image"
docker build -q -t 2m-all .
(cd pos && docker build -q -f apps/web/Dockerfile -t pos-web-static .)

echo "== 2. Postgres tiruan Supabase"
docker run -d --name wp03-db --network $NET -e POSTGRES_PASSWORD=root -p 55433:5432 postgres:17-alpine >/dev/null
until docker exec wp03-db pg_isready -U postgres -h localhost >/dev/null 2>&1; do sleep 1; done
sleep 2
docker exec wp03-db psql -q -U postgres -v ON_ERROR_STOP=1 \
  -c "create role supa login password 'supa' createrole createdb" \
  -c "create database app owner supa" \
  -c "create role anon nologin"

echo "== 3. Keadaan awal seperti produksi: tabel website milik supa, schema pos kosong"
docker run --rm --network $NET --entrypoint /opt/venv/bin/alembic -w /srv/web \
  -e DATABASE_URL=postgresql://supa:supa@wp03-db:5432/app -e DB_SSLMODE=disable 2m-all upgrade head
docker exec -e PGPASSWORD=supa wp03-db psql -q -h localhost -U supa -d app -v ON_ERROR_STOP=1 \
  -c "grant select on all tables in schema public to anon" \
  -c "insert into news (title, content, event_date, is_active) values ('Berita uji WP-03', 'Isi berita uji WP-03.', current_date, true)" \
  -c "create schema if not exists pos"

echo "== 4. SQL WP-03 (docs/sql/wp03-2-role-database.sql) dengan password uji"
sed -e 's/GANTI_PASSWORD_WEB_APP/UjiWebApp123/' -e 's/GANTI_PASSWORD_POS_APP/UjiPosApp123/' docs/sql/wp03-2-role-database.sql \
  | docker exec -i -e PGPASSWORD=supa wp03-db psql -q -h localhost -U supa -d app -v ON_ERROR_STOP=1

echo "== 5. Container 2m-all (web_app + pos_app)"
docker run -d --name wp03-app --cap-drop SETPCAP --network $NET -p 18080:10000 \
  -e DATABASE_URL=postgresql://web_app:UjiWebApp123@wp03-db:5432/app -e DB_SSLMODE=disable \
  -e ADMIN_USERNAME=admin -e ADMIN_PASSWORD=UjiAdmin12345 -e PAYMENT_PROVIDER=manual \
  -e "POS_DATABASE_URL=postgresql://pos_app:UjiPosApp123@wp03-db:5432/app?schema=pos&connection_limit=4" \
  -e POS_SEED_ADMIN_USERNAME=uji -e "POS_SEED_ADMIN_NAME=Superadmin Uji" -e POS_SEED_ADMIN_PASSWORD=UjiLokal12345 \
  -e POS_SEED_DEMO_USERS=false -e POS_PAYMENT_PROVIDER=manual -e POS_CORS_ORIGINS=http://localhost:13000 \
  2m-all >/dev/null

echo "== 6. Static site POS tiruan + pembanding versi lama"
docker run -d --name wp03-posweb --network $NET -p 13000:3000 \
  -e API_INTERNAL_URL=http://wp03-app:10000 -e API_BASE_PATH=/pos-api pos-web-static >/dev/null
docker run -d --name wp03-api --network $NET --network-alias api -e PORT=4000 \
  -e API_INTERNAL_URL=http://wp03-app:10000 -e API_BASE_PATH=/pos-api pos-web-static >/dev/null
if docker image inspect pos-web:latest >/dev/null 2>&1; then
  docker run -d --name wp03-posweb-lama --network $NET -p 13001:3000 pos-web:latest >/dev/null
fi

echo "== 7. Menunggu container siap"
for i in $(seq 1 90); do
  if curl -fs http://localhost:18080/health >/dev/null && curl -fs http://localhost:18080/pos-api/health >/dev/null; then
    echo "SIAP setelah ${i}x2 detik."; docker logs wp03-app 2>&1 | grep -E "entrypoint|Seed|migration|Applying" ; exit 0
  fi
  if [[ "$(docker inspect -f '{{.State.Running}}' wp03-app)" != "true" ]]; then break; fi
  sleep 2
done
echo "GAGAL. Log container:"; docker logs wp03-app 2>&1 | tail -40; exit 1
