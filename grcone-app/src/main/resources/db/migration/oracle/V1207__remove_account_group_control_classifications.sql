-- Remove the two obsolete relationships after their runtime consumers have been retired.
-- Catalog definitions, Risk Template assignments, documents, and Revision history remain readable.
drop table central_control_account_group;
drop table central_control_objective_account_group;
