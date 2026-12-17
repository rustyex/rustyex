#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("http error: {0}")]
    Http(#[from] reqwest::Error),
    #[error("webex api returned {status}: {message}")]
    Api {
        status: u16,
        message: String,
        tracking_id: Option<String>,
    },
    #[error("unauthorized, the access token is missing, invalid or expired")]
    Unauthorized,
    #[error("rate limited, retry after {retry_after_secs} s")]
    RateLimited { retry_after_secs: u64 },
    #[error("websocket error: {0}")]
    WebSocket(String),
    #[error("json error: {0}")]
    Json(#[from] serde_json::Error),
}

pub type Result<T> = std::result::Result<T, Error>;
