import { useMasterDataAccess } from "@/features/master-data/security/masterDataAccess";
import { CatalogSelectionProvider } from "@/shared/components/CatalogSelection";
import {
    createElement,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
} from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";

import "@ui5/webcomponents-fiori/dist/FlexibleColumnLayout.js";

import { Dialog, MessageStrip } from "@ui5/webcomponents-react";

import type {
    OrganizationNode,
    OrganizationNodeCreate,
    OrganizationNodeUpdate,
} from "../domain/organization.model";
import { useOrganizationState, ROOT_PARENT } from "../state/organization.state";
import { hasChildren, sortOrganizations } from "../utils/organization.tree";
import OrganizationSummaryPanel from "../components/OrganizationSummaryPanel";
import OrganizationsListReport from "./OrganizationsListReport";
import OrganizationObjectPage, { type OrganizationTabKey } from "./OrganizationObjectPage";
import { DeleteConfirmDialog } from "@/shared/components/DeleteConfirmDialog";
import { ModalDialogHeader } from "@/shared/components/ModalDialogHeader";
import { useUnsavedChangesGuard } from "@/shared/hooks/useUnsavedChangesGuard";
import {
    toDocumentAggregateDraftError,
    type DocumentAggregateDraftError,
} from "@/features/document";

type RouteMode = "list" | "create" | "view" | "edit";
type UiDir = "rtl" | "ltr";
type FclLayout = "OneColumn" | "TwoColumnsStartExpanded";


function useOrganizationRouteMode(): RouteMode {
    const { organizationId } = useParams();
    const location = useLocation();

    if (location.pathname.endsWith("/new")) {
        return "create";
    }

    if (location.pathname.endsWith("/edit")) {
        return "edit";
    }

    if (organizationId) {
        return "view";
    }

    return "list";
}

function mapCoreError(
    error: unknown,
    fallback: string,
    t: ReturnType<typeof useTranslation>["t"],
): string {
    const code = error instanceof Error ? error.message : undefined;
    const knownError = error as { code?: string } | null;
    const errorCode = knownError?.code ?? code;

    switch (errorCode) {
        case "PROFILE_BUSY": return t("catalogRelation.error.profileBusy");
        case "HIERARCHY_BUSY": return t("catalogRelation.error.hierarchyBusy");
        case "LOCAL_REFERENCE_NOT_ELIGIBLE":
        case "LOCAL_OWNER_NOT_ELIGIBLE": return t("catalogRelation.error.ineligible");
        case "LOCAL_INHERITED_REFERENCE_MISMATCH": return t("catalogRelation.error.sourceMismatch");
        case "LOCAL_VALIDITY_OUTSIDE_CENTRAL_VALIDITY":
        case "LOCAL_POLICY_VALIDITY_OUTSIDE_ENDPOINTS": return t("catalogRelation.error.validity");
        case "LOCAL_COMMAND_INVALID": return t("catalogRelation.invalid");
        case "LOCAL_DEPENDENCY_EXISTS":
            return t("local.subprocessTable.dependencies");
        case "LOCAL_RESTORE_REQUIRED":
        case "DUPLICATE_RELATION":
            return t("local.subprocessTable.stale");
        case "OWNER_NOT_ELIGIBLE":
        case "INVALID_OWNER_ASSIGNMENT":
        case "DUPLICATE_OWNER_ASSIGNMENT":
            return t("organization.owners.invalid");
        case "INVALID_ORGANIZATION_GLOBAL_CONTROL_SELECTION":
            return t("organization.globalControls.invalidSelection");
        case "ORGANIZATION_GLOBAL_CONTROL_UNAVAILABLE":
            return t("organization.globalControls.unavailable");
        case "BASIC_DATA_TYPE_REQUIRED":
        case "BASIC_DATA_TYPE_INACTIVE":
        case "BASIC_DATA_NOT_FOUND":
            return error instanceof Error ? error.message : t("basicData.typeRequired");
        case "ORGANIZATION_NOT_FOUND":
        case "NOT_FOUND":
            return t("organization.errors.notFound", {
                defaultValue: "آیتم موردنظر یافت نشد",
            });
        case "DUPLICATE_ORGANIZATION_CODE":
            return t("organization.errors.duplicateCode", {
                defaultValue: "کد سازمانی تکراری است",
            });
        case "PARENT_ORGANIZATION_NOT_FOUND":
        case "PARENT_NOT_FOUND":
            return t("organization.errors.parentNotFound", {
                defaultValue: "والد انتخاب‌شده یافت نشد",
            });
        case "HIERARCHY_SELF_PARENT":
        case "HIERARCHY_CYCLE":
            return t("organization.errors.invalidHierarchy", {
                defaultValue: "ساختار سلسله‌مراتبی سازمان معتبر نیست",
            });
        case "INVALID_HIERARCHY_MOVE":
            return t("organization.errors.invalidHierarchyMove", {
                defaultValue: "The destination must differ from the current parent.",
            });
        case "DEPENDENT_CHILDREN_EXIST":
        case "HAS_CHILDREN":
            return t("organization.errors.hasChildren", {
                defaultValue: "امکان حذف واحدی که زیرمجموعه دارد وجود ندارد",
            });
        case "DEPENDENT_MASTER_DATA_EXISTS":
            return t("organization.errors.hasDependencies", {
                defaultValue: "Dependent master data prevents this action.",
            });
        case "INVALID_LIFECYCLE_TRANSITION":
            return t("organization.errors.invalidLifecycleTransition", {
                defaultValue: "This lifecycle action is not valid for the current status.",
            });
        case "INVALID_LIFECYCLE_FILTER":
            return t("organization.errors.invalidLifecycleFilter", {
                defaultValue: "The selected lifecycle filter is not supported.",
            });
        case "VERSION_CONFLICT":
            return t("organization.errors.versionConflict", {
                defaultValue: "رکورد توسط کاربر دیگری تغییر کرده است. صفحه را دوباره بارگذاری کنید.",
            });
        case "DATE_RANGE_INVALID":
        case "INVALID_VALIDITY_RANGE":
            return t("organization.validation.invalidValidityRange", {
                defaultValue: "بازه اعتبار معتبر نیست",
            });
        default:
            return fallback;
    }
}

