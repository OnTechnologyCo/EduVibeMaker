# 외부 접속 방식

관리자 설정 → 터널 연결 설정에서 한 가지 방식을 선택하고 저장합니다. 기본은 기존 SSHTunnel이며 업데이트만으로 선택한 방식이나 공개 여부가 바뀌지 않습니다. 게임과 회원·MCP 로그인 출처는 계속 분리합니다. 관리자 설정 포트는 터널 대상으로 추가하지 않습니다.

| 방식 | 준비 | 주소 및 접속 범위 |
| --- | --- | --- |
| SSHTunnel | 기존 계정·인증키·SSH 호스트 지문 | 기존 식별키와 예약 주소 유지 |
| Cloudflare 고정 | cloudflared, 대시보드 관리 터널 토큰, DNS 도메인 | 고정 HTTPS 게임·회원 도메인 |
| Cloudflare Quick | cloudflared | 계정 없이 임시 trycloudflare.com 주소. 게임·회원 각각 생성 |
| Tailscale Funnel | Tailscale 설치·로그인, HTTPS·Funnel 허용 | 인터넷 공개. 기기 도메인의 서로 다른 HTTPS 포트 |
| Tailscale 사설 HTTPS | Tailscale 설치·로그인, HTTPS 허용 | 같은 tailnet의 허용된 기기만 접속 |
| ngrok | ngrok v3, Authtoken, 필요한 도메인 | 계정의 HTTPS 도메인. 회원 연결에는 도메인 2개 필요 |

## 연결 프로그램 설치

설정 화면에 설치 감지 결과와 공식 설치 안내를 제공합니다. 외부 프로그램의 라이선스·로그인·시스템 서비스 설정을 존중하기 위해 아케이드 설치 파일에 해당 프로그램을 재배포하지 않습니다. 공식 프로그램을 설치한 후 아케이드를 재시작합니다.

- cloudflared: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
- Tailscale: https://tailscale.com/download/windows
- ngrok: https://ngrok.com/download/windows

탐색 위치: 아케이드 `runtime/tunnels/`, 개발용 `dist/runtime/tunnels/`, Windows Program Files의 서비스별 설치 폴더 및 절대 경로 PATH. 웹 API로 임의 실행 파일·셸 인수·로컬 전달 포트를 지정할 수 없습니다. Tailscale은 CLI뿐 아니라 로그인된 데몬이 필요합니다.

## Cloudflare

고정 모드는 원격 관리 터널 토큰 한 개를 사용합니다. Cloudflare 대시보드의 Published application route에 게임 도메인 → `http://127.0.0.1:<게임 포트>`, 회원 도메인 → `http://127.0.0.1:<회원 포트>`를 각각 등록합니다. 실제 포트는 설정 화면에 표시됩니다. **HTTP Host Header를 localhost로 바꾸지 마세요.** 아케이드에 입력하는 URL과 대시보드 도메인이 일치해야 합니다. 관리자 포트는 등록하지 않습니다. `연결됨`은 cloudflared readiness 기준이며 대시보드의 DNS/경로 설정 성공까지 보장하지 않습니다.

Quick 주소는 실행할 때마다 바뀝니다. 주소 변경 시 MCP 등록 주소도 갱신해야 하며 이전 주소의 브라우저 저장 데이터는 자동 이전되지 않습니다. Quick은 가동 보장과 SSE를 제공하지 않습니다. 현재 아케이드 MCP는 SSE 없이 JSON 응답을 사용합니다. 운영용 고정 주소에는 고정 터널을 사용합니다.

## Tailscale

게임 기본 포트는 443, 회원·로그인 기본 포트는 8443입니다. 443·8443·10000 중 서로 다른 두 포트를 선택할 수 있습니다. 기존 Serve/Funnel 규칙에서 선택한 포트를 사용하고 있으면 시작을 거부하며, 전체 reset·logout을 호출하지 않습니다. 포트가 다른 HTTPS 출처를 이용하며 기존 관리자 인증 및 OAuth Origin 검사는 유지합니다.

아케이드가 소유하는 foreground CLI 세션으로 실행합니다. 아케이드 종료 시 해당 세션만 종료되고, 다음 아케이드 실행 시 저장된 설정으로 다시 연결합니다. Tailscale 백그라운드 서비스의 전역 설정을 초기화하거나 다른 앱의 터널을 중지하지 않습니다.

사설 HTTPS는 인터넷의 ChatGPT 같은 클라우드 MCP 클라이언트에서 직접 접근할 수 없습니다. 같은 tailnet 내 클라이언트용입니다. 관리 화면의 MCP 공개 연결 준비 상태에서도 이를 구분합니다. Funnel의 공개 권한과 HTTPS 인증서 설정은 Tailscale 관리 화면에서 먼저 허용해야 합니다.

