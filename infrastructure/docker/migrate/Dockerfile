FROM node:22-alpine
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages ./packages
COPY backend/core-service ./backend/core-service
COPY backend/payment-service ./backend/payment-service
COPY backend/notification-service ./backend/notification-service

RUN npm ci --workspaces --include-workspace-root
RUN npm --workspace=@cinema/shared-types run build && \
    npm --workspace=@cinema/shared-utils run build && \
    npm --workspace=@cinema/api-contracts run build

CMD ["sh", "-c", "\
  DB_SCHEMA=core npm --workspace=@cinema/core-service run db:migrate:latest && \
  DB_SCHEMA=core npm --workspace=@cinema/core-service run db:seed:run && \
  DB_SCHEMA=core npm --workspace=@cinema/core-service run db:seed:demo && \
  DB_SCHEMA=payment npm --workspace=@cinema/payment-service run db:migrate:latest && \
  DB_SCHEMA=notification npm --workspace=@cinema/notification-service run db:migrate:latest && \
  DB_SCHEMA=notification npm --workspace=@cinema/notification-service run db:seed:run \
"]
