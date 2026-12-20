FROM nginx:1.31-alpine
ENV NGINX_RESOLVER=127.0.0.11 \
    BACKEND_UPSTREAM=http://backend:8000 \
    FRONTEND_UPSTREAM=http://frontend:3000
RUN rm /etc/nginx/conf.d/default.conf
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
EXPOSE 80
