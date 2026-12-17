//! Finds and downloads model files. The download runs only when the user asks for it.

use crate::{Error, Result};
use futures_util::StreamExt;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

/// One file of a model.
#[derive(Debug, Clone)]
pub struct ModelFile {
    pub name: String,
    pub size: u64,
    /// Hex SHA-256 of the file.
    pub sha256: String,
}

/// Where a model comes from and what it holds.
#[derive(Debug, Clone)]
pub struct ModelSpec {
    /// Folder name under the models folder.
    pub id: String,
    /// Name for the UI.
    pub label: String,
    /// URL prefix. A file URL is this prefix plus the file name.
    pub base_url: String,
    pub files: Vec<ModelFile>,
}

impl ModelSpec {
    /// Parakeet TDT 0.6B v3 int8 ONNX export by istupakov on Hugging Face, pinned to one revision.
    /// The model license is CC-BY-4.0.
    pub fn parakeet_v3_int8() -> Self {
        let f = |name: &str, size: u64, sha256: &str| ModelFile {
            name: name.into(),
            size,
            sha256: sha256.into(),
        };
        Self {
            id: "parakeet-tdt-0.6b-v3-int8".into(),
            label: "Parakeet TDT 0.6B v3".into(),
            base_url: "https://huggingface.co/istupakov/parakeet-tdt-0.6b-v3-onnx/resolve/12905fe4f1766394867ef901b8ef4673a1f4fe2b/".into(),
            files: vec![
                f("encoder-model.int8.onnx", 636_386_400, "e8d4ad9e39f32d3fa75d7b688bd125fb9e4e471f84ef633254d8407982c80642"),
                f("decoder_joint-model.int8.onnx", 30_045_854, "f47653b884df8e3ff8fb8153140398c2e3cbc76ef90d1265e2051041e6822c2c"),
                f("nemo128.onnx", 138_778, "52a876971ab68a567d3654ae5790234601146ca2808381204e00fdc5b99a3c07"),
                f("vocab.txt", 93_939, "d58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d"),
            ],
        }
    }

    pub fn total_size(&self) -> u64 {
        self.files.iter().map(|f| f.size).sum()
    }
}

/// The state of a model on disk. Mirrors `ModelStatus` in src/lib/types/transcribe.ts.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ModelStatus {
    pub id: String,
    pub label: String,
    /// True when every file is there with the right size.
    pub present: bool,
    /// Size of all files together.
    pub size_bytes: u64,
    /// Bytes of complete files on disk.
    pub downloaded_bytes: u64,
    pub path: String,
}

