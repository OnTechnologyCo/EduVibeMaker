# Publication review / 공개 검토

Review date: 2026-10-10. Scope: the selected public source snapshot, its packaged assets, and language changes. This is a technical rights-risk review, not a legal opinion, ownership certificate or worldwide clearance.

## 공개본의 구성 / Public scope

Only `ludo`, `mahjong`, `block-puzzle`, `mini-factory`, `mini-kart` and `point-wing` are included. Existing file inventories describe their procedural graphics, synthesized sound and identified libraries. Installer defaults remain the first three games. Preserve the per-game credits and manifests.

Fourteen other games and related packages, staging copies, vendor tools, screenshots and historical reports are excluded. This precaution reflects commercial-game similarity concerns and incomplete file-level rights records; it is not a finding that every excluded title infringes. The full original source and Git history are retained privately. The public repository starts with an unrelated, clean Git root rather than publishing the old commit objects. See [EXCLUDED_GAMES.md](EXCLUDED_GAMES.md).

## 해결한 공개 위험 / Publication changes

- Added explicit source availability terms while retaining the existing commercial/device license policy; no arbitrary MIT/CC0 relicensing.
- Preserved the full MIT notice for the selected three.js files, and retained Node runtime notices for authorized builds. File/version checks are recorded separately.
- Removed runtime data, captured deployment inventories, issuer secrets, generated license sources and build artifacts from the public file selection.
- Replaced the image-based manual with a Korean/English text manual so old game screenshots are not published.
- Added security, privacy inventory and contribution instructions. Language preferences preserve input and existing conversations; new AI explanations follow the selected language.

## 남아 있는 검토 / Remaining issues

| Topic | Finding and next requirement |
| --- | --- |
| Authorship and AI | Current procedural code and asset records are useful evidence but do not establish every historical author's agreement. Confirm employee/contractor assignments and permission for any outside contribution; retain prompts and creation records privately where available. AI-assisted output is not automatically exclusive or infringement-free. |
| Game expression and branding | Independent code or a new name alone does not settle similarity of creative graphics, audiovisual composition or distinctive UI. Retained games still require a comparative rights review for commercial release, plus title/logo trademark and any relevant patent checks. This review does not claim that traditional rules clear every visual implementation. |
| Public source vs. permission | Public inspection and GitHub forks do not mean a general commercial reuse license. The root notice expressly preserves third-party component licenses and lawful/platform rights. |
| Rating and distribution | Public source hosting is not treated here as proof of a rating exemption. Before supplying playable games or installers to the public in Korea, confirm the applicable rating route or exemption and any business registration obligations with the competent authority. No rating number is invented. |
| Members and external AI | Complete an operator-specific privacy notice and consent/retention/deletion process; assess real overseas AI transfers. The repository's privacy inventory is not a live-service policy. |
| Commerce and children | The current shop is test-only with no actual charges. Before adding live payments, review consumer disclosures, refunds, age/guardian requirements and payment provider agreements. No payment integration or statutory compliance certification is claimed. |
| License secret design | Issuer material is excluded, but a secret linked into a client verifier may be recoverable from distributed binaries. Public source publication does not resolve that architecture. |

**법적 문제가 전혀 없다고 보증할 수 없습니다.** 권리 기록을 확인한 범위와 미확인 범위를 위와 같이 구분했습니다. 실제 게임 배포·유료 서비스 전에는 필요한 전문 검토와 운영 의무를 완료해야 합니다.

## 근거 / Primary references

- [한국저작권보호원: 불법 게임 및 게임 저작권 침해 대응 안내서](https://www.kcopa.or.kr/download.do?uuid=88ffd019-7496-449c-8fd7-2efcbf5c01fa.pdf), game expression and creative arrangement discussion, pp. 13–16. The guide supports a cautious comparative review; it does not decide this project's rights.
- [GitHub licensing documentation](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository): public view/fork rights and the distinction from an open-source license.
- [GitHub history-removal guidance](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository): old clones/commit objects and cached references can survive a rewrite. The public snapshot uses a separate repository and history.
- [게임물관리위원회](https://www.grac.or.kr/) and [게임산업진흥에 관한 법률](https://www.law.go.kr/법령/게임산업진흥에관한법률): consult the current rules for the intended distribution.
- [개인정보보호위원회 current guidance](https://pipc.go.kr/np/cop/bbs/selectBoardList.do?bbsId=BS217&mCode=D010030040): operator-specific privacy notices and actual handling practices.

The two PNG card covers (Mini Kart and Point Wing) are retained as renders of the corresponding project game. Their original production methods and exact hashes are recorded in the per-game manifests and the release profile. This does not establish an exclusive copyright claim over AI-assisted work.