## ngrok

게임만 연결할 때 URL을 비워 두면 계정의 기본 dev domain을 사용합니다. 회원·MCP 로그인도 연결할 때는 서로 다른 두 HTTPS 도메인이 필요합니다. 도메인 권한·동시 endpoint 수·브라우저 안내 페이지 등은 계정 요금제 정책을 따릅니다. HTTP Host Header를 재작성하는 다른 전역 설정을 사용하지 않고 아케이드 전용 v3 설정으로 실행합니다. 로컬 요청 검사 DB는 비활성화합니다.

## 저장과 수명 관리

SSH 키와 Cloudflare·ngrok 토큰은 Windows 현재 사용자 DPAPI로 저장합니다. 빈 토큰 입력은 기존 값을 유지하고 명시적 삭제 체크만 삭제합니다. 다른 방식을 선택해도 기존 방식의 키를 보존합니다. 비밀번호 입력을 유지하기 위해 브라우저 저장소에 토큰을 기록하지 않습니다. 화면을 열어 둔 동안 상태 갱신이나 앱 전환은 입력 내용을 덮어쓰지 않습니다.

토큰은 stdin으로 관리 프로세스에 전달한 뒤 필요한 외부 프로그램 환경변수로만 넘깁니다. 명령행·상태 응답·원문 로그·임시 구성 파일에는 저장하지 않습니다. `data/tunnel/settings.json`의 v1 SSH 설정은 읽을 때 호환되고 다음 저장부터 v2로 기록됩니다. 설치·업데이트는 개인 `data/`를 보존합니다.

클라이언트 종료나 readiness 상실 시 URL을 비우고 재연결 상태를 표시합니다. 일시적인 프로세스 종료는 제한된 지수 지연으로 재실행합니다. 인증 오류·다른 서비스 포트 충돌·설정 오류는 명시적 오류로 멈추며 설정 수정 후 다시 연결할 수 있습니다. 연결 중지 시 소유한 프로세스와 세션 디렉터리만 정리합니다.

## 검증 및 공식 근거

- `node --test tests/tunnel/providers.cjs`: v1 호환, 서비스 전환·키 보존, URL/포트 검사, 다섯 서비스의 readiness/실패/중지, Tailscale 규칙 충돌, 실제 로컬 HTTP 중계 검사. 외부 프로세스는 격리 fixture입니다.
- `node tests/tunnel/providers-ui.cjs`: Windows Chrome의 6개 옵션 × 3 화면 크기, 실제 관리자 인증·저장·DPAPI·입력 보존·CSRF 검사.
- 기존 `node tests/tunnel/integration.cjs`, `node tests/mcp/integration.cjs`: SSH 및 관리자·회원·OAuth 회귀 검사.
- 실제 서비스 계정 인증·고정 DNS·Tailscale tailnet 권한이 필요한 외부 연결은 fixture 검사만으로 성공했다고 간주하지 않습니다.
- Cloudflare 실행 옵션: https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/run-parameters/
- Quick 제한: https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/
- Tailscale Serve / Funnel: https://tailscale.com/docs/reference/tailscale-cli/serve / https://tailscale.com/docs/reference/tailscale-cli/funnel
- ngrok v3 / local API: https://ngrok.com/docs/gateway/agent/config/v3 / https://ngrok.com/docs/gateway/agent/api

새 코드와 UI는 프로젝트를 위해 독립 작성했습니다. 외부 에셋·실행 파일·라이브러리를 소스에 반입하지 않았고 기존 LICENSE/NOTICE를 유지합니다.

### 2026-11-01 검증 기록

Linux와 Windows의 provider 검사 11개, Windows Chrome 18개 화면 조합 및 실제 DPAPI 저장 검사, 기존 SSH 통합 검사 10개, MCP/OAuth 81개가 통과했습니다. cloudflared 2026.10.7은 공식 release SHA256 `2493dbc168923bb3e59e5e7716f71deced92992eea9acd6e9d74f84ac7751343`를 검증한 뒤 격리 테스트 서버로 Quick 터널을 실행했습니다. 첫 공개 요청 검사에서 일시적인 fetch 실패가 있었고, 전체 재실행에서 두 HTTPS 주소로 실제 응답·Host·X-Forwarded-Proto 및 종료 정리가 통과했습니다. ngrok 3.39.13의 유효한 ngrok, Inc. 서명과 실제 `config check`도 확인했습니다. Cloudflare 고정·ngrok의 실제 계정 인증과 Tailscale tailnet/Funnel 정책은 계정 연결 후 별도로 확인해야 합니다.
