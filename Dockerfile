# VitalEdge Medical backend — plain Node, no framework, no dependencies.
FROM node:20-alpine

WORKDIR /app

# Copy package.json first so Docker can cache the (empty) install step
COPY package.json ./
RUN npm install --omit=dev

# Copy the rest of the backend code
COPY . .

# Fly.io's internal port — server.js already reads process.env.PORT,
# so this just needs to match what fly.toml tells Fly to expect.
EXPOSE 4000

CMD ["node", "server.js"]