FROM node:24.19.0-alpine AS source
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .

FROM source AS test
CMD ["npm", "test"]

FROM source AS build
RUN npm run build

FROM nginx:1.28.3-alpine AS runtime
RUN apk add --no-cache openssl
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --chmod=755 nginx-local-tls.sh /docker-entrypoint.d/30-local-tls.sh
COPY --from=build /app/dist/portal-empresas/browser /usr/share/nginx/html
