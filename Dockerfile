# Stufe 1: Oberfläche bauen und Tests ausführen
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY shared shared
COPY server server
COPY client client
COPY test test
RUN npm test && npm run build

# Stufe 2: nur das Nötige zum Laufen
FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends fonts-noto-color-emoji fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY shared shared
COPY server server
COPY --from=build /app/client/dist client/dist
ARG VERSION=local
ENV VERSION=$VERSION
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=4s --start-period=20s CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server/index.mjs"]
