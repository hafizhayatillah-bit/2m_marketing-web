# Build dari root POS: docker build -f apps/web/Dockerfile .
# Untuk docker-compose / uji lokal. Di Render web POS adalah static site (render.yaml root), bukan image ini.
# Hasil: ekspor statis Next.js (out/) disajikan Caddy; /api/* diteruskan ke API (lihat apps/web/Caddyfile).
FROM node:26-slim AS build
WORKDIR /app
COPY package.json ./
COPY apps/web/package.json apps/web/package.json
RUN npm install --workspace apps/web --include-workspace-root=false --no-audit --no-fund
ENV NEXT_TELEMETRY_DISABLED=1
COPY apps/web apps/web
WORKDIR /app/apps/web
RUN npm run build

FROM caddy:2 AS runner
ENV PORT=3000 API_INTERNAL_URL=http://api:4000
COPY apps/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/web/out /srv
EXPOSE 3000
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
