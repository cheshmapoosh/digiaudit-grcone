# Organization Global Control assignments

The Organization modal adds a Global Controls tab after Controls. In Create and Edit, the catalog picker stages the desired set of existing Global Controls for the selected Organization. New selections must be active in the current profile. A previously assigned inactive control can remain assigned or be removed. The main Organization Save commits the selection. Viewing assignments requires Organization view and Control view. Changing assignments requires Organization manage and Control view.

Organization Create and Update accept an optional `globalControlIds` array. Omitting it leaves the set untouched. Sending an empty array removes the existing assignments. Organization reads and aggregate Save return the assigned control IDs, codes, names, and statuses as `globalControls`. The update checks the Organization version before applying the selection.

`V1206` adds `organization_global_control_assignment` with composite profile-owned foreign keys and a unique pair across active and deleted rows. Removing an assignment soft-deletes the pair. Reselecting a deleted pair restores the same assignment ID. An active assignment blocks deletion of either endpoint. The Organization transaction writes each changed pair to the owner-first CENTRAL Revision as `ORGANIZATION_GLOBAL_CTRL_ASG`.

Organization Save locks the profile administration row and the complete lexical Guard union before hierarchy reads. A submitted Global Control selection adds `GLOBAL_CONTROL` to the required `ORGANIZATION` Guard and any Guards acquired for other drafts. The command locks touched Global Control rows by ID before writing assignment rows. Organization Delete and Global Control Delete each check for active assignments under their existing Guards.
