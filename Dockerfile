# Build de l'API NestJS pour le déploiement Docker/Render.
FROM node:22 AS build
WORKDIR /app
COPY package.json ./
RUN npm ci
COPY . .
RUN npm run build -w @ecoforce/api

# Lancement en production : node dist/main.js
FROM node:22
WORKDIR /app
COPY --from=build /app /app
EXPOSE 3001
CMD ["node", "apps/api/dist/main.js"]
