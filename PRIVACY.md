# Data handling / 데이터 처리 안내

This is a developer inventory, not a completed privacy notice for an operator's live service. Replace operator details and publish an accurate Korean/English policy before collecting real users' data. Language switching does not translate or replace operator-written terms, privacy text, names, products or prior conversations.

| Data | Location / purpose | Operator action |
| --- | --- | --- |
| UI language (`ko` / `en`) | Browser localStorage and a first-party cookie `arcade_ui_language`; cookie lifetime up to one year. Native tray/setup preference: `data/ui-language.json`. | Explain local preference storage. No language preference endpoint sends it to an LLM by itself; new studio requests include the selected reply language. |
| Game progress | Game-specific browser storage | Explain device-local storage and clearing; do not promise cloud synchronization. |
| Member records, password hashes, recovery/session data and test orders | Local member service database under `data/` | Define controller, purpose, lawful basis, retention, deletion, access requests, contact and age policy. Test orders are not actual payments. |
| Administrator configuration and LLM conversations | Private `data/` on the server PC | Restrict access and back up securely. Deleting a project does not delete installed games, downloaded copies or backups. |
| Prompts and selected source context | Sent to the configured external LLM/CLI when an operator requests generation | Review vendor retention, processing location, international transfers and contractual terms. Remove personal or third-party confidential data before sending. |
| Device-bound license identifiers | Local verification and issuer workflow | Document the actual hardware identifier process and issuer's retention. Do not publish real keys or device identifiers. |
| Logs and backups | Operator-controlled folders and infrastructure | Inventory actual logging, IP handling, retention and access. No assertion that every deployment collects no IP data. |

운영 시 실제 처리 항목·목적·보유 기간·파기·권리 행사·연락처·위탁/국외 이전·아동 이용 여부를 확인해 처리방침을 완성하세요. 본 문서의 표는 실제 배포 환경에 맞게 수정해야 합니다. 회원 삭제와 보유 기간 자동화의 완전한 구현은 이 공개 작업에서 검증하지 않았습니다.

Official guidance: [개인정보보호위원회 안내서](https://pipc.go.kr/np/cop/bbs/selectBoardList.do?bbsId=BS217&mCode=D010030040), including the 2026 privacy notice writing guide. Check the current version when launching a service.

## 직접 HTTPS 인증서

내부용 인증서는 해당 PC에서 생성합니다. 공인 인증서를 선택하면 발급 대상 IP/도메인과 선택한 연락 이메일이 Let’s Encrypt에 전달되며 발급된 인증서는 공개 Certificate Transparency 기록에 남습니다. 인증서·ACME 계정·CA 개인키는 `data/https/storage`, 연결 오류와 발급 주소는 `logs/https.log`에 저장될 수 있습니다. 관리자 다운로드는 공개 CA 인증서만 제공합니다. 자세한 설정은 `docs/HTTPS.md`를 참고하세요.
