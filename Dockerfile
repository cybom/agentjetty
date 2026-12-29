FROM node:24-bookworm-slim
WORKDIR /opt/agentjetty
ENV NODE_ENV=production JETTY_CONTAINER=1 JETTY_HOME=/data
RUN mkdir /data && chown node:node /data
COPY package.json LICENSE ./
COPY bin/ ./bin/
COPY src/ ./src/
COPY docs/ ./docs/
COPY examples/ ./examples/
USER node
VOLUME /data
EXPOSE 4389
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:4389/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["node","bin/agentjetty.ts"]
CMD ["serve"]
