# Web image: serves the already built and tested dist/ with Caddy.
# No Node stage: dist/ comes from the CI build job (or `npm run build` locally).
FROM caddy:2.11.9-alpine

COPY dist/ /srv/
COPY docker/Caddyfile /etc/caddy/Caddyfile
COPY docker/lactoledger-web.caddy /etc/caddy/lactoledger-web.caddy

RUN mkdir -p /data /config && chown -R 10001:10001 /data /config

USER 10001:10001
EXPOSE 80 443

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:2019/config/ || exit 1
