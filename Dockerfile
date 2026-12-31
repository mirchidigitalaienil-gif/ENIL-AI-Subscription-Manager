FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4173
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server.mjs store.mjs db.mjs db-worker.mjs migrate-sqlite.mjs report.mjs workbook.mjs ./
COPY public ./public
USER node
EXPOSE 4173
CMD ["node", "server.mjs"]
