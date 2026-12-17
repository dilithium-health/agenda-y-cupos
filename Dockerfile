# Demo pública. En un computador basta con: npm install && npm start
# Imagen fija por su huella: la misma que se probó, sin sorpresas en la próxima publicación. Es node:22-slim del 17-12-2026.
FROM node:22-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY web ./web
COPY datos ./datos
# La base vive dentro del contenedor: al reiniciar se carga de nuevo desde el paquete.
# CABECERA_IP: el proxy de Railway escribe siempre X-Real-IP con la dirección de quien visita, así que los topes pueden confiar en ella.
ENV HOST=0.0.0.0 BASE=/tmp/cupos.db VOLVER_AL_INICIO=30 CABECERA_IP=x-real-ip
# Sin permisos de administrador: el programa no puede modificar ni su propio código.
USER node
CMD ["node", "--import", "tsx", "src/server.ts"]
