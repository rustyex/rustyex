//! Finds and downloads the language model file. The download runs only when the user asks for it.

use crate::{Error, Result};
use futures_util::StreamExt;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

/// Where a model comes from and under which license.
#[derive(Debug, Clone)]
pub struct ModelSpec {
    /// Folder name under the models folder.
    pub id: String,
    /// Name for the UI.
    pub label: String,
    /// Full URL of the file. It names a fixed revision.
    pub url: String,
    pub file_name: String,
    pub size: u64,
    /// Hex SHA-256 of the file.
    pub sha256: String,
    /// SPDX name of the model license.
    pub license: String,
    pub license_url: String,
    /// The page of the model.
    pub source_url: String,
    /// Chat format. True when the prompt ends with an empty think block, as Qwen3 expects without thinking.
    pub no_think: bool,
}

impl ModelSpec {
    /// Qwen3 4B in GGUF Q4_K_M from the Qwen team on Hugging Face, pinned to one revision.
    /// The model license is Apache-2.0.
    pub fn qwen3_4b_q4() -> Self {
        Self {
            id: "qwen3-4b-q4_k_m".into(),
            label: "Qwen3 4B".into(),
            url: "https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/bc640142c66e1fdd12af0bd68f40445458f3869b/Qwen3-4B-Q4_K_M.gguf".into(),
            file_name: "Qwen3-4B-Q4_K_M.gguf".into(),
            size: 2_497_280_256,
            sha256: "7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5".into(),
            license: "Apache-2.0".into(),
            license_url: "https://www.apache.org/licenses/LICENSE-2.0".into(),
            source_url: "https://huggingface.co/Qwen/Qwen3-4B-GGUF".into(),
            no_think: true,
        }
    }
}

/// The state of a model on disk. Mirrors `LlmModelStatus` in src/lib/types/llm.ts.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ModelStatus {
    pub id: String,
    pub label: String,
    /// True when the file is there with the right size.
    pub present: bool,
    pub size_bytes: u64,
    pub downloaded_bytes: u64,
    pub path: String,
    pub license: String,
    pub license_url: String,
    pub source_url: String,
}

/// Download progress.
#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub downloaded: u64,
    pub total: u64,
}

/// Manages one model in a models folder.
pub struct ModelManager {
    root: PathBuf,
    spec: ModelSpec,
}

impl ModelManager {
    pub fn new(root: impl Into<PathBuf>, spec: ModelSpec) -> Self {
        Self {
            root: root.into(),
            spec,
        }
    }

    pub fn spec(&self) -> &ModelSpec {
        &self.spec
    }

    /// Folder of the model file.
    pub fn dir(&self) -> PathBuf {
        self.root.join(&self.spec.id)
    }

    /// Path of the model file.
    pub fn file(&self) -> PathBuf {
        self.dir().join(&self.spec.file_name)
    }

    fn complete(&self) -> bool {
        std::fs::metadata(self.file()).is_ok_and(|m| m.len() == self.spec.size)
    }

    pub fn status(&self) -> ModelStatus {
        let present = self.complete();
        ModelStatus {
            id: self.spec.id.clone(),
            label: self.spec.label.clone(),
            present,
            size_bytes: self.spec.size,
            downloaded_bytes: if present { self.spec.size } else { 0 },
            path: self.dir().to_string_lossy().into_owned(),
            license: self.spec.license.clone(),
            license_url: self.spec.license_url.clone(),
            source_url: self.spec.source_url.clone(),
        }
    }

