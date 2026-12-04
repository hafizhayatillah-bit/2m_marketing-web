#!/usr/bin/env bash
# Entrypoint container 2m-sembako-api (lihat Dockerfile root dan plan.md WP-03).
# Jalan sebagai root HANYA untuk membagi env dan menurunkan hak akses; tiap proses jalan sebagai user sendiri:
#   web   : FastAPI (website)  127.0.0.1:8001  env = semua env KECUALI yang berawalan POS_
#   pos   : NestJS (API POS)   127.0.0.1:4000  env = hanya POS_* (awalan dibuang: POS_DATABASE_URL -> DATABASE_URL)
#   caddy : proxy              :$PORT          env = hanya PORT
# Kalau salah satu proses berhenti, container ikut berhenti supaya Render me-restart-nya (tidak setengah hidup).
set -euo pipefail

log() { echo "[entrypoint] $*"; }

: "${PORT:=10000}"
BASE_PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"

# 1. Bagi env. Nilai disimpan di array (tidak diekspor), lalu tiap proses diberi env bersih lewat subshell,
#    bukan lewat argumen perintah (argumen bisa dibaca semua user di /proc/<pid>/cmdline).
WEB_ENV=()
POS_ENV=()
while IFS= read -r name; do
  case "$name" in
    POS_*) POS_ENV+=("${name#POS_}=${!name}") ;;
    BASH_*|SHLVL|_|OLDPWD|PWD|HOSTNAME) ;;
    *) WEB_ENV+=("$name=${!name}") ;;
  esac
done < <(compgen -e)

if [[ ${#POS_ENV[@]} -eq 0 ]]; then
  log "PERINGATAN: tidak ada env POS_*; API POS kemungkinan gagal start."
fi

# Membuang bounding set capability butuh CAP_SETPCAP. Render tidak memberikannya ke container
# ("setpriv: apply bounding set: Operation not permitted"), jadi dipakai hanya kalau diizinkan.
# Tanpa itu tetap aman: setelah pindah ke user non-root semua capability efektif hilang, dan
# --no-new-privs mencegah naik hak lewat program setuid.
DROP_BOUNDING=()
if setpriv --bounding-set=-all -- true 2>/dev/null; then
  DROP_BOUNDING=(--bounding-set=-all)
else
  log "Info: bounding set capability tidak bisa dibuang di lingkungan ini (tanpa CAP_SETPCAP); dilewati."
fi

clear_env() {
  local n
  while IFS= read -r n; do unset "$n" 2>/dev/null || true; done < <(compgen -e)
}

# as_web/as_pos/as_caddy <perintah...>: jalankan perintah sebagai user itu dengan env miliknya saja.
# Fungsi ini MENGGANTI proses shell yang memanggilnya (exec), jadi selalu panggil di proses terpisah:
#   ( as_web perintah )   -> tunggu sampai selesai
#   as_web perintah &     -> latar belakang; $! = PID proses itu sendiri, jadi sinyal stop sampai langsung
#                            dan tidak ada proses bash root pembungkus yang tersisa.
as_web() {
  clear_env
  local kv; for kv in "${WEB_ENV[@]}"; do export "$kv"; done
  export PATH="/opt/venv/bin:$BASE_PATH" HOME=/srv/web PYTHONUNBUFFERED=1
  cd /srv/web
  exec setpriv --reuid=web --regid=web --init-groups --no-new-privs "${DROP_BOUNDING[@]}" -- "$@"
}

as_pos() {
  local node_env="${POS_NODE_ENV:-production}"
  clear_env
  local kv; for kv in "${POS_ENV[@]}"; do export "$kv"; done
  export PATH="/srv/pos/node_modules/.bin:$BASE_PATH" HOME=/srv/pos
  export NODE_ENV="$node_env" PORT=4000 HOST=127.0.0.1
  cd /srv/pos/apps/api
  exec setpriv --reuid=pos --regid=pos --init-groups --no-new-privs "${DROP_BOUNDING[@]}" -- "$@"
}

as_caddy() {
  local port="$PORT"
  clear_env
  export PATH="$BASE_PATH" PORT="$port" HOME=/tmp XDG_DATA_HOME=/tmp/caddy XDG_CONFIG_HOME=/tmp/caddy
  exec setpriv --reuid=caddy --regid=caddy --init-groups --no-new-privs "${DROP_BOUNDING[@]}" -- "$@"
}

# 2. Migrasi sebelum start. Gagal = container berhenti, Render mempertahankan deploy lama.
log "Migrasi website (alembic upgrade head)..."
( as_web alembic upgrade head )
log "Migrasi POS (prisma migrate deploy) + seed..."
( as_pos prisma migrate deploy )
( as_pos tsx prisma/seed.ts )

# 3. Jalankan ketiga proses.
PIDS=()
stop_all() {
  trap - TERM INT
  log "Menghentikan semua proses..."
  kill -TERM "${PIDS[@]}" 2>/dev/null || true
  wait || true
}
trap 'stop_all; exit 0' TERM INT

# --no-proxy-headers: perilaku sama seperti sebelum ada Caddy (header X-Forwarded-* tidak dipakai uvicorn;
# rate limit FastAPI membaca X-Forwarded-For sendiri, lihat app/rate_limit.py).
as_web uvicorn app.main:app --host 127.0.0.1 --port 8001 --no-proxy-headers &
PIDS+=($!)
as_pos node dist/main.js &
PIDS+=($!)

# Caddy baru dijalankan setelah FastAPI dan NestJS menerima koneksi. Kalau Caddy duluan, cek port dari
# Render saat container menyala mendapat 502 ("dial tcp 127.0.0.1:8001: connect: connection refused").
# hidup <pid>: proses masih jalan (bukan zombie yang sudah keluar tapi belum di-wait).
hidup() { [[ -r /proc/$1/stat ]] && [[ "$(cut -d' ' -f3 "/proc/$1/stat" 2>/dev/null)" != Z ]]; }
tunggu_siap() {
  local nama="$1" port="$2" pid="$3" batas=240 i   # 240 x 0,5 detik = 2 menit
  for ((i = 1; i <= batas; i++)); do
    if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
      log "$nama siap di 127.0.0.1:$port (${i}x0,5 detik)."
      return 0
    fi
    if ! hidup "$pid"; then
      log "GAGAL: $nama berhenti sebelum siap."
      return 1
    fi
    sleep 0.5
  done
  log "GAGAL: $nama belum siap setelah 2 menit."
  return 1
}
if ! tunggu_siap FastAPI 8001 "${PIDS[0]}" || ! tunggu_siap NestJS 4000 "${PIDS[1]}"; then
  stop_all
  exit 1
fi

as_caddy caddy run --config /etc/caddy/Caddyfile --adapter caddyfile &
PIDS+=($!)
log "Berjalan: FastAPI pid ${PIDS[0]}, NestJS pid ${PIDS[1]}, Caddy pid ${PIDS[2]} (port $PORT)."

# 4. Satu proses berhenti -> hentikan semua dan keluar dengan kode gagal.
set +e
wait -n "${PIDS[@]}"
code=$?
log "Salah satu proses berhenti (kode $code). Container dihentikan supaya Render me-restart."
stop_all
exit $(( code == 0 ? 1 : code ))
