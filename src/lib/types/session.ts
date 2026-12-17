// Types of the session area. Mirrors the Rust views in crates/rustyex-core/src/view/. Change both together.

export interface AuthStatus { kind: "pat" | "oauth"; expiresAt: number | null }
export interface MeView { id: string; displayName: string; email: string | null; avatar: string | null }