    /// Deletes the model folder.
    pub fn remove(&self) -> Result<()> {
        match std::fs::remove_dir_all(self.dir()) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.into()),
            _ => Ok(()),
        }
    }

    /// Downloads the file to a ".part" file first.
    /// It gets its final name only when size and SHA-256 match.
    /// `progress` gets about 200 updates.
    pub async fn download(
        &self,
        client: &reqwest::Client,
        cancel: &AtomicBool,
        mut progress: impl FnMut(Progress),
    ) -> Result<()> {
        if self.complete() {
            return Ok(());
        }
        let dir = self.dir();
        std::fs::create_dir_all(&dir)?;
        let total = self.spec.size;
        let part = dir.join(format!("{}.part", self.spec.file_name));
        let res = self.fetch(client, &part, cancel, &mut progress).await;
        if let Err(e) = res {
            let _ = std::fs::remove_file(&part);
            return Err(e);
        }
        std::fs::rename(&part, self.file())?;
        progress(Progress {
            downloaded: total,
            total,
        });
        tracing::info!("llm: model file of {total} bytes saved");
        Ok(())
    }

    async fn fetch(
        &self,
        client: &reqwest::Client,
        part: &Path,
        cancel: &AtomicBool,
        progress: &mut impl FnMut(Progress),
    ) -> Result<()> {
        let total = self.spec.size;
        let resp = client
            .get(&self.spec.url)
            .send()
            .await
            .and_then(|r| r.error_for_status())
            .map_err(|e| Error::Http(e.to_string()))?;
        let mut out = std::io::BufWriter::new(std::fs::File::create(part)?);
        let mut hasher = Sha256::new();
        let mut len: u64 = 0;
        let step = (total / 200).max(1);
        let mut last = 0;
        progress(Progress {
            downloaded: 0,
            total,
        });
        let mut stream = resp.bytes_stream();
        while let Some(chunk) = stream.next().await {
            if cancel.load(Ordering::Relaxed) {
                return Err(Error::Cancelled);
            }
            let chunk = chunk.map_err(|e| Error::Http(e.to_string()))?;
            len += chunk.len() as u64;
            if len > total {
                return Err(Error::Checksum(self.spec.file_name.clone()));
            }
            hasher.update(&chunk);
            out.write_all(&chunk)?;
            if len - last >= step {
                last = len;
                progress(Progress {
                    downloaded: len,
                    total,
                });
            }
        }
        out.flush()?;
        let hex: String = hasher
            .finalize()
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        if len != total || !hex.eq_ignore_ascii_case(&self.spec.sha256) {
            return Err(Error::Checksum(self.spec.file_name.clone()));
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use wiremock::matchers::{method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    fn sha(data: &[u8]) -> String {
        Sha256::digest(data)
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect()
    }

    async fn setup(sha256: String) -> (MockServer, ModelManager, PathBuf) {
        let server = MockServer::start().await;
        Mock::given(method("GET"))
            .and(path("/m/model.gguf"))
            .respond_with(ResponseTemplate::new(200).set_body_bytes(vec![7u8; 1000]))
            .mount(&server)
            .await;
        let spec = ModelSpec {
            id: "test-model".into(),
            label: "Test".into(),
            url: format!("{}/m/model.gguf", server.uri()),
            file_name: "model.gguf".into(),
            size: 1000,
            sha256,
            license: "Apache-2.0".into(),
            license_url: "https://example.org/license".into(),
            source_url: "https://example.org/model".into(),
            no_think: false,
        };
        // The clock can give two tests the same value, so a counter makes the folder unique.
        static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let root = std::env::temp_dir().join(format!(
            "rustyex-llm-test-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
        ));
        let _ = std::fs::remove_dir_all(&root);
        (server, ModelManager::new(&root, spec), root)
    }

    #[tokio::test]
    async fn downloads_checks_and_reports_progress() {
        let (_server, m, root) = setup(sha(&[7u8; 1000])).await;
        assert!(!m.status().present);
        let mut seen = Vec::new();
        m.download(&reqwest::Client::new(), &AtomicBool::new(false), |p| {
            seen.push(p)
        })
        .await
        .unwrap();
        let after = m.status();
        assert!(after.present);
        assert_eq!(after.downloaded_bytes, 1000);
        assert_eq!(after.license, "Apache-2.0");
        assert_eq!(seen.first().unwrap().downloaded, 0);
        assert_eq!(
            *seen.last().unwrap(),
            Progress {
                downloaded: 1000,
                total: 1000
            }
        );
        assert!(!m.dir().join("model.gguf.part").exists());
        m.remove().unwrap();
        assert!(!m.status().present);
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn a_bad_checksum_keeps_no_file() {
        let (_server, m, root) = setup(sha(b"other")).await;
        let err = m
            .download(&reqwest::Client::new(), &AtomicBool::new(false), |_| {})
            .await
            .unwrap_err();
        assert!(matches!(err, Error::Checksum(_)));
        assert!(!m.file().exists());
        assert!(!m.dir().join("model.gguf.part").exists());
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn cancel_stops_the_download() {
        let (_server, m, root) = setup(sha(&[7u8; 1000])).await;
        let err = m
            .download(&reqwest::Client::new(), &AtomicBool::new(true), |_| {})
            .await
            .unwrap_err();
        assert!(matches!(err, Error::Cancelled));
        assert!(!m.status().present);
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn the_qwen_spec_is_pinned() {
        let s = ModelSpec::qwen3_4b_q4();
        assert!(s.url.contains("/resolve/bc640142c66e1fdd12af0bd68f40445458f3869b/"));
        assert!(s.url.ends_with(&s.file_name));
        assert_eq!(s.sha256.len(), 64);
        assert_eq!(s.license, "Apache-2.0");
    }
}
