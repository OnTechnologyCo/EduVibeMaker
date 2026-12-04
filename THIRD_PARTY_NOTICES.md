# Third-party notices / 외부 구성 요소 고지

The project source availability notice in [LICENSE](LICENSE) does not replace a component's own license.
프로젝트 이용 조건은 외부 구성 요소의 고유 라이선스를 변경하지 않습니다.

| Component | Included scope | License and notice |
| --- | --- | --- |
| three.js r170 / 0.170.0 | `titles/mini-kart/lib/three.module.min.js` and ten selected postprocessing/shader modules | MIT; full original notice: [three.LICENSE.txt](titles/mini-kart/lib/three.LICENSE.txt). Copyright three.js authors. Local addon imports are adapted for offline use. File verification: `docs/THIRD_PARTY_COMPONENTS.json`. |
| Node.js | Not a committed executable; bundled only by an authorized installer build | Preserve [installer/NODE-LICENSE.txt](installer/NODE-LICENSE.txt), including bundled dependencies' notices. The license must match the actual runtime version used for each build; the current workflow is tested with 24.14.0. |
| Puppeteer Core | Development dependency installed separately; no `node_modules` or browser binary committed | Apache-2.0. See the upstream package and its `LICENSE`; when redistributing developer dependencies, retain all dependency notices. |
| Windows / .NET / browsers | System prerequisites; their binaries and system font files are not project source | Supplied separately under their vendors' terms. |
| LLM services and CLIs | Optional external connections; credentials and vendor executables excluded | Provider terms and account permissions apply separately. Naming a provider does not imply affiliation or endorsement. |

Retained games use procedural graphics, synthesized audio and system fonts as recorded in their own manifests. Mini Kart's identified three.js files are the separately licensed exception. A manifest records the reviewed files and limitations; it is not proof that every historical contribution is cleared. No blanket clearance is granted to an asset website, repository or AI output.

공개 게임의 파일별 제작·권리 기록은 각 게임의 `CREDITS.txt`, `RIGHTS_MANIFEST.json`에 있습니다. 글꼴 파일·상용 게임 원본·캐릭터 추출물은 포함하지 않습니다. AI 보조 작성 기록이 무침해나 독점 저작권을 보증하지 않습니다.

## SSHTunnel connection module

The optional ArcadeTunnel helper uses the user-owned SSHTunnel 1.5.0 SDK. The reviewed local files are recorded in `tunnel/SDK_PROVENANCE.json`; no additional open-source license is granted to project code. Go and the pinned `golang.org/x/crypto` and `golang.org/x/sys` dependencies retain their original BSD-style notices. Installer builds include their full notices in `runtime/tunnel-licenses/` and the component versions in `runtime/tunnel-build.json`. Real access credentials, host private keys and per-PC identity files are not packaged.

## HTTPS runtime — Caddy 2.11.7

The installer includes the unmodified official Windows amd64 Caddy binary, renamed `runtime/ArcadeHttps.exe`, for automatic HTTPS and certificate renewal. Source: https://github.com/caddyserver/caddy/releases/tag/v2.11.7 (Apache-2.0). Archive SHA-256: `0a1edc0b799512051c57071ce0e798d3f2cf67dc98171366f1d2b326072e3b06`. Original Caddy and Go licenses, linked dependency licenses/NOTICE files and exact module versions/checksums are bundled under `runtime/https-licenses`. `installer/build-https.ps1` verifies the official archive and checks each linked module against its recorded Go checksum before collecting notices. No certificate or private CA/ACME key is distributed.


## MCP raster decoding (2026-10-27)

Server-only, pinned in lib/image-codecs/package-lock.json: pngjs 7.0.0 (MIT), jpeg-js 0.4.4 (BSD-3-Clause; decoder Apache-2.0 notice in README), @jsquash/webp 1.5.0 (Apache-2.0, bundled WebP codec BSD-3-Clause), wasm-feature-detect (MIT). Unmodified distributions and their LICENSE/README/codec/LICENSE.codec.md files are bundled beneath lib/image-codecs/node_modules. No new license is assigned to user game assets. Sources: https://github.com/pngjs/pngjs ; https://github.com/jpeg-js/jpeg-js ; https://github.com/jamsinclair/jSquash .
