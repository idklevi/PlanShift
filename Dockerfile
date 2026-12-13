FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY . .
RUN test -f package.json && test -f package-lock.json
RUN npm ci --legacy-peer-deps
RUN npm run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0
COPY --from=build /app/package*.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server
COPY --from=build /app/worker ./worker
EXPOSE 3000
CMD ["node", "server/demo-server.mjs"]