/// Download progress over all files.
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

    /// Folder of the model files.
    pub fn dir(&self) -> PathBuf {
        self.root.join(&self.spec.id)
    }

    fn complete(&self, f: &ModelFile) -> bool {
        std::fs::metadata(self.dir().join(&f.name)).is_ok_and(|m| m.len() == f.size)
    }

    pub fn status(&self) -> ModelStatus {
        let downloaded_bytes = self
            .spec
            .files
            .iter()
            .filter(|f| self.complete(f))
            .map(|f| f.size)
            .sum();
        let size_bytes = self.spec.total_size();
        ModelStatus {
            id: self.spec.id.clone(),
            label: self.spec.label.clone(),
            present: downloaded_bytes == size_bytes,
            size_bytes,
            downloaded_bytes,
            path: self.dir().to_string_lossy().into_owned(),
        }
    }

    /// Downloads the missing files. Each file goes to a ".part" file first.
    /// It gets its final name only when size and SHA-256 match.
    /// `progress` gets about 200 updates over the whole download.
    pub async fn download(
        &self,
        client: &reqwest::Client,
        cancel: &AtomicBool,
        mut progress: impl FnMut(Progress),
    ) -> Result<()> {
        let dir = self.dir();
        std::fs::create_dir_all(&dir)?;
        let total = self.spec.total_size();
        let mut done: u64 = self
            .spec
            .files
            .iter()
            .filter(|f| self.complete(f))
            .map(|f| f.size)
            .sum();
        let step = (total / 200).max(1);
        let mut last = done;
        progress(Progress {
            downloaded: done,
            total,
        });
        for f in &self.spec.files {
            if self.complete(f) {
                continue;
            }
            let part = dir.join(format!("{}.part", f.name));
            let res = self
                .fetch(client, f, &part, cancel, |n| {
                    done += n;
                    if done - last >= step {
                        last = done;
                        progress(Progress {
                            downloaded: done,
                            total,
                        });
                    }
                })
                .await;
            if let Err(e) = res {
                let _ = std::fs::remove_file(&part);
                return Err(e);
            }
            std::fs::rename(&part, dir.join(&f.name))?;
            tracing::info!("transcribe: model file of {} bytes saved", f.size);
        }
        progress(Progress {
            downloaded: total,
            total,
        });
        Ok(())
    }

    async fn fetch(
        &self,
        client: &reqwest::Client,
        f: &ModelFile,
        part: &Path,
        cancel: &AtomicBool,
        mut on_bytes: impl FnMut(u64),
    ) -> Result<()> {
        let url = format!("{}{}", self.spec.base_url, f.name);
        let resp = client
            .get(&url)
            .send()
            .await
            .and_then(|r| r.error_for_status())
            .map_err(|e| Error::Http(e.to_string()))?;
        let mut out = std::io::BufWriter::new(std::fs::File::create(part)?);
        let mut hasher = Sha256::new();
        let mut len: u64 = 0;
        let mut stream = resp.bytes_stream();
        while let Some(chunk) = stream.next().await {
            if cancel.load(Ordering::Relaxed) {
                return Err(Error::Cancelled);
            }
            let chunk = chunk.map_err(|e| Error::Http(e.to_string()))?;
            len += chunk.len() as u64;
            if len > f.size {
                return Err(Error::Checksum(f.name.clone()));
            }
            hasher.update(&chunk);
            out.write_all(&chunk)?;
            on_bytes(chunk.len() as u64);
        }
        out.flush()?;
        let hex: String = hasher
            .finalize()
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        if len != f.size || !hex.eq_ignore_ascii_case(&f.sha256) {
            return Err(Error::Checksum(f.name.clone()));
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

    async fn setup(body_b: &'static [u8], sha_b: String) -> (MockServer, ModelManager, PathBuf) {
        let server = MockServer::start().await;
        Mock::given(method("GET"))
            .and(path("/m/a.bin"))
            .respond_with(ResponseTemplate::new(200).set_body_bytes(vec![7u8; 1000]))
            .mount(&server)
            .await;
        Mock::given(method("GET"))
            .and(path("/m/b.txt"))
            .respond_with(ResponseTemplate::new(200).set_body_bytes(body_b))
            .mount(&server)
            .await;
        let spec = ModelSpec {
            id: "test-model".into(),
            label: "Test".into(),
            base_url: format!("{}/m/", server.uri()),
            files: vec![
                ModelFile {
                    name: "a.bin".into(),
                    size: 1000,
                    sha256: sha(&[7u8; 1000]),
                },
                ModelFile {
                    name: "b.txt".into(),
                    size: 5,
                    sha256: sha_b,
                },
            ],
        };
        // The clock can give two tests the same value, so a counter makes the folder unique.
        static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let root = std::env::temp_dir().join(format!(
            "rustyex-transcribe-test-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
        ));
        let _ = std::fs::remove_dir_all(&root);
        (server, ModelManager::new(&root, spec), root)
    }

    #[tokio::test]
    async fn downloads_checks_and_reports_progress() {
        let (_server, m, root) = setup(b"hello", sha(b"hello")).await;
        let before = m.status();
        assert!(!before.present);
        assert_eq!(before.size_bytes, 1005);
        assert_eq!(before.downloaded_bytes, 0);
        let mut seen = Vec::new();
        m.download(&reqwest::Client::new(), &AtomicBool::new(false), |p| {
            seen.push(p)
        })
        .await
        .unwrap();
        let after = m.status();
        assert!(after.present);
        assert_eq!(after.downloaded_bytes, 1005);
        assert_eq!(seen.first().unwrap().downloaded, 0);
        assert_eq!(
            *seen.last().unwrap(),
            Progress {
                downloaded: 1005,
                total: 1005
            }
        );
        assert!(seen.windows(2).all(|w| w[0].downloaded <= w[1].downloaded));
        assert!(!m.dir().join("a.bin.part").exists());
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn a_bad_checksum_keeps_no_file() {
        let (_server, m, root) = setup(b"hello", sha(b"other")).await;
        let err = m
            .download(&reqwest::Client::new(), &AtomicBool::new(false), |_| {})
            .await
            .unwrap_err();
        assert!(matches!(err, Error::Checksum(ref n) if n == "b.txt"));
        assert!(!m.dir().join("b.txt").exists());
        assert!(!m.dir().join("b.txt.part").exists());
        // The good file stays, so a retry downloads only the rest.
        assert_eq!(m.status().downloaded_bytes, 1000);
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn cancel_stops_the_download() {
        let (_server, m, root) = setup(b"hello", sha(b"hello")).await;
        let err = m
            .download(&reqwest::Client::new(), &AtomicBool::new(true), |_| {})
            .await
            .unwrap_err();
        assert!(matches!(err, Error::Cancelled));
        assert!(!m.status().present);
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn parakeet_spec_has_four_files() {
        let s = ModelSpec::parakeet_v3_int8();
        assert_eq!(s.files.len(), 4);
        assert_eq!(s.total_size(), 666_664_971);
    }
}
