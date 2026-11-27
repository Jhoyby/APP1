# Build API + Web pour un déploiement single-service (Render/Docker).
FROM node:22 AS build
WORKDIR /app
COPY package*.json ./
COPY apps/api/package*.json ./apps/api/
COPY apps/web/package*.json ./apps/web/
RUN npm ci
COPY . .
# VITE_API_URL vide => même origine en production (voir apps/web/src/api/client.ts)
ENV VITE_API_URL=
RUN npm run build
RUN npm prune --omit=dev

# Runtime production
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package*.json ./
COPY --from=build /app/apps/api/package*.json ./apps/api/
COPY --from=build /app/apps/web/package*.json ./apps/web/
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/web/dist ./apps/web/dist
EXPOSE 3001
CMD ["node", "apps/api/dist/main.js"]
