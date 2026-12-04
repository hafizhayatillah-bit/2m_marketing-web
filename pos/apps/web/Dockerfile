# Build dari root repo: docker build -f apps/web/Dockerfile .
FROM node:26-slim AS deps
WORKDIR /app
COPY package.json ./
COPY apps/web/package.json apps/web/package.json
RUN npm install --workspace apps/web --include-workspace-root=false --no-audit --no-fund

FROM deps AS build
# Alamat API ikut dipanggang saat build (rewrites Next.js). Bawaan = nama service di Render
# (jaringan privat, PORT API=4000); docker-compose menimpanya lewat build args.
ARG API_INTERNAL_URL=http://2m-pos-api:4000
ENV API_INTERNAL_URL=$API_INTERNAL_URL
ENV NEXT_TELEMETRY_DISABLED=1
COPY apps/web apps/web
WORKDIR /app/apps/web
RUN npm run build

FROM node:26-slim AS runner
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /app/apps/web/public ./apps/web/public
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