function mapError(error: unknown, fallback: string, t: ReturnType<typeof useTranslation>["t"]): string {
    const message = mapCoreError(error, fallback, t);
    const data = error && typeof error === "object" && "data" in error ? error.data : null;
    const details = data && typeof data === "object" && "details" in data && Array.isArray(data.details) ? data.details : [];
    const marker = details.find((detail: unknown): detail is string => typeof detail === "string" && detail.startsWith("relationFamily="));
    const family = marker?.slice("relationFamily=".length);
    return family && /^(L[1-9]|B1|O1)$/.test(family) ? t("catalogRelation.error.family", { family: t(`catalogRelation.family.${family}`), message }) : message;
}

function resolveUiDir(): UiDir {
    if (typeof document === "undefined") {
        return "rtl";
    }

    const htmlDir = document.documentElement.getAttribute("dir");
    if (htmlDir === "rtl" || htmlDir === "ltr") {
        return htmlDir;
    }

    const bodyDir = document.body?.getAttribute("dir") ?? document.body?.dir;
    if (bodyDir === "rtl" || bodyDir === "ltr") {
        return bodyDir;
    }

    return "rtl";
}

function useResolvedUiDir(): UiDir {
    const [dir, setDir] = useState<UiDir>(() => resolveUiDir());

    useEffect(() => {
        if (typeof document === "undefined") {
            return;
        }

        const sync = () => setDir(resolveUiDir());
        const observer = new MutationObserver(sync);

        observer.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ["dir"],
        });

        if (document.body) {
            observer.observe(document.body, {
                attributes: true,
                attributeFilter: ["dir"],
            });
        }

        return () => observer.disconnect();
    }, []);

    return dir;
}

function isOwnDialogCloseEvent(event: unknown): boolean {
    const closeEvent = event as {
        target?: EventTarget | null;
        currentTarget?: EventTarget | null;
    };

    return Boolean(
        closeEvent.target &&
            closeEvent.currentTarget &&
            closeEvent.target === closeEvent.currentTarget,
    );
}

