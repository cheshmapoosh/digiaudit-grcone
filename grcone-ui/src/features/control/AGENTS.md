# AGENTS.md — Central Control UI

This file applies to `grcone-ui/src/features/control`.

Use `grcone-docs/master-data/accepted-corrections/2026-08-17-central-control-design.md` as the authoritative accepted correction for this feature.

## Durable UX rules

- Present Control Group and Control in one mixed hierarchy, following the established Policy Group/Policy interaction pattern without creating a generic catalog framework.
- Control Group is categorization only. Group may nest under Group; Control is categorized by one Group in the current UI. Existing ungrouped controls remain readable for upgrade compatibility.
- Control Group modals use the same object-summary header pattern as Policy Group modals.
- Create menu always renders both `گروه کنترل` and `کنترل`; invalid choices are disabled. No selection enables Group only; Group selection enables Group and Control; Control selection creates siblings in the selected Control's group context.
- Create uses the Control Group from the tree context. Edit retains the stored group or parent. In both modes the header shows that context.
- Direct Control creation from a Subprocess defaults to the sole available Control Group. When several groups are available, General Information requires selecting one by code or title using UI5 SelectDialog. When no group is available, the dialog asks the user to create a Control Group first.
- Control tab order is: `اطلاعات کلی`, `زیرفرآیندها`, `قوانین`, `الزام‌ها`, `ریسک‌ها`, `گروه حساب‌ها`, `اهداف کنترل`, `مستندات`.
- Risks, Requirements and Control Objectives use typed Control-owned Assignment drafts in Create/Edit and read-only views. The Laws tab shows a read-only projection of the laws behind the linked Requirement drafts and saved links. The main Control Save persists the Requirement links.
- Do not show `برنامه عملکرد`.
- Use the exact Persian labels `حوزه‌های کنترلی`, `محرک اجرا`, `شرح رخداد`, and `تناوب اجرا`.
- Render `حوزه‌های کنترلی` with UI5 `MultiComboBox`; keep it full-row and use application-translated select-all/clear-selection actions instead of exposing untranslated built-in UI5 text.
- `شرح رخداد` is enabled only when `محرک اجرا = رخداد`; `تناوب اجرا` is enabled only for the date/time trigger.
- Keep the shared `DocumentManager` in the Documents tab. It owns the temp-upload/finalize-on-parent-save flow and uses UI5 `FileUploader`.
- Show Test Plan disabled in this slice. Do not persist a placeholder or free-text value.
- Show system-owned `تاریخ ایجاد` read-only, plus editable `تاریخ اعتبار از` and `تاریخ اعتبار تا`; render the two validity dates in one desktop form row and do not introduce a generic `تاریخ اعتبار` field.
- A closed Control/Control Group dialog must not keep a mounted draft that can report stale dirty state. Remount object content per modal type/mode/entity as Policy does.
- In Control Create, users with both Control and Process manage access may choose one active Subprocess. A Create opened from a Subprocess uses that Subprocess. Both paths use the existing initialSubprocess aggregate field. Existing Controls display the read-only inverse Subprocess projection. Assignment tabs use direct central definitions; never add Coverage fields to Control Save.

## Main-page display ordering (2026-10-28)

Follow `grcone-docs/master-data/accepted-corrections/2026-10-28-main-catalog-display-order.md`. The explicit owner approval supersedes earlier no-drag rules only on main Governance trees. Sibling-only native UI5 dragging saves independent display ranks under the existing hierarchy Guard and one CENTRAL Revision; new inserts appear first. Modals, value helps and relationship tabs keep their existing sorting and have no ordering provider.
