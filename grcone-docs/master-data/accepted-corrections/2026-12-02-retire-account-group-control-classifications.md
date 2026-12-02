# Retire the Account Group Control classifications

The Account Group modal offers General Information, Risks, and Documents. The Control and Control Objective modals no longer show the inverse Account Groups tabs. The Subprocess Account Groups projection is retired because it depended on the same two classifications.

The new application removes the classification commands, read endpoints, dependency queries, and persistence mappings. Account Group Save still uses ACCOUNT_GROUP and adds RISK when it changes Risk Template assignments. Control Save keeps CONTROL and the Guard union required by its remaining Assignments and optional initial Subprocess. Control Objective Save keeps the existing Risk and initial Subprocess Guard unions. Each save keeps its existing transaction and CENTRAL Revision boundary.

For an upgrade, let the new release apply Flyway to the database containing the previous release data. V1207 drops central_control_account_group and central_control_objective_account_group, including their relationship rows. The migration targets only those tables. It leaves the Account Group, Control, and Control Objective catalogs, direct Risk Template assignments, Subprocess Scopes, documents, and existing Revision rows in place. The earlier migration files retain their original checksums, and the previous application should stay offline after the schema upgrade.

The two old Revision entity codes still decode existing history. The old Document Link codes remain readable for stored legacy references and are unavailable as public targets. Those reserved targets had no Document runtime in the previous release.