function resolveDialogTitle(
    routeMode: RouteMode,
    t: ReturnType<typeof useTranslation>["t"],
): string {
    if (routeMode === "create") {
        return t("organization.create.title", { defaultValue: "ایجاد سازمان" });
    }

    if (routeMode === "edit") {
        return t("organization.edit.title", { defaultValue: "ویرایش سازمان" });
    }

    if (routeMode === "view") {
        return t("organization.view.title", { defaultValue: "نمایش سازمان" });
    }

    return "";
}

export default function OrganizationsFclShellPage() {
    const { t } = useTranslation();
    const { manage } = useMasterDataAccess("ORGANIZATION");
    const navigate = useNavigate();
    const location = useLocation();
    const { organizationId } = useParams();

    const routeMode = useOrganizationRouteMode();
    const appDir = useResolvedUiDir();
    const nodesById = useOrganizationState((state) => state.nodesById);
    const loading = useOrganizationState((state) => state.loading);
    const loadChildren = useOrganizationState((state) => state.loadChildren);
    const createNode = useOrganizationState((state) => state.createNode);
    const updateNode = useOrganizationState((state) => state.updateNode);
    const removeNode = useOrganizationState((state) => state.removeNode);

    const [searchText, setSearchText] = useState("");
    const [pageError, setPageError] = useState<string | null>(null);
    const [objectError, setObjectError] = useState<string | null>(null);
    const [documentAggregateError, setDocumentAggregateError] = useState<DocumentAggregateDraftError | null>(null);
    const [deleteCandidate, setDeleteCandidate] = useState<OrganizationNode | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [objectActiveTab, setObjectActiveTab] =
        useState<OrganizationTabKey>("general");
    const [selectedTreeId, setSelectedTreeId] = useState<string | null>(null);
    const [treeExpansionAnchorId, setTreeExpansionAnchorId] = useState<string | null>(null);
    const [generalInformationDirty, setGeneralInformationDirty] = useState(false);
    const [documentDirty, setDocumentDirty] = useState(false);
    const [localDirty, setLocalDirty] = useState(false);
    const [leaveConfirmationOpen, setLeaveConfirmationOpen] = useState(false);
    const pendingLeaveActionRef = useRef<(() => void) | null>(null);
    const objectPageDirty = generalInformationDirty || documentDirty || localDirty;
    const { blocker, runWithNavigationBypass } = useUnsavedChangesGuard(objectPageDirty);

    const requestObjectPageLeave = useCallback((action: () => void) => {
        if (!objectPageDirty) {
            action();
            return;
        }
        pendingLeaveActionRef.current = action;
        setLeaveConfirmationOpen(true);
    }, [objectPageDirty]);

    const stayOnObjectPage = useCallback(() => {
        if (blocker.state === "blocked") blocker.reset();
        pendingLeaveActionRef.current = null;
        setLeaveConfirmationOpen(false);
    }, [blocker]);

    const confirmObjectPageLeave = useCallback(() => {
        const action = pendingLeaveActionRef.current;
        pendingLeaveActionRef.current = null;
        setLeaveConfirmationOpen(false);
        setGeneralInformationDirty(false);
        setDocumentDirty(false);
        setLocalDirty(false);
        if (blocker.state === "blocked") blocker.proceed();
        else if (action) runWithNavigationBypass(action);
    }, [blocker, runWithNavigationBypass]);

    useEffect(() => () => {
        useOrganizationState.getState().reset();
    }, []);

    const items = useMemo(() => sortOrganizations(Object.values(nodesById)), [nodesById]);
    const selectedRouteItem = organizationId ? nodesById[organizationId] ?? null : null;
    const selectedTreeItem = selectedTreeId ? nodesById[selectedTreeId] ?? null : null;

    const queryParentId = useMemo(() => {
        const searchParams = new URLSearchParams(location.search);
        return searchParams.get("parentId");
    }, [location.search]);

    const objectTabScopeKey = useMemo(() => {
        if (routeMode === "create") {
            return `create:${queryParentId ?? "root"}`;
        }

        return `org:${organizationId ?? "none"}`;
    }, [organizationId, queryParentId, routeMode]);

    useEffect(() => {
        void loadChildren(ROOT_PARENT).catch((error: unknown) => {
            setPageError(
                mapError(
                    error,
                    t("organization.errors.loadList", {
                        defaultValue: "خطا در بارگذاری واحدهای سازمانی",
                    }),
                    t,
                ),
            );
        });
    }, [loadChildren, t]);

    useEffect(() => {
        setGeneralInformationDirty(false);
        setDocumentDirty(false);
        setLocalDirty(false);
    }, [objectTabScopeKey]);

    useEffect(() => {
        const requested = new URLSearchParams(location.search).get("tab");
        const tabs: OrganizationTabKey[] = ["general", "subprocesses", "risks", "controls", "globalControls",
            "regulations", "objectives", "businessObjectives", "policies", "owners", "documents"];
        const next = tabs.includes(requested as OrganizationTabKey)
            ? requested as OrganizationTabKey : "general";
        setObjectActiveTab((current) => current === next ? current : next);
    }, [location.search]);

    const treeSelectedId = useMemo(() => {
        if (routeMode === "create") {
            return queryParentId ?? selectedTreeId;
        }

        if (routeMode === "view" || routeMode === "edit") {
            return organizationId ?? selectedTreeId;
        }

        return selectedTreeId;
    }, [organizationId, queryParentId, routeMode, selectedTreeId]);

    const treeExpansionAnchorIdValue = useMemo(() => {
        if (routeMode === "create") {
            return queryParentId ?? selectedTreeId ?? treeExpansionAnchorId;
        }

        if (routeMode === "view" || routeMode === "edit") {
            return organizationId ?? selectedTreeId ?? treeExpansionAnchorId;
        }

        return selectedTreeId ?? treeExpansionAnchorId;
    }, [
        organizationId,
        queryParentId,
        routeMode,
        selectedTreeId,
        treeExpansionAnchorId,
    ]);

    const handleSelect = useCallback((id: string) => {
        setPageError(null);
        setSelectedTreeId(id);
        setTreeExpansionAnchorId(id);
    }, []);

    const handleShow = useCallback(
        (id: string) => {
            const show = () => {
                setObjectError(null);
                setDocumentAggregateError(null);
                setSelectedTreeId(id);
                setTreeExpansionAnchorId(id);
                navigate(`/organizations/${id}`);
            };
            if (routeMode === "create" || (organizationId && organizationId !== id)) {
                requestObjectPageLeave(show);
            } else {
                show();
            }
        },
        [navigate, organizationId, requestObjectPageLeave, routeMode],
    );

    const handleCreate = useCallback(() => {
        requestObjectPageLeave(() => {
            setObjectError(null);
            setDocumentAggregateError(null);
            if (selectedTreeId) {
                setTreeExpansionAnchorId(selectedTreeId);
                navigate(`/organizations/new?parentId=${encodeURIComponent(selectedTreeId)}`);
                return;
            }
            navigate("/organizations/new");
        });
    }, [navigate, requestObjectPageLeave, selectedTreeId]);

    const handleEdit = useCallback(
        (id?: string) => {
            const targetId = id ?? organizationId ?? selectedTreeId;

            if (!targetId) {
                return;
            }

            const edit = () => {
                setObjectError(null);
                setDocumentAggregateError(null);
                setSelectedTreeId(targetId);
                setTreeExpansionAnchorId(targetId);
                const params = targetId === organizationId ? new URLSearchParams(location.search) : new URLSearchParams();
                params.set("tab", objectActiveTab);
                navigate({ pathname: `/organizations/${targetId}/edit`, search: params.toString() });
            };
            if (localDirty || routeMode === "create" || (organizationId && organizationId !== targetId)) {
                requestObjectPageLeave(edit);
            } else {
                edit();
            }
        },
        [localDirty, location.search, navigate, objectActiveTab, organizationId, requestObjectPageLeave, routeMode, selectedTreeId],
    );

    const handleCancel = useCallback(() => {
        requestObjectPageLeave(() => {
            setObjectError(null);
            setDocumentAggregateError(null);
            const currentAnchorId = routeMode === "create"
                ? queryParentId ?? selectedTreeId
                : organizationId ?? selectedTreeId;
            if (currentAnchorId) {
                setSelectedTreeId(currentAnchorId);
                setTreeExpansionAnchorId(currentAnchorId);
            }
            navigate("/organizations");
        });
    }, [navigate, organizationId, queryParentId, requestObjectPageLeave, routeMode, selectedTreeId]);

    const handleSubmitCreate = useCallback(
        async (payload: OrganizationNodeCreate | OrganizationNodeUpdate): Promise<boolean> => {
            try {
                setSubmitting(true);
                setObjectError(null);
                setDocumentAggregateError(null);

                const createPayload = payload as OrganizationNodeCreate;
                const result = await createNode(createPayload);
                setSelectedTreeId(result.entityId);
                setTreeExpansionAnchorId(createPayload.parentOrganizationId ?? result.entityId);
                setGeneralInformationDirty(false);
                setDocumentDirty(false);
                runWithNavigationBypass(() => navigate({ pathname: `/organizations/${result.entityId}`, search: new URLSearchParams({ tab: objectActiveTab }).toString() }, { replace: true }));
                return true;
            } catch (error) {
                setDocumentAggregateError(toDocumentAggregateDraftError(error));
                setObjectError(
                    mapError(
                        error,
                        t("organization.errors.create", {
                            defaultValue: "خطا در ایجاد واحد سازمانی",
                        }),
                        t,
                    ),
                );
                return false;
            } finally {
                setSubmitting(false);
            }
        },
        [createNode, navigate, objectActiveTab, runWithNavigationBypass, t],
    );

    const handleSubmitUpdate = useCallback(
        async (payload: OrganizationNodeCreate | OrganizationNodeUpdate): Promise<boolean> => {
            const target = selectedRouteItem;
            if (!target) {
                return false;
            }

            try {
                setSubmitting(true);
                setObjectError(null);
                setDocumentAggregateError(null);

                const updatePayload = payload as OrganizationNodeUpdate;
                await updateNode(target.id, updatePayload);
                setSelectedTreeId(target.id);
                setTreeExpansionAnchorId(updatePayload.parentOrganizationId ?? target.id);
                setGeneralInformationDirty(false);
                setDocumentDirty(false);
                const params = new URLSearchParams(location.search);
                params.set("tab", objectActiveTab);
                runWithNavigationBypass(() => navigate({ pathname: `/organizations/${target.id}`, search: params.toString() }, { replace: true }));
                return true;
            } catch (error) {
                setDocumentAggregateError(toDocumentAggregateDraftError(error));
                setObjectError(
                    mapError(
                        error,
                        t("organization.errors.update", {
                            defaultValue: "خطا در بروزرسانی واحد سازمانی",
                        }),
                        t,
                    ),
                );
                return false;
            } finally {
                setSubmitting(false);
            }
        },
        [location.search, navigate, objectActiveTab, runWithNavigationBypass, selectedRouteItem, t, updateNode],
    );

    const requestDelete = useCallback(
        (id: string) => {
            const target = nodesById[id];

            if (!target) {
                setPageError(
                    t("organization.errors.notFound", {
                        defaultValue: "آیتم یافت نشد",
                    }),
                );
                return;
            }

            if (hasChildren(items, id)) {
                setPageError(
                    t("organization.errors.hasChildren", {
                        defaultValue: "امکان حذف واحدی که زیرمجموعه دارد وجود ندارد",
                    }),
                );
                return;
            }

            setDeleteCandidate(target);
        },
        [items, nodesById, t],
    );

    const handleConfirmDelete = useCallback(async () => {
        if (!deleteCandidate) {
            return;
        }

        try {
            setSubmitting(true);
            setPageError(null);

            const parentId = deleteCandidate.parentOrganizationId ?? null;

            await removeNode(deleteCandidate.id, { version: deleteCandidate.version });
            setDeleteCandidate(null);

            if (parentId) {
                setSelectedTreeId(parentId);
                setTreeExpansionAnchorId(parentId);
                navigate("/organizations");
                return;
            }

            setSelectedTreeId(null);
            setTreeExpansionAnchorId(null);
            navigate("/organizations");
        } catch (error) {
            setPageError(
                mapError(
                    error,
                    t("organization.errors.delete", {
                        defaultValue: "خطا در حذف واحد سازمانی",
                    }),
                    t,
                ),
            );
        } finally {
            setSubmitting(false);
        }
    }, [deleteCandidate, navigate, removeNode, t]);

    const createInitialValue = useMemo<OrganizationNode | null>(() => {
        if (routeMode !== "create") {
            return null;
        }

        return {
            id: "",
            code: "",
            name: "",
            organizationType: "OTHER",
            parentOrganizationId: queryParentId,
            displayLabel: "",
            status: "ACTIVE",
            location: null,
            description: null,
            validFrom: "",
            validTo: "",
            version: 0,
        };
    }, [queryParentId, routeMode]);

    const showModal = routeMode === "create" || routeMode === "view" || routeMode === "edit";

    const handleObjectDialogClose = useCallback(
        (event: unknown) => {
            if (!isOwnDialogCloseEvent(event) || !showModal) {
                return;
            }

            handleCancel();
        },
        [handleCancel, showModal],
    );

    const objectMode = routeMode === "create" ? "create" : routeMode === "edit" ? "edit" : "view";

    const objectValue = routeMode === "create"
        ? createInitialValue
        : selectedRouteItem;

    const fclLayout: FclLayout = selectedTreeItem
        ? "TwoColumnsStartExpanded"
        : "OneColumn";

    const slotContainerStyle = useMemo<CSSProperties>(
        () => ({
            height: "100%",
            minWidth: 0,
            maxWidth: "100%",
            boxSizing: "border-box",
            padding: 0,
            overflow: "hidden",
            direction: appDir,

        }),
        [appDir],
    );

    const frameStyle: CSSProperties = { height: "100%", minHeight: 0, minWidth: 0, maxWidth: "100%", overflow: "auto", boxSizing: "border-box" };

    const dialogContentStyle = useMemo<CSSProperties>(
        () => ({
            width: "100%",
            minWidth: 0,
            maxWidth: "100%",
            direction: appDir,
            boxSizing: "border-box",
            padding: "0.25rem",
        }),
        [appDir],
    );

    const listColumn = createElement(
        "div",
        {
            slot: "startColumn",
            dir: appDir,
            style: slotContainerStyle,
        },
        <div style={frameStyle}>
            <OrganizationsListReport
                items={items}
                selectedId={treeSelectedId}
                expansionAnchorId={treeExpansionAnchorIdValue}
                searchText={searchText}
                busy={loading || submitting}
                error={!showModal ? pageError : null}
                onErrorClose={() => setPageError(null)}
                onSearchTextChange={setSearchText}
                onCreate={handleCreate}
                onShow={handleShow}
                onDelete={requestDelete}
                onSelect={handleSelect}
            />
        </div>,
    );

    const midColumn = selectedTreeItem
        ? createElement(
              "div",
              {
                  slot: "midColumn",
                  dir: appDir,
                  style: slotContainerStyle,
              },
              <div style={frameStyle}>
                  <OrganizationSummaryPanel
                      value={selectedTreeItem}
                      allItems={items}
                      busy={loading || submitting}
                      error={!showModal ? pageError : null}
                      onErrorClose={() => setPageError(null)}
                      onEdit={handleEdit}
                      onCancel={() => {
                          setSelectedTreeId(null);
                          setTreeExpansionAnchorId(null);
                      }}
                  />
              </div>,
          )
        : null;

    const dialogTitle = resolveDialogTitle(routeMode, t);

    const bulkDeleteItems = items.map((row) => ({ key: row.id, parentKey: row.parentOrganizationId, label: `${row.code} — ${row.displayLabel || row.name}`,
      remove: () => removeNode(row.id, { version: row.version }) }));

    return (
        <CatalogSelectionProvider items={bulkDeleteItems} enabled={manage} busy={loading || submitting}
            onBusyChange={setSubmitting} reload={() => useOrganizationState.getState().refresh()} mapError={(error) => mapError(error, t("organization.errors.delete"), t)} beforeDelete={requestObjectPageLeave}
            onDeleted={(keys) => {
              if (selectedTreeId && keys.has(selectedTreeId)) { setSelectedTreeId(null); }
              if (treeExpansionAnchorId && keys.has(treeExpansionAnchorId)) setTreeExpansionAnchorId(null);
              if (organizationId && keys.has(organizationId)) navigate("/organizations");
            }}>
            {createElement(
                "ui5-flexible-column-layout",
                {
                    layout: fclLayout,
                    dir: appDir,
                    "disable-resizing": true,
                    style: {
                        height: "calc(100vh - 10rem)",
                        minHeight: "36rem",
                        display: "block",
                    },
                },
                listColumn,
                midColumn,
            )}

            <Dialog
                open={showModal}
                accessibleName={dialogTitle}
                className="organizationObjectDialog catalogObjectDialog"
                onClose={handleObjectDialogClose}
            >
                <ModalDialogHeader title={dialogTitle} onClose={handleObjectDialogClose} />
                <div data-catalog-dialog-content className="organizationObjectDialogContent" style={dialogContentStyle}>
                    {objectMode === "create" || objectValue ? (
                        <OrganizationObjectPage
                            key={routeMode === "create" ? objectTabScopeKey : `org:${objectValue?.id ?? "none"}:${objectMode}`}
                            mode={objectMode}
                            allItems={items}
                            value={objectValue}
                            activeTab={objectActiveTab}
                            busy={loading || submitting}
                            error={objectError}
                            documentAggregateError={documentAggregateError}
                            onErrorClose={() => setObjectError(null)}
                            onSubmit={
                                objectMode === "create"
                                    ? handleSubmitCreate
                                    : handleSubmitUpdate
                            }
                            onCancel={handleCancel}
                            onEdit={() => handleEdit()}
                            onActiveTabChange={(tab) => {
                                setObjectActiveTab(tab);
                                const params = new URLSearchParams(location.search);
                                params.set("tab", tab);
                                if (tab !== objectActiveTab) {
                                    params.delete("localSection");
                                    params.delete("localRowId");
                                    params.delete("policyTargetId");
                                }
                                runWithNavigationBypass(() => navigate({
                                    pathname: location.pathname,
                                    search: params.toString(),
                                }));
                            }}
                            onDirtyChange={setGeneralInformationDirty}
                            onDocumentDirtyChange={setDocumentDirty}
                            onLocalDirtyChange={setLocalDirty}
                            onLocalNavigation={(params) => runWithNavigationBypass(() => navigate({
                                pathname: location.pathname,
                                search: params.toString(),
                            }))}
                        />
                    ) : (
                        <MessageStrip design="Information" hideCloseButton>
                            {t("organization.object.notFound", {
                                defaultValue: "سازمان انتخاب‌شده یافت نشد.",
                            })}
                        </MessageStrip>
                    )}
                </div>
            </Dialog>

            <DeleteConfirmDialog
                open={leaveConfirmationOpen || blocker.state === "blocked"}
                title={t("common.unsavedChanges.title", {
                    defaultValue: "Unsaved changes",
                })}
                message={t("common.unsavedChanges.message", {
                    defaultValue: "General Information or Document changes have not been saved. Leave and discard them?",
                })}
                confirmText={t("common.unsavedChanges.leave", { defaultValue: "Leave" })}
                cancelText={t("common.unsavedChanges.stay", { defaultValue: "Stay" })}
                loading={false}
                onClose={stayOnObjectPage}
                onConfirm={confirmObjectPageLeave}
            />

            <DeleteConfirmDialog
                open={Boolean(deleteCandidate)}
                title={t("organization.delete.title", {
                    defaultValue: "حذف واحد سازمانی",
                })}
                message={t("organization.delete.confirm", {
                    defaultValue: "آیا از حذف «{{title}}» مطمئن هستید؟",
                    title: deleteCandidate?.displayLabel ?? deleteCandidate?.code ?? "",
                })}
                confirmText={t("common.delete", { defaultValue: "حذف" })}
                cancelText={t("common.cancel", { defaultValue: "انصراف" })}
                loading={submitting}
                onClose={() => setDeleteCandidate(null)}
                onConfirm={() => {
                    requestObjectPageLeave(() => {
                        void handleConfirmDelete();
                    });
                }}
            />

        </CatalogSelectionProvider>
    );
}
