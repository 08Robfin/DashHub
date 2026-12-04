# Build from the repository root: docker build -f market/Dockerfile .
# The landing page embeds the real Hub and editor, built from web/ and market/demo in the first stage.

FROM node:24-slim AS base
RUN npm install -g pnpm@10.11.0
WORKDIR /src

FROM base AS demo
COPY web/package.json web/pnpm-lock.yaml web/
RUN cd web && pnpm install --frozen-lockfile
COPY web web
COPY market/demo market/demo
COPY plugins plugins
COPY promo/capture promo/capture
RUN cd web && pnpm site

FROM base AS deps
COPY market/package.json market/pnpm-lock.yaml market/
RUN cd market && pnpm install --frozen-lockfile --prod

FROM base AS build
COPY market/package.json market/pnpm-lock.yaml market/
RUN cd market && pnpm install --frozen-lockfile
COPY market market
COPY --from=demo /src/market/demo/dist/assets market/public/demo/assets
COPY --from=demo /src/market/demo/dist/media market/public/demo/media
COPY --from=demo /src/market/demo/dist/hub.html /src/market/demo/dist/editor.html market/public/demo/
RUN cd market && pnpm build

FROM node:24-slim
ENV NODE_ENV=production PORT=3000
WORKDIR /app
COPY --from=deps /src/market/node_modules node_modules
COPY --from=build /src/market/package.json ./
COPY --from=build /src/market/build build
COPY --from=build /src/market/drizzle drizzle
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/robots.txt').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node_modules/.bin/react-router-serve", "build/server/index.js"]
