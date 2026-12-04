FROM node:20-slim

# تثبيت git وتحويل بروتوكول SSH إلى HTTPS تلقائياً لحل مشكلة libsignal في Baileys
RUN apt-get update && apt-get install -y git && rm -rf /var/lib/apt/lists/* \
    && git config --global url."https://github.com/".insteadOf "ssh://git@github.com/" \
    && git config --global url."https://".insteadOf "git://"

WORKDIR /app

COPY package*.json ./

RUN npm install --legacy-peer-deps --no-audit --no-fund

COPY . .

RUN mkdir -p /app/auth_info

EXPOSE 3000

CMD ["npm", "start"]
