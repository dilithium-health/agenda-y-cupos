# Demo pública. En un computador basta con: npm install && npm start
FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY web ./web
COPY datos ./datos
# La base vive dentro del contenedor: al reiniciar se carga de nuevo desde el paquete.
ENV HOST=0.0.0.0 BASE=/tmp/cupos.db VOLVER_AL_INICIO=30
CMD ["npm", "start"]
