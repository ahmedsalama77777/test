FROM node:20-slim

# تثبيت شهادات الأمان ca-certificates وأداة git لحل مشكلة الاتصال بـ GitHub
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    git \
    && update-ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && git config --global url."https://github.com/".insteadOf "ssh://git@github.com/" \
    && git config --global url."https://".insteadOf "git://"

WORKDIR /app

COPY package*.json ./

RUN npm install --legacy-peer-deps --no-audit --no-fund

COPY . .

RUN mkdir -p /app/auth_info

EXPOSE 3000

CMD ["npm", "start"]
