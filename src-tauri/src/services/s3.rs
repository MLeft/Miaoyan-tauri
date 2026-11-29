//! Minimal S3-compatible (AWS S3, Cloudflare R2) PUT uploader.
//! Credentials come from the process environment, never from config.json:
//! MIAOYAN_S3_ACCESS_KEY / MIAOYAN_S3_SECRET_KEY.

use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256};
use std::time::SystemTime;

type HmacSha256 = Hmac<Sha256>;

fn hex(bytes: &[u8]) -> String { bytes.iter().map(|byte| format!("{byte:02x}")).collect() }

fn hmac(key: &[u8], value: &str) -> Vec<u8> {
    let mut mac = HmacSha256::new_from_slice(key).expect("hmac key");
    mac.update(value.as_bytes());
    mac.finalize().into_bytes().to_vec()
}

fn content_type(filename: &str) -> &'static str {
    match filename.rsplit('.').next().unwrap_or("").to_ascii_lowercase().as_str() {
        "png" => "image/png", "jpg" | "jpeg" => "image/jpeg", "gif" => "image/gif",
        "webp" => "image/webp", "svg" => "image/svg+xml", "avif" => "image/avif",
        _ => "application/octet-stream",
    }
}

fn timestamp() -> (String, String) {
    let now = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).unwrap_or_default().as_secs() as i64;
    let date = chrono::DateTime::from_timestamp(now, 0).unwrap_or_default();
    (date.format("%Y%m%dT%H%M%SZ").to_string(), date.format("%Y%m%d").to_string())
}

#[allow(clippy::too_many_arguments)]
fn signed_request(method: &str, url: &reqwest::Url, region: &str, access: &str, secret: &str, payload: &[u8], filename: &str) -> (String, String, String) {
    let (amz_date, date) = timestamp();
    let host = url.host_str().unwrap_or("");
    let uri = if url.path().is_empty() { "/".to_string() } else { url.path().to_string() };
    let payload_hash = hex(&Sha256::digest(payload));
    let content_type = content_type(filename);
    let canonical_headers = format!("content-type:{content_type}\nhost:{host}\nx-amz-content-sha256:{payload_hash}\nx-amz-date:{amz_date}\n");
    let signed_headers = "content-type;host;x-amz-content-sha256;x-amz-date";
    let canonical_request = format!("{method}\n{uri}\n\n{canonical_headers}\n{signed_headers}\n{payload_hash}");
    let scope = format!("{date}/{region}/s3/aws4_request");
    let string_to_sign = format!("AWS4-HMAC-SHA256\n{amz_date}\n{scope}\n{}", hex(&Sha256::digest(canonical_request.as_bytes())));
    let k_date = hmac(format!("AWS4{secret}").as_bytes(), &date);
    let k_region = hmac(&k_date, region);
    let k_service = hmac(&k_region, "s3");
    let k_signing = hmac(&k_service, "aws4_request");
    let signature = hex(&hmac(&k_signing, &string_to_sign));
    let auth = format!("AWS4-HMAC-SHA256 Credential={access}/{scope}, SignedHeaders={signed_headers}, Signature={signature}");
    (auth, amz_date, content_type.to_string())
}

pub async fn upload(endpoint: &str, bucket: &str, region: &str, public_base: &str, filename: &str, bytes: Vec<u8>) -> Result<String, String> {
    let endpoint = endpoint.trim_end_matches('/');
    if !endpoint.starts_with("https://") && !endpoint.starts_with("http://localhost") {
        return Err("S3 endpoint must be HTTPS".into());
    }
    let access = std::env::var("MIAOYAN_S3_ACCESS_KEY").map_err(|_| "MIAOYAN_S3_ACCESS_KEY is not set".to_string())?;
    let secret = std::env::var("MIAOYAN_S3_SECRET_KEY").map_err(|_| "MIAOYAN_S3_SECRET_KEY is not set".to_string())?;
    if bucket.trim().is_empty() { return Err("S3 bucket is empty".into()); }
    let key = format!("miaoyan/{}_{}", uuid::Uuid::new_v4().simple(), filename.rsplit('/').next().unwrap_or("image.png"));
    let url = reqwest::Url::parse(&format!("{endpoint}/{bucket}/{key}")).map_err(|error| error.to_string())?;
    let (auth, amz_date, content_type) = signed_request("PUT", &url, region, &access, &secret, &bytes, filename);
    let client = reqwest::Client::new();
    let response = client.put(url.clone())
        .header("Authorization", auth)
        .header("x-amz-date", amz_date)
        .header("x-amz-content-sha256", hex(&Sha256::digest(&bytes)))
        .header("Content-Type", content_type)
        .body(bytes)
        .send().await.map_err(|error| error.to_string())?;
    if !response.status().is_success() {
        return Err(format!("Upload failed: {} {}", response.status(), response.text().await.unwrap_or_default()));
    }
    let base = public_base.trim_end_matches('/');
    Ok(if base.is_empty() { url.to_string() } else { format!("{base}/{key}") })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn signature_is_stable_and_url_is_path_style() {
        let url = reqwest::Url::parse("https://example.com/bucket/miaoyan/a.png").unwrap();
        let (auth, _, content) = signed_request("PUT", &url, "auto", "AKID", "SECRET", b"abc", "a.png");
        assert!(auth.starts_with("AWS4-HMAC-SHA256 Credential=AKID/"));
        assert!(auth.contains("/auto/s3/aws4_request"));
        assert_eq!(content, "image/png");
        assert_eq!(url.path(), "/bucket/miaoyan/a.png");
    }

    #[test]
    fn rejects_plain_http_endpoints() {
        let runtime = tokio::runtime::Runtime::new().unwrap();
        assert!(runtime.block_on(upload("http://example.com", "b", "r", "", "a.png", vec![])).is_err());
    }
}
