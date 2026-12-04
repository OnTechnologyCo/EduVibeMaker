# Security / 보안

Do not post passwords, keys, device IDs, conversations, databases or exploit details in public issues. Report a suspected vulnerability privately to the repository owner through a verified channel already available to you; if none is available, request a private channel without including details. No monitored security email or response deadline is claimed.

Use authenticated, HTTPS-protected access for remote administration. Keep admin/member service ports and firewall forwarding intentional. Default loopback binding is not a substitute for checking deployment settings. CLI Bypass skips vendor approval controls and can disable the Codex sandbox; keep default restrictions unless a trusted operator intentionally chooses otherwise.

Never commit `config.json`, `data/`, `logs/`, runtime builds, backups or import packages. Secret scanning reduces accidental exposure; it does not prove the absence of all secrets. Rotate a real credential if it has ever been exposed.

Imported ZIPs and AI output are untrusted. Review code, provenance, network access and permissions before installation or publication. Browser games share their game origin; do not assume independent security boundaries between games on that origin. Keep private administrator and member origins separate as designed.

비밀번호·키·복구 코드·개인 데이터는 공개 이슈에 올리지 마세요. 원격 관리자에는 인증과 HTTPS를 적용하고 방화벽을 확인하세요. 지원 기간이나 취약점 접수용 이메일을 임의로 약속하지 않습니다.

## Direct HTTPS

`docs/HTTPS.md` describes local and public certificate modes. Keep `data/https/storage` private and backed up; it contains CA and ACME private keys. The bundled Caddy helper proxies only the game and account services. It does not expose the administrator service. OAuth grants are scoped to the exact MCP resource URL even when tunnel and direct HTTPS origins share the same authorization database.
