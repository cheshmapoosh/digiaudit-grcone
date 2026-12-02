# AGENTS.md - backend account group master data

## Scope
Applies to the backend account group feature under `modules/masterdata/accountgroup`.

## Feature purpose
Account groups are hierarchical master data nodes that can include assertions, linked objectives, account ranges, and risk references.

## Rules
- Preserve tree behavior using `parentId`; prevent invalid parent references and cycles.
- Keep account group code/title/status validation consistent with other master data features.
- Store structured lists through the existing value/converter pattern; do not replace them with untyped JSON strings.
- Keep API base path `/api/account-groups` aligned with the UI repository.
- Keep delete behavior safe: validate children and dependent references before removal.
- Current Central Account Group rules are in grcone-docs/master-data/accepted-corrections/2026-12-02-retire-account-group-control-classifications.md and the Account Group–Risk Template section of the implementation contract. Create/Update use ACCOUNT_GROUP and add RISK for Risk Template assignment drafts.

## Verification
- Run `./mvnw -Dskip.ui=true test` from `grcone-app`.
- If DTOs change, update `grcone-ui/src/features/account-group`.
