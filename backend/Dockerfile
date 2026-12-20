# syntax=docker/dockerfile:1

# ---- build -----------------------------------------------------------------
FROM rust:1.100-slim-bookworm AS build
WORKDIR /app

# Build dependencies first so they are cached until Cargo.toml/Cargo.lock change.
COPY Cargo.toml Cargo.lock ./
RUN mkdir src && echo 'fn main() {}' > src/main.rs \
    && cargo build --release --locked \
    && rm -rf src target/release/deps/papersign_backend* target/release/papersign-backend* \
       target/release/.fingerprint/papersign-backend-*

# Migrations and fonts are embedded into the binary at compile time.
COPY migrations ./migrations
COPY fonts ./fonts
COPY src ./src
RUN touch src/main.rs && cargo build --release --locked && strip target/release/papersign-backend

# ---- runtime ---------------------------------------------------------------
FROM debian:bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates tzdata \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --home-dir /nonexistent --shell /usr/sbin/nologin papersign \
    && mkdir -p /data && chown papersign:papersign /data

COPY --from=build /app/target/release/papersign-backend /usr/local/bin/papersign-backend

ENV BIND_ADDR=0.0.0.0:8000 \
    STORAGE_DIR=/data \
    RUST_LOG=info \
    RUST_LOG_FORMAT=json
USER papersign
VOLUME ["/data"]
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
    CMD ["papersign-backend", "healthcheck"]
CMD ["papersign-backend"]
