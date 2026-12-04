# Build dari root repo: docker build -f apps/api/Dockerfile .
FROM node:26-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS deps
COPY package.json ./
COPY apps/api/package.json apps/api/package.json
RUN npm install --workspace apps/api --include-workspace-root=false --no-audit --no-fund

FROM deps AS build
COPY apps/api apps/api
WORKDIR /app/apps/api
RUN DATABASE_URL=postgresql://x:x@localhost:5432/x npx prisma generate && npm run build

FROM base AS runner
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/api ./apps/api
WORKDIR /app/apps/api
EXPOSE 4000
# Migrasi yang belum jalan diterapkan (prisma/migrations), lalu seed (aman diulang,
# tidak menimpa data yang sudah diubah user), lalu API jalan. Tidak lagi db push.
CMD ["sh", "-c", "npx prisma migrate deploy && npx tsx prisma/seed.ts && node dist/main.js"]
