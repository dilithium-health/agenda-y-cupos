# Demo pública. En un computador basta con: npm install && npm start
FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY web ./web
COPY datos ./datos
# La base vive dentro del contenedor: al reiniciar se carga de nuevo desde el paquete.
ENV HOST=0.0.0.0 BASE=/tmp/cupos.db VOLVER_AL_INICIO=30
# Sin permisos de administrador: el programa no puede modificar ni su propio código.
USER node
CMD ["node", "--import", "tsx", "src/server.ts"]
