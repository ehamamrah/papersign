use std::net::SocketAddr;

use axum::{
    extract::{ConnectInfo, FromRequestParts},
    http::{HeaderMap, header, request::Parts},
};

/// Who is calling: IP address (as seen by the edge proxy) and user agent.
#[derive(Debug, Clone, Default)]
pub struct ClientInfo {
    pub ip: Option<String>,
    pub user_agent: Option<String>,
}

const MAX_UA: usize = 255;

pub fn client_ip(headers: &HeaderMap, peer: Option<SocketAddr>) -> Option<String> {
    let header_str = |name: &str| {
        headers
            .get(name)
            .and_then(|v| v.to_str().ok())
            .map(str::trim)
            .filter(|v| !v.is_empty())
    };
    // The nginx proxy sets X-Real-IP to the connecting address and appends it to
    // X-Forwarded-For, so the right-most entry is the one it saw (left-most
    // entries are client-supplied and can be spoofed).
    header_str("x-real-ip")
        .map(str::to_string)
        .or_else(|| {
            header_str("x-forwarded-for")
                .and_then(|v| v.rsplit(',').map(str::trim).find(|s| !s.is_empty()))
                .map(str::to_string)
        })
        .or_else(|| peer.map(|p| p.ip().to_string()))
        .map(|ip| ip.chars().take(64).collect())
}

impl<S: Send + Sync> FromRequestParts<S> for ClientInfo {
    type Rejection = std::convert::Infallible;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        let peer = parts
            .extensions
            .get::<ConnectInfo<SocketAddr>>()
            .map(|c| c.0);
        let user_agent = parts
            .headers
            .get(header::USER_AGENT)
            .and_then(|v| v.to_str().ok())
            .map(|ua| ua.chars().take(MAX_UA).collect::<String>())
            .filter(|ua| !ua.is_empty());
        Ok(Self {
            ip: client_ip(&parts.headers, peer),
            user_agent,
        })
    }
}
