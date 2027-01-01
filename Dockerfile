# Cloud Run image for the public Haneda Flights server (server.mjs).
# The server only uses Node built-ins, so no npm install is needed.
FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY . .
USER node
CMD ["node", "server.mjs"]
