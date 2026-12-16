# Imagen de producción de Alfolí (Next.js 15 + Prisma). Contexto: raíz del repo.
# La versión de Node sale de .nvmrc; Docker no puede leerla para el FROM:
#   docker build --build-arg NODE_VERSION="$(cat .nvmrc)" .
# CI lo hace así y construye para linux/arm64.
# La base sale de la copia de la imagen oficial de Node en Amazon ECR Public,
# para no depender del límite de descargas de Docker Hub. Tampoco lleva línea
# `syntax`, que bajaría el intérprete del Dockerfile de Docker Hub.
#
# Al arrancar, docker-entrypoint.sh aplica las migraciones con DATABASE_URL
# (rol dueño) y luego inicia el servidor, que usa DATABASE_URL_APP.
ARG NODE_VERSION=22
FROM public.ecr.aws/docker/library/node:${NODE_VERSION}-bookworm-slim AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    NEXT_TELEMETRY_DISABLED=1 \
    CHECKPOINT_DISABLE=1
RUN corepack enable && corepack prepare pnpm@10.7.1 --activate
# Prisma necesita openssl; el chequeo de salud y Coolify, ca-certificates.
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS build
COPY pnpm-lock.yaml package.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
# postinstall corre prisma generate; no necesita base de datos.
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

# La imagen final conserva las dependencias de desarrollo porque el CLI de
# Prisma (migraciones al arrancar) es una de ellas.
FROM base AS runner
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    TZ=America/Bogota
COPY --from=build --chown=node:node /app /app
USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

ENTRYPOINT ["sh", "scripts/docker-entrypoint.sh"]
CMD ["node_modules/.bin/next", "start"]
