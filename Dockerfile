FROM nginxinc/nginx-unprivileged:1.30.6-alpine3.24
COPY --chown=101:101 . /usr/share/nginx/html
COPY --chown=101:101 deploy/nginx.conf /etc/nginx/conf.d/default.conf
