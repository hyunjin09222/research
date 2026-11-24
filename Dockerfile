# ut — 운영 이미지. public/ 정적 파일을 Node 로 3000 포트에서 내보낸다(외부 패키지 없음).
# 데이터가 필요하면 /data 를 쓴다(운영 compose 가 /mnt/nvme/prod/ut-data 를 붙인다).
FROM node:24-alpine
ENV TZ=Asia/Seoul NODE_ENV=production DATA_DIR=/data
WORKDIR /app
COPY package.json ./
COPY server/ server/
COPY public/ public/
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=4s --start-period=5s CMD wget -q -O /dev/null http://127.0.0.1:3000/healthz || exit 1
CMD ["node", "server/index.js"]
