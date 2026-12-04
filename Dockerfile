# Satu container untuk service Render "2m-sembako-api" (plan.md: keputusan #6 dan #11, WP-03):
#   Caddy di :$PORT (satu-satunya port terbuka)
#     /pos-api/*  -> NestJS API POS  127.0.0.1:4000 (user Linux "pos", hanya env POS_*)
#     selain itu  -> FastAPI website 127.0.0.1:8001 (user Linux "web", tanpa env POS_*)
# Bagian depan POS (pos/apps/web) TIDAK di sini: itu static site Render "2m-pos-web".
# Build lokal: docker build -t 2m-all .

ARG NODE_IMAGE=node:26-slim
ARG PYTHON_IMAGE=python:3.13-slim
ARG CADDY_IMAGE=caddy:2

# ---- API POS: sama seperti pos/apps/api/Dockerfile ----
FROM ${NODE_IMAGE} AS pos-build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY pos/package.json ./
COPY pos/apps/api/package.json apps/api/package.json
RUN npm install --workspace apps/api --include-workspace-root=false --no-audit --no-fund
COPY pos/apps/api apps/api
WORKDIR /app/apps/api
RUN DATABASE_URL=postgresql://x:x@localhost:5432/x npx prisma generate && npm run build

# ---- Dependensi Python website ----
FROM ${PYTHON_IMAGE} AS py-deps
RUN python -m venv /opt/venv
COPY requirements.txt /tmp/requirements.txt
RUN /opt/venv/bin/pip install --no-cache-dir -r /tmp/requirements.txt

FROM ${CADDY_IMAGE} AS caddy-bin
FROM ${NODE_IMAGE} AS node-bin

# ---- Image akhir ----
FROM ${PYTHON_IMAGE}
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates libstdc++6 libatomic1 \
 && rm -rf /var/lib/apt/lists/* \
 && groupadd --system web && useradd --system --gid web --home-dir /srv/web --shell /usr/sbin/nologin web \
 && groupadd --system pos && useradd --system --gid pos --home-dir /srv/pos --shell /usr/sbin/nologin pos \
 && groupadd --system caddy && useradd --system --gid caddy --home-dir /nonexistent --shell /usr/sbin/nologin caddy

COPY --from=node-bin /usr/local/bin/node /usr/local/bin/node
COPY --from=caddy-bin /usr/bin/caddy /usr/bin/caddy
COPY --from=py-deps /opt/venv /opt/venv

# Website (FastAPI). Hanya user "web" yang bisa membaca (folder 750).
COPY --chown=web:web requirements.txt alembic.ini *.html /srv/web/
COPY --chown=web:web app /srv/web/app
COPY --chown=web:web assets /srv/web/assets
COPY --chown=web:web partials /srv/web/partials
COPY --chown=web:web migrations /srv/web/migrations
# Kiosk dan admin toko lama: TIDAK disajikan lagi sejak WP-14 (dinonaktifkan di app/main.py).
# Salinan dist dibiarkan (keputusan user 5 Des); boleh dikeluarkan nanti bersama penghapusan foldernya.
COPY --chown=web:web kiosk-web/dist /srv/web/kiosk-web/dist
COPY --chown=web:web admin-pos-web/dist /srv/web/admin-pos-web/dist

# API POS (NestJS). Hanya user "pos" yang bisa membaca (folder 750).
COPY --from=pos-build --chown=pos:pos /app/node_modules /srv/pos/node_modules
COPY --from=pos-build --chown=pos:pos /app/apps/api /srv/pos/apps/api

COPY docker/Caddyfile /etc/caddy/Caddyfile
COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod 750 /srv/web /srv/pos && chmod 755 /usr/local/bin/entrypoint.sh && chmod 644 /etc/caddy/Caddyfile \
 && node --version && caddy version && /opt/venv/bin/python --version

# Render mengisi PORT (bawaan 10000). Entrypoint jalan sebagai root lalu menurunkan hak akses per proses.
ENV PORT=10000
EXPOSE 10000
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
