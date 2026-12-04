import { CatalogFormGrid } from "@/shared/components/CatalogFormGrid";
import { useBasicDataOptions } from "@/features/basic-data";
import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
} from "react";
import { useTranslation } from "react-i18next";
import {
    Button,
    FileUploader,
    Select,
    Option,
    Label,
    Input,
    MessageStrip,
    ObjectStatus,
    Table,
    TableCell,
    TableHeaderCell,
    TableHeaderRow,
    TableRow,
    Text,
    Title,
    UploadCollection,
    UploadCollectionItem,
} from "@ui5/webcomponents-react";

import type {
    DocumentAggregateDraftError,
    DocumentLinkSummary,
    DocumentLinkTargetType,
    DocumentTemporaryUpload,
    ParentSaveDocumentDraftState,
} from "../domain/document.model";
import { getDocumentTargetKey, useDocumentState } from "../state/document.state";
import { DeleteConfirmDialog } from "@/shared/components/DeleteConfirmDialog";
import { formatPersianDate } from "@/shared/utils/date.utils";
import { HttpError } from "@/shared/infra/http.client";
import "./document-upload.css";

export interface DocumentManagerProps {
    targetType: DocumentLinkTargetType;
    targetId: string | null;
    readOnly?: boolean;
    /** Controls mutation actions; existing authorized links remain downloadable. */
    showActions?: boolean;
    busy?: boolean;
    title?: string;
    saveFirstMessage?: string;
    onPendingUploadsChange?: (hasPendingUploads: boolean) => void;
    onDirtyChange?: (dirty: boolean) => void;
    persistenceMode?: "STANDALONE" | "PARENT_SAVE";
    onDraftStateChange?: (state: ParentSaveDocumentDraftState) => void;
    draftResetKey?: string | number;
    aggregateError?: DocumentAggregateDraftError | null;
}

type UploadFlowState =
    | "SELECTED"
    | "UPLOADING"
    | "UPLOADED"
    | "FINALIZING";

type UploadFailureState =
    | "UPLOAD_FAILED"
    | "FINALIZATION_FAILED"
    | "EXPIRED"
    | "ACCESS_DENIED"
    | "REUPLOAD_REQUIRED"
    | "VERSION_CONFLICT"
    | "DUPLICATE_VERSION";

interface UploadFlowItem {
    id: string;
    file?: File;
    fileName: string;
    progress: number;
    state: UploadFlowState;
    failureState?: UploadFailureState;
    tempUploadId?: string;
    expiresAt?: string;
    existingDocument?: DocumentLinkSummary;
    error?: string;
    title: string;
    documentTypeId: string;
}

type ActionMessageDesign = "Information" | "Positive" | "Negative";

interface ActionMessage {
    design: ActionMessageDesign;
    text: string;
}

const PANEL_STYLE: CSSProperties = {
    display: "grid",
    alignContent: "start",
    gap: "var(--sapContent_Space_Tiny)",
    minWidth: 0,
    padding: "var(--sapContent_Space_Small)",
};

const HEADER_STYLE: CSSProperties = {
    display: "flex",
    justifyContent: "space-between",
    gap: "1rem",
    alignItems: "flex-start",
    flexWrap: "wrap",
};

const HEADER_TEXT_STYLE: CSSProperties = {
    display: "grid",
    gap: "0.35rem",
    minWidth: 0,
};

const ACTIONS_STYLE: CSSProperties = {
    display: "inline-flex",
    gap: "0.35rem",
    flexWrap: "wrap",
};

const TITLE_INPUT_STYLE: CSSProperties = {
    minWidth: "12rem",
    width: "100%",
};

const UPLOAD_ITEM_STYLE: CSSProperties = {
    display: "grid",
    gap: "var(--sapContent_Space_Tiny)",
    width: "100%",
    minWidth: 0,
};

const UPLOAD_ITEM_ACTIONS_STYLE: CSSProperties = {
    display: "flex",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: "var(--sapContent_Space_Tiny)",
    flexWrap: "wrap",
};

const NONE_TEXT = "-";
const FALLBACK_PROGRESS_INTERVAL_MS = 300;
const FALLBACK_PROGRESS_MAX = 90;
const FALLBACK_PROGRESS_STEP = 5;

function createUploadRowId(): string {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID();
    }

    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function readInputValue(event: unknown): string {
    return (event as { target?: { value?: string } }).target?.value ?? "";
}

function filesFromChangeEvent(event: unknown): File[] {
    const changeEvent = event as {
        detail?: { files?: FileList | null };
        target?: { value?: string };
    };

    if (changeEvent.target) {
        changeEvent.target.value = "";
    }

    return Array.from(changeEvent.detail?.files ?? []);
}

function formatFileSize(sizeBytes?: number): string {
    if (typeof sizeBytes !== "number" || sizeBytes < 0) {
        return NONE_TEXT;
    }

    if (sizeBytes === 0) {
        return "0 B";
    }

    const units = ["B", "KB", "MB", "GB"];
    let size = sizeBytes;
    let unitIndex = 0;

    while (size >= 1024 && unitIndex < units.length - 1) {
        size /= 1024;
        unitIndex += 1;
    }

    const precision = unitIndex === 0 ? 0 : 1;
    return `${size.toFixed(precision)} ${units[unitIndex]}`;
}

function displayText(value?: string | null): string {
    const trimmed = value?.trim();
    return trimmed ? trimmed : NONE_TEXT;
}

function normalizeProgress(progress: number | undefined): number {
    if (typeof progress !== "number" || Number.isNaN(progress)) {
        return 0;
    }

    return Math.max(0, Math.min(100, Math.round(progress)));
}

function normalizeVisibleProgress(progress: number): number {
    return Math.max(1, normalizeProgress(progress));
}

function isExpired(expiresAt?: string): boolean {
    return Boolean(expiresAt && Date.parse(expiresAt) <= Date.now());
}

function isPendingUpload(item: UploadFlowItem): boolean {
    if (item.failureState === "EXPIRED" || isExpired(item.expiresAt)) {
        return false;
    }

    return item.state === "SELECTED"
        || item.state === "UPLOADING"
        || item.state === "UPLOADED"
        || item.state === "FINALIZING";
}

function initialTitle(fileName: string): string {
    const withoutExtension = fileName.replace(/\.[^.]+$/, "").trim();
    return withoutExtension || fileName;
}

function deriveFailureState(error: unknown, expiresAt?: string): UploadFailureState {
    if (isExpired(expiresAt)) {
        return "EXPIRED";
    }

    if (error instanceof HttpError && (error.status === 401 || error.status === 403)) {
        return "ACCESS_DENIED";
    }

    return "FINALIZATION_FAILED";
}

function isAlreadyFinalizedNotFound(error: unknown): boolean {
    return error instanceof HttpError && error.code === "TEMPORARY_UPLOAD_NOT_FOUND";
}

function versionStatusText(
    row: DocumentLinkSummary,
    t: ReturnType<typeof useTranslation>["t"],
): string {
    if (row.linkStatus === "INACTIVE" || row.documentStatus === "INACTIVE" || row.versionStatus === "INACTIVE") {
        return t("document.status.inactive", { defaultValue: "Inactive" });
    }

    if (row.linkStatus === "DELETED" || row.documentStatus === "DELETED" || row.versionStatus === "DELETED") {
        return t("document.status.deleted", { defaultValue: "Deleted" });
    }

    return t("document.status.active", { defaultValue: "Saved" });
}

export default function DocumentManager({
    targetType,
    targetId,
    readOnly = false,
    showActions = true,
    busy = false,
    title,
    saveFirstMessage,
    onPendingUploadsChange,
    onDirtyChange,
    persistenceMode = "STANDALONE",
    onDraftStateChange,
    draftResetKey,
    aggregateError,
}: DocumentManagerProps) {
    const { t } = useTranslation();
    const documentTypes = useBasicDataOptions("document-types", !readOnly && showActions);
    const activeDocumentTypes = useMemo(
        () => documentTypes.items.filter((type) => type.status === "ACTIVE"),
        [documentTypes.items],
    );
    const mountedRef = useRef(true);
    const progressFallbackTimersRef =
        useRef<Map<string, ReturnType<typeof setInterval>>>(new Map());
    const [uploadItems, setUploadItems] = useState<UploadFlowItem[]>([]);
    const [typeDrafts, setTypeDrafts] = useState<Record<string, string>>({});
    const [metadataDrafts, setMetadataDrafts] = useState<Record<string, string>>({});
    const [metadataErrors, setMetadataErrors] = useState<Record<string, string>>({});
    const [savingMetadataIds, setSavingMetadataIds] = useState<Set<string>>(() => new Set());
    const [deleteCandidate, setDeleteCandidate] = useState<DocumentLinkSummary | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [actionMessage, setActionMessage] = useState<ActionMessage | null>(null);
    const parentSaveMode = persistenceMode === "PARENT_SAVE";
    const resetKeyRef = useRef(draftResetKey);

    const linkedDocumentsByTarget = useDocumentState((state) => state.linkedDocumentsByTarget);
    const loading = useDocumentState((state) => state.loading);
    const loadForTarget = useDocumentState((state) => state.loadForTarget);
    const uploadTemporary = useDocumentState((state) => state.uploadTemporary);
    const createDocument = useDocumentState((state) => state.createDocument);
    const addVersion = useDocumentState((state) => state.addVersion);
    const updateMetadata = useDocumentState((state) => state.updateMetadata);
    const linkLifecycle = useDocumentState((state) => state.linkLifecycle);
    const createDownloadAccess = useDocumentState((state) => state.createDownloadAccess);

    const targetKey = getDocumentTargetKey(targetType, targetId);
    const rows = useMemo(() => {
        if (!targetKey) {
            return [];
        }

        return (linkedDocumentsByTarget[targetKey] ?? []).filter(
            (row) =>
                row.documentStatus !== "DELETED" &&
                row.versionStatus !== "DELETED" &&
                row.linkStatus !== "DELETED",
        );
    }, [linkedDocumentsByTarget, targetKey]);

    const hasPendingUploads = useMemo(
        () => uploadItems.some(isPendingUpload),
        [uploadItems],
    );
    const stagedVersionDocumentIds = useMemo(
        () => new Set(
            uploadItems
                .filter((item) => Boolean(item.existingDocument))
                .map((item) => item.existingDocument!.documentId),
        ),
        [uploadItems],
    );
    const hasMetadataDrafts = useMemo(
        () => Object.entries(metadataDrafts).some(([documentId, draft]) => {
            const row = rows.find((candidate) => candidate.documentId === documentId);
            return Boolean(row && draft.trim() !== row.title);
        }),
        [metadataDrafts, rows],
    );
    const dirty = hasPendingUploads
        || hasMetadataDrafts
        || Object.entries(typeDrafts).some(([id, type]) => (rows.find((row) => row.documentId === id)?.documentTypeId ?? "") !== type)
        || savingMetadataIds.size > 0;

    const parentSaveDraftState = useMemo<ParentSaveDocumentDraftState>(() => {
        const uploading = uploadItems.some((item) =>
            item.state === "SELECTED" || item.state === "UPLOADING" || item.state === "FINALIZING",
        );
        const invalidUpload = uploadItems.some((item) => {
            const invalidNewDocument = !item.existingDocument && (
                !item.title.trim() || !activeDocumentTypes.some((type) => type.id === item.documentTypeId)
            );
            return invalidNewDocument
                || !item.tempUploadId
                || item.state !== "UPLOADED"
                || Boolean(item.failureState)
                || isExpired(item.expiresAt);
        });
        const metadataUpdates = [...new Set([...Object.keys(metadataDrafts), ...Object.keys(typeDrafts)])].flatMap((documentId) => {
            const row = rows.find((candidate) => candidate.documentId === documentId);
            if (!row) return [];
            const title = (metadataDrafts[documentId] ?? row.title).trim();
            const documentTypeId = typeDrafts[documentId] || row.documentTypeId || undefined;
            if (title === row.title && documentTypeId === (row.documentTypeId ?? undefined)) return [];
            return [{ documentId, expectedVersion: row.documentVersion, title, documentTypeId }];
        });
        const invalidMetadata = metadataUpdates.some(
            (draft) => !draft.title || Boolean(metadataErrors[draft.documentId]),
        );
        const newDocuments = uploadItems
            .filter((item) => !item.existingDocument && Boolean(item.tempUploadId))
            .map((item) => ({
                rowId: item.id,
                tempUploadId: item.tempUploadId as string,
                title: item.title.trim(),
                documentTypeId: item.documentTypeId,
            }));
        const newVersions = uploadItems
            .filter((item) => Boolean(item.existingDocument && item.tempUploadId))
            .map((item) => ({
                rowId: item.id,
                documentId: item.existingDocument!.documentId,
                expectedDocumentVersion: item.existingDocument!.documentVersion,
                tempUploadId: item.tempUploadId as string,
            }));
        const stateDirty = uploadItems.length > 0 || metadataUpdates.length > 0;
        const invalid = invalidUpload || invalidMetadata;
        return {
            dirty: stateDirty,
            ready: !uploading && !invalid,
            uploading,
            invalid,
            newDocuments,
            newVersions,
            metadataUpdates,
        };
    }, [activeDocumentTypes, metadataDrafts, metadataErrors, rows, typeDrafts, uploadItems]);
    const effectiveDirty = parentSaveMode ? parentSaveDraftState.dirty : dirty;

    useEffect(() => {
        mountedRef.current = true;
        const progressFallbackTimers = progressFallbackTimersRef.current;

        return () => {
            mountedRef.current = false;
            progressFallbackTimers.forEach((intervalId) => clearInterval(intervalId));
            progressFallbackTimers.clear();
        };
    }, []);

    useEffect(() => {
        onPendingUploadsChange?.(hasPendingUploads);
    }, [hasPendingUploads, onPendingUploadsChange]);

    useEffect(() => {
        onDirtyChange?.(effectiveDirty);
    }, [effectiveDirty, onDirtyChange]);

    useEffect(() => {
        if (parentSaveMode) onDraftStateChange?.(parentSaveDraftState);
    }, [onDraftStateChange, parentSaveDraftState, parentSaveMode]);

    useEffect(() => {
        if (resetKeyRef.current === draftResetKey) return;
        resetKeyRef.current = draftResetKey;
        setUploadItems([]);
        setMetadataDrafts({});
        setTypeDrafts({});
        setMetadataErrors({});
        setActionMessage(null);
    }, [draftResetKey]);

    useEffect(() => {
        if (!aggregateError) return;
        let cancelled = false;
        queueMicrotask(() => {
            if (cancelled) return;
            const message = (() => {
                switch (aggregateError.code) {
                    case "TEMPORARY_UPLOAD_EXPIRED":
                        return t("document.errors.expired", {
                            defaultValue: "The temporary upload has expired. Remove this row and upload the file again.",
                        });
                    case "TEMPORARY_UPLOAD_NOT_FOUND":
                    case "TEMPORARY_OBJECT_MISSING":
                        return t("document.errors.reuploadRequired", {
                            defaultValue: "The temporary file is no longer available. Remove this row and upload it again.",
                        });
                    case "TEMPORARY_UPLOAD_OWNERSHIP_DENIED":
                        return t("document.errors.ownershipDenied", {
                            defaultValue: "This temporary upload belongs to another user. Remove it and upload the file again.",
                        });
                    case "TEMPORARY_OBJECT_METADATA_MISMATCH":
                        return t("document.errors.metadataMismatch", {
                            defaultValue: "The temporary file could not be verified. Remove this row and upload it again.",
                        });
                    case "BASIC_DATA_TYPE_REQUIRED":
                        return t("document.errors.typeRequired");
                    case "BASIC_DATA_TYPE_INACTIVE":
                    case "BASIC_DATA_NOT_FOUND":
                        return t("document.errors.typeUnavailable");
                    case "DOCUMENT_VERSION_CONFLICT":
                    case "VERSION_CONFLICT":
                        return t("document.errors.versionConflict", {
                            defaultValue: "The document changed. Refresh the current document information before retrying.",
                        });
                    case "DUPLICATE_DOCUMENT_VERSION_DRAFT":
                        return t("document.errors.duplicateVersionDraft", {
                            defaultValue: "Only one new version may be staged for this document. Remove the duplicate draft.",
                        });
                    default:
                        return t("document.errors.finalize", { defaultValue: "Document finalization failed" });
                }
            })();
            const reuploadCodes = new Set([
                "TEMPORARY_UPLOAD_EXPIRED",
                "TEMPORARY_UPLOAD_NOT_FOUND",
                "TEMPORARY_OBJECT_MISSING",
                "TEMPORARY_UPLOAD_OWNERSHIP_DENIED",
                "TEMPORARY_OBJECT_METADATA_MISMATCH",
            ]);
            const failureState: UploadFailureState | undefined = ["BASIC_DATA_TYPE_REQUIRED", "BASIC_DATA_TYPE_INACTIVE", "BASIC_DATA_NOT_FOUND"].includes(aggregateError.code) ? undefined : aggregateError.code === "TEMPORARY_UPLOAD_EXPIRED"
                ? "EXPIRED"
                : reuploadCodes.has(aggregateError.code)
                    ? "REUPLOAD_REQUIRED"
                    : aggregateError.code === "DUPLICATE_DOCUMENT_VERSION_DRAFT"
                        ? "DUPLICATE_VERSION"
                        : "VERSION_CONFLICT";
            setUploadItems((current) => current.map((item) => {
                const matchesTemp = Boolean(
                    aggregateError.tempUploadId && item.tempUploadId === aggregateError.tempUploadId,
                );
                const matchesDocument = Boolean(
                    aggregateError.documentId
                    && item.existingDocument?.documentId === aggregateError.documentId,
                );
                return matchesTemp || matchesDocument
                    ? { ...item, failureState, error: message }
                    : item;
            }));
            if (aggregateError.documentId && aggregateError.draftType === "METADATA_UPDATE") {
                setMetadataErrors((current) => ({
                    ...current,
                    [aggregateError.documentId as string]: message,
                }));
            }
            setActionMessage({ design: "Negative", text: message });
        });
        return () => { cancelled = true; };
    }, [aggregateError, t]);

    useEffect(() => () => {
        onPendingUploadsChange?.(false);
        onDirtyChange?.(false);
        if (parentSaveMode) {
            onDraftStateChange?.({
                dirty: false,
                ready: true,
                uploading: false,
                invalid: false,
                newDocuments: [],
                newVersions: [],
                metadataUpdates: [],
            });
        }
    }, [onDirtyChange, onDraftStateChange, onPendingUploadsChange, parentSaveMode]);

    useEffect(() => {
        if (!targetId) {
            return;
        }

        void loadForTarget(targetType, targetId)
            .then(() => setLoadError(null))
            .catch((error: unknown) => {
                setLoadError(
                    error instanceof Error && error.message
                        ? error.message
                        : t("document.errors.load", {
                              defaultValue: "Failed to load documents",
                          }),
                );
            });
    }, [loadForTarget, targetId, targetType, t]);

    const updateUploadItem = useCallback((
        rowId: string,
        patch: Partial<UploadFlowItem>,
    ) => {
        if (!mountedRef.current) {
            return;
        }

        setUploadItems((current) => {
            let changed = false;
            const next = current.map((row) => {
                if (row.id !== rowId) return row;
                const needsChange = Object.entries(patch).some(
                    ([key, value]) => row[key as keyof UploadFlowItem] !== value,
                );
                if (!needsChange) return row;
                changed = true;
                return { ...row, ...patch };
            });
            return changed ? next : current;
        });
    }, []);

    const updateStagedField = useCallback((
        rowId: string,
        field: "documentTypeId" | "title",
        value: string,
    ) => {
        setUploadItems((current) =>
            current.map((row) => (row.id === rowId ? { ...row, [field]: value } : row)),
        );
    }, []);

    const clearUploadProgressFallback = useCallback((rowId: string) => {
        const intervalId = progressFallbackTimersRef.current.get(rowId);
        if (!intervalId) {
            return;
        }

        clearInterval(intervalId);
        progressFallbackTimersRef.current.delete(rowId);
    }, []);

    const removeUploadItem = useCallback((rowId: string) => {
        clearUploadProgressFallback(rowId);
        if (!mountedRef.current) {
            return;
        }

        setUploadItems((current) => current.filter((row) => row.id !== rowId));
    }, [clearUploadProgressFallback]);

    const startUploadProgressFallback = useCallback((rowId: string) => {
        clearUploadProgressFallback(rowId);

        const intervalId = setInterval(() => {
            if (!mountedRef.current) {
                clearUploadProgressFallback(rowId);
                return;
            }

            setUploadItems((current) =>
                current.map((row) => {
                    if (row.id !== rowId || row.state !== "UPLOADING") {
                        return row;
                    }

                    const currentProgress = normalizeVisibleProgress(row.progress ?? 1);
                    const nextProgress = Math.min(
                        FALLBACK_PROGRESS_MAX,
                        currentProgress + FALLBACK_PROGRESS_STEP,
                    );

                    if (nextProgress <= currentProgress) {
                        return row;
                    }

                    return { ...row, progress: nextProgress };
                }),
            );
        }, FALLBACK_PROGRESS_INTERVAL_MS);

        progressFallbackTimersRef.current.set(rowId, intervalId);
    }, [clearUploadProgressFallback]);

    const finalizeUpload = useCallback(
        async (item: UploadFlowItem) => {
            if (!targetId) {
                throw new Error(saveFirstMessage ?? t("document.saveFirst", {
                    defaultValue: "Save the item first, then upload documents.",
                }));
            }

            if (!item.tempUploadId || isExpired(item.expiresAt)) {
                throw new Error(t("document.errors.expired", {
                    defaultValue: "The temporary upload has expired. Upload the file again.",
                }));
            }

            updateUploadItem(item.id, {
                state: "FINALIZING",
                failureState: undefined,
                progress: 100,
                error: undefined,
            });

            if (item.existingDocument) {
                await addVersion(item.existingDocument.documentId, {
                    tempUploadId: item.tempUploadId,
                    expectedDocumentVersion: item.existingDocument.documentVersion,
                    targetType,
                    targetId,
                });
                return;
            }

            const titleValue = item.title.trim();
            if (!titleValue) {
                throw new Error(t("document.errors.titleRequired", {
                    defaultValue: "Document title is required.",
                }));
            }

            if (!activeDocumentTypes.some((type) => type.id === item.documentTypeId)) {
                throw new Error(t(item.documentTypeId ? "document.errors.typeUnavailable" : "document.errors.typeRequired"));
            }
            await createDocument({
                tempUploadId: item.tempUploadId,
                title: titleValue,
                documentTypeId: item.documentTypeId,
                targetType,
                targetId,
            });
        },
        [
            activeDocumentTypes,
            addVersion,
            createDocument,
            saveFirstMessage,
            targetId,
            targetType,
            t,
            updateUploadItem,
        ],
    );

    const uploadAndFinalize = useCallback(
        async (file: File, existingDocument?: DocumentLinkSummary) => {
            const rowId = createUploadRowId();
            const initialItem: UploadFlowItem = {
                id: rowId,
                file,
                fileName: file.name,
                progress: 1,
                state: "SELECTED",
                existingDocument,
                title: existingDocument?.title ?? initialTitle(file.name),
                documentTypeId: existingDocument?.documentTypeId ?? "",
            };

            setUploadItems((current) => [...current, initialItem]);
            setActionMessage(null);
            updateUploadItem(rowId, { state: "UPLOADING" });
            startUploadProgressFallback(rowId);

            let uploadedTemp: DocumentTemporaryUpload | undefined;
            try {
                const upload = await uploadTemporary(file, (progress) => {
                    if (!mountedRef.current) {
                        return;
                    }

                    const nextProgress = Math.min(99, normalizeVisibleProgress(progress));
                    setUploadItems((current) =>
                        current.map((row) => {
                            if (row.id !== rowId || row.state !== "UPLOADING") {
                                return row;
                            }

                            return {
                                ...row,
                                progress: Math.max(row.progress ?? 1, nextProgress),
                            };
                        }),
                    );
                });
                uploadedTemp = upload;
                clearUploadProgressFallback(rowId);

                updateUploadItem(rowId, {
                    fileName: upload.originalFileName,
                    tempUploadId: upload.tempUploadId,
                    expiresAt: upload.expiresAt,
                    progress: 100,
                    state: "UPLOADED",
                });
            } catch (error) {
                clearUploadProgressFallback(rowId);
                const message =
                    error instanceof Error && error.message
                        ? error.message
                        : t("document.errors.upload", {
                              defaultValue: "File upload failed",
                          });

                const failureState = uploadedTemp
                    ? deriveFailureState(error, uploadedTemp.expiresAt)
                    : "UPLOAD_FAILED";

                updateUploadItem(rowId, {
                    progress: 100,
                    state: uploadedTemp ? "UPLOADED" : "SELECTED",
                    failureState,
                    tempUploadId: uploadedTemp?.tempUploadId,
                    expiresAt: uploadedTemp?.expiresAt,
                    error: message,
                });
                setActionMessage({ design: "Negative", text: message });
            }
        },
        [
            clearUploadProgressFallback,
            startUploadProgressFallback,
            t,
            updateUploadItem,
            uploadTemporary,
        ],
    );

    const retryFinalization = useCallback(
        async (item: UploadFlowItem) => {
            if (!item.tempUploadId || isExpired(item.expiresAt)) {
                updateUploadItem(item.id, {
                    failureState: "EXPIRED",
                    error: t("document.errors.expired", {
                        defaultValue: "The temporary upload has expired. Upload the file again.",
                    }),
                });
                return;
            }

            try {
                setActionMessage(null);
                await finalizeUpload(item);
                removeUploadItem(item.id);
                setActionMessage({
                    design: "Positive",
                    text: t("document.upload.finalized", {
                        defaultValue: "Document was saved successfully.",
                    }),
                });
            } catch (error) {
                if (isAlreadyFinalizedNotFound(error)) {
                    removeUploadItem(item.id);

                    setActionMessage({
                        design: "Information",
                        text: t("document.upload.finalizationStatusUnknown", {
                            defaultValue:
                                "The final save status cannot be determined. Reload the page to check the result.",
                        }),
                    });

                    return;
                }
                const message =
                    error instanceof Error && error.message
                        ? error.message
                        : t("document.errors.finalize", {
                              defaultValue: "Document finalization failed.",
                          });
                updateUploadItem(item.id, {
                    state: "UPLOADED",
                    failureState: deriveFailureState(error, item.expiresAt),
                    error: message,
                });
                setActionMessage({ design: "Negative", text: message });
            }
        },
        [finalizeUpload, removeUploadItem, t, updateUploadItem],
    );

    const handleDocumentFilesChange = (event: unknown) => {
        filesFromChangeEvent(event).forEach((file) => {
            void uploadAndFinalize(file);
        });
    };

    const handleVersionFile = (row: DocumentLinkSummary, file: File) => {
        if (stagedVersionDocumentIds.has(row.documentId)) {
            setActionMessage({
                design: "Negative",
                text: t("document.errors.duplicateVersionDraft", {
                    defaultValue: "Only one new version may be staged for this document.",
                }),
            });
            return;
        }
        void uploadAndFinalize(file, row);
    };

    const getDraftTitle = useCallback(
        (row: DocumentLinkSummary) => metadataDrafts[row.documentId] ?? row.title,
        [metadataDrafts],
    );

    const updateTypeDraft = (documentId: string, typeId: string) => {
        setTypeDrafts((current) => ({ ...current, [documentId]: typeId }));
        setMetadataErrors((current) => { const next = { ...current }; delete next[documentId]; return next; });
    };

    const hasTitleChange = useCallback(
        (row: DocumentLinkSummary): boolean => {
            const draft = metadataDrafts[row.documentId];
            return Boolean((draft?.trim() && draft.trim() !== row.title) || (typeDrafts[row.documentId] && typeDrafts[row.documentId] !== row.documentTypeId));
        },
        [metadataDrafts, typeDrafts],
    );

    const handleSaveMetadata = useCallback(
        async (row: DocumentLinkSummary) => {
            if (!targetId || readOnly || !hasTitleChange(row)) {
                return;
            }

            const nextTitle = getDraftTitle(row).trim();
            setSavingMetadataIds((current) => new Set(current).add(row.documentId));
            setActionMessage(null);

            try {
                await updateMetadata(row.documentId, {
                    expectedVersion: row.documentVersion,
                    targetType,
                    targetId,
                    title: nextTitle,
                    ...(typeDrafts[row.documentId] ? { documentTypeId: typeDrafts[row.documentId] } : {}),
                });
                setTypeDrafts((current) => { const next = { ...current }; delete next[row.documentId]; return next; });
                setMetadataDrafts((current) => {
                    const next = { ...current };
                    delete next[row.documentId];
                    return next;
                });
                setMetadataErrors((current) => {
                    const next = { ...current };
                    delete next[row.documentId];
                    return next;
                });
                setActionMessage({
                    design: "Positive",
                    text: t("document.metadataSave.success", {
                        defaultValue: "Document title saved successfully.",
                    }),
                });
            } catch (error) {
                setActionMessage({
                    design: "Negative",
                    text:
                        error instanceof Error && error.message
                            ? error.message
                            : t("document.errors.updateTitle", {
                                  defaultValue: "Failed to save document title",
                              }),
                });
            } finally {
                setSavingMetadataIds((current) => {
                    const next = new Set(current);
                    next.delete(row.documentId);
                    return next;
                });
            }
        },
        [
            getDraftTitle,
            hasTitleChange,
            typeDrafts,
            readOnly,
            t,
            targetId,
            targetType,
            updateMetadata,
        ],
    );

    const handleDownload = useCallback(
        async (row: DocumentLinkSummary) => {
            setActionMessage(null);
            const downloadWindow = window.open("about:blank", "_blank");
            if (!downloadWindow) {
                setActionMessage({
                    design: "Negative",
                    text: t("document.errors.download", {
                        defaultValue: "Failed to prepare document download",
                    }),
                });
                return;
            }
            downloadWindow.opener = null;
            try {
                const response = await createDownloadAccess(row.documentVersionId);
                downloadWindow.location.replace(response.downloadUrl);
            } catch (error) {
                downloadWindow.close();
                setActionMessage({
                    design: "Negative",
                    text:
                        error instanceof Error && error.message
                            ? error.message
                            : t("document.errors.download", {
                                  defaultValue: "Failed to prepare document download",
                              }),
                });
            }
        },
        [createDownloadAccess, t],
    );

    const confirmLinkDelete = async () => {
        if (!deleteCandidate) {
            return;
        }

        try {
            await linkLifecycle(deleteCandidate.documentLinkId, "delete", {
                expectedVersion: deleteCandidate.linkVersion,
            });
            setDeleteCandidate(null);
            setActionMessage({
                design: "Positive",
                text: t("document.delete.success", {
                    defaultValue: "Document link was removed.",
                }),
            });
        } catch (error) {
            setActionMessage({
                design: "Negative",
                text:
                    error instanceof Error && error.message
                        ? error.message
                        : t("document.errors.delete", {
                              defaultValue: "Failed to delete document",
                          }),
            });
        }
    };

    const renderDocumentTitleControl = (row: DocumentLinkSummary) => {
        const titleValue = getDraftTitle(row);

        if (readOnly || !showActions || parentSaveMode) {
            return titleValue;
        }

        return (
            <div style={{ display: "grid", gap: "0.25rem" }}>
                <Input
                accessibleName={t("document.fields.title", { defaultValue: "Title" })}
                value={titleValue}
                maxlength={255}
                disabled={busy}
                style={TITLE_INPUT_STYLE}
                onInput={(event) => {
                    const nextTitle = readInputValue(event);
                    setMetadataDrafts((current) => ({
                        ...current,
                        [row.documentId]: nextTitle,
                    }));
                }}
                />
                {metadataErrors[row.documentId]
                    ? <MessageStrip design="Negative" hideCloseButton>{metadataErrors[row.documentId]}</MessageStrip>
                    : null}
            </div>
        );
    };

    const renderRowActions = (row: DocumentLinkSummary) => {
        const savingTitle = savingMetadataIds.has(row.documentId);
        const versioning = stagedVersionDocumentIds.has(row.documentId);
        const saveTitleDisabled =
            busy ||
            savingTitle ||
            readOnly ||
            !hasTitleChange(row) ||
            !getDraftTitle(row).trim();

        return (
            <div style={ACTIONS_STYLE}>
                {!readOnly && showActions && !parentSaveMode ? (
                    <Button
                        design="Transparent"
                        icon="save"
                        tooltip={t("document.actions.saveTitle", { defaultValue: "Save" })}
                        disabled={saveTitleDisabled}
                        onClick={() => {
                            void handleSaveMetadata(row);
                        }}
                    />
                ) : null}

                <Button
                    design="Transparent"
                    icon="download"
                    tooltip={t("document.actions.download", { defaultValue: "Download" })}
                    accessibleName={t("document.actions.download", { defaultValue: "Download" })}
                    disabled={busy || row.documentStatus !== "ACTIVE" || row.versionStatus !== "ACTIVE" || row.linkStatus !== "ACTIVE"}
                    onClick={() => {
                        void handleDownload(row);
                    }}
                />

                {!readOnly && showActions ? (
                    <SingleFileUploader
                        disabled={busy || versioning}
                        accessibleName={t("document.actions.addVersion")}
                        onSelect={(file) => handleVersionFile(row, file)}
                    >
                        <Button
                            design="Transparent"
                            icon="upload"
                            tooltip={t("document.actions.addVersion", {
                                defaultValue: "Add Version",
                            })}
                            disabled={busy || versioning}
                        />
                    </SingleFileUploader>
                ) : null}

                {!readOnly && showActions ? (
                    <Button
                        design="Transparent"
                        icon="delete"
                        tooltip={t("document.actions.delete", { defaultValue: "Delete" })}
                        disabled={busy}
                        onClick={() => setDeleteCandidate(row)}
                    />
                ) : null}
            </div>
        );
    };

    const renderUploadFailureText = (item: UploadFlowItem): string | undefined => {
        if (item.failureState === "EXPIRED" || isExpired(item.expiresAt)) {
            return t("document.upload.expired");
        }
        if (item.error) return item.error;
        switch (item.failureState) {
            case "ACCESS_DENIED": return t("document.upload.accessDenied");
            case "REUPLOAD_REQUIRED": return t("document.upload.reuploadRequired");
            case "VERSION_CONFLICT": return t("document.upload.versionConflict");
            case "DUPLICATE_VERSION": return t("document.upload.duplicateVersion");
            case "UPLOAD_FAILED": return t("document.upload.failed");
            case "FINALIZATION_FAILED": return t("document.upload.finalizeFailed");
            default: return undefined;
        }
    };

    const renderUploadProgressArea = () => {
        if (!showActions || uploadItems.length === 0) {
            return null;
        }

        return (
            <UploadCollection
                accessibleName={t("document.title", { defaultValue: "Documents" })}
                hideDragOverlay
                selectionMode="None"
            >
                {uploadItems.map((item) => {
                    const existing = item.existingDocument;
                    const showMetadata = item.state === "UPLOADED" || item.state === "FINALIZING";
                    const metadataDisabled = busy || readOnly || item.state === "FINALIZING";
                    const activeType = activeDocumentTypes.find((type) => type.id === item.documentTypeId);
                    const typeUnavailable = !existing && Boolean(item.documentTypeId) && !activeType
                        && !documentTypes.loading && !documentTypes.error;
                    const titleMissing = !existing && !item.title.trim();
                    const issue = renderUploadFailureText(item);
                    const showFinalize = showMetadata && !parentSaveMode;
                    const canFinalize = item.state === "UPLOADED" && Boolean(item.tempUploadId) && !isExpired(item.expiresAt)
                        && (!item.failureState || item.failureState === "FINALIZATION_FAILED")
                        && Boolean(targetId) && !metadataDisabled && !titleMissing && (Boolean(existing) || Boolean(activeType));
                    const showRemove = parentSaveMode || Boolean(issue);
                    const uploadState = item.failureState ? "Error" : item.state === "UPLOADED" ? "Complete" : "Uploading";

                    return (
                        <UploadCollectionItem
                            key={item.id}
                            file={item.file ?? null}
                            fileName={showMetadata ? "" : item.fileName}
                            progress={item.failureState ? 100 : normalizeVisibleProgress(item.progress)}
                            uploadState={uploadState}
                            type="Inactive"
                            hideDeleteButton
                            hideRetryButton
                            hideTerminateButton
                            highlight={issue ? "Negative" : "None"}
                        >
                            <div style={UPLOAD_ITEM_STYLE}>
                                {showMetadata ? (
                                    <CatalogFormGrid className="documentUploadFields" sizeDialog={false}>
                                        <div>
                                            <Label for={`${item.id}-file`}>{t("document.fields.fileName")}</Label>
                                            <Input id={`${item.id}-file`} readonly value={item.fileName} title={item.fileName} />
                                        </div>
                                        <div>
                                            <Label for={`${item.id}-title`} required={!existing}>{t("document.fields.title")}</Label>
                                            <Input
                                                id={`${item.id}-title`}
                                                value={item.title}
                                                maxlength={255}
                                                readonly={Boolean(existing)}
                                                disabled={metadataDisabled}
                                                valueState={titleMissing ? "Negative" : "None"}
                                                valueStateMessage={titleMissing ? <Text>{t("document.errors.titleRequired")}</Text> : undefined}
                                                onInput={(event) => updateStagedField(item.id, "title", readInputValue(event))}
                                            />
                                        </div>
                                        <div>
                                            <Label for={`${item.id}-type`} required={!existing}>{t("document.fields.documentType")}</Label>
                                            {existing ? (
                                                <Input id={`${item.id}-type`} readonly value={existing.documentTypeName ?? NONE_TEXT} />
                                            ) : (
                                                <Select
                                                    id={`${item.id}-type`}
                                                    required
                                                    value={activeType?.id ?? ""}
                                                    disabled={metadataDisabled || documentTypes.loading || Boolean(documentTypes.error)}
                                                    valueState={typeUnavailable ? "Negative" : "None"}
                                                    valueStateMessage={typeUnavailable ? <Text>{t("document.errors.typeUnavailable")}</Text> : undefined}
                                                    onChange={(event) => updateStagedField(item.id, "documentTypeId", event.detail.selectedOption.value ?? "")}
                                                >
                                                    <Option value="" selected={!activeType}>{t("basicData.choose")}</Option>
                                                    {activeDocumentTypes.map((type) => <Option key={type.id} value={type.id} selected={activeType?.id === type.id}>{type.name}</Option>)}
                                                </Select>
                                            )}
                                        </div>
                                    </CatalogFormGrid>
                                ) : null}
                                {issue || showFinalize || showRemove ? (
                                    <div style={UPLOAD_ITEM_ACTIONS_STYLE}>
                                        {issue ? <ObjectStatus state="Negative">{issue}</ObjectStatus> : null}
                                        {showFinalize ? (
                                            <Button
                                                design="Emphasized"
                                                icon="save"
                                                disabled={!canFinalize}
                                                tooltip={targetId ? undefined : saveFirstText}
                                                onClick={() => void retryFinalization(item)}
                                            >
                                                {t(item.failureState === "FINALIZATION_FAILED" ? "document.upload.retryFinalize" : "document.actions.finalize")}
                                            </Button>
                                        ) : null}
                                        {showRemove ? (
                                            <Button
                                                design="Transparent"
                                                disabled={metadataDisabled}
                                                onClick={() => removeUploadItem(item.id)}
                                            >
                                                {t("document.upload.removeFailed")}
                                            </Button>
                                        ) : null}
                                    </div>
                                ) : null}
                            </div>
                        </UploadCollectionItem>
                    );
                })}
            </UploadCollection>
        );
    };

    const documentTitle = title ?? t("document.title", { defaultValue: "Documents" });
    const saveFirstText = parentSaveMode
        ? t("document.parentSaveTemporaryInfo", {
              defaultValue: "Files are uploaded temporarily and finalized when the form is saved.",
          })
        : saveFirstMessage ?? t("document.saveFirst", {
              defaultValue: "Save the item first, then finalize uploaded documents.",
          });
    const canUploadDocuments = showActions && !readOnly && !busy && !documentTypes.loading && !documentTypes.error && activeDocumentTypes.length > 0;
    const activeBusy = busy || loading;
    const noDataText = t("document.empty", {
        defaultValue: "No document has been added.",
    });

    return (
        <div style={PANEL_STYLE}>
            <div style={HEADER_STYLE}>
                <div style={HEADER_TEXT_STYLE}>
                    <Title level="H5">{documentTitle}</Title>
                </div>

                {!readOnly && showActions ? (
                    <FileUploader
                        hideInput
                        multiple
                        disabled={!canUploadDocuments}
                        onChange={handleDocumentFilesChange}
                    >
                        <Button
                            design="Emphasized"
                            disabled={!canUploadDocuments}
                            accessibleName={t("document.actions.upload", { defaultValue: "Select File" })}
                        >
                            {t("common.select")}
                        </Button>
                    </FileUploader>
                ) : null}
            </div>

            {!readOnly && showActions && !targetId ? (
                <MessageStrip design="Information" hideCloseButton>
                    {saveFirstText}
                </MessageStrip>
            ) : null}

            {!readOnly && showActions && documentTypes.error ? <MessageStrip design="Negative" hideCloseButton>{documentTypes.error}</MessageStrip> : null}
            {!readOnly && showActions && !documentTypes.loading && !documentTypes.error && activeDocumentTypes.length === 0 ? <MessageStrip design="Information" hideCloseButton>{t("document.noTypes")}</MessageStrip> : null}
            {loadError ? (
                <MessageStrip
                    design="Negative"
                    hideCloseButton={!showActions}
                    onClose={showActions ? () => setLoadError(null) : undefined}
                >
                    {loadError}
                </MessageStrip>
            ) : null}

            {actionMessage ? (
                <MessageStrip
                    design={actionMessage.design}
                    hideCloseButton={false}
                    onClose={() => setActionMessage(null)}
                >
                    {actionMessage.text}
                </MessageStrip>
            ) : null}

            {renderUploadProgressArea()}

            <Table
                accessibleName={documentTitle}
                alternateRowColors
                headerRow={
                    <TableHeaderRow>
                        <TableHeaderCell minWidth="10rem">{t("document.fields.documentType")}</TableHeaderCell>
                        <TableHeaderCell minWidth="12rem">
                            {t("document.fields.title", { defaultValue: "Title" })}
                        </TableHeaderCell>
                        <TableHeaderCell minWidth="12rem">
                            {t("document.fields.fileName", { defaultValue: "File Name" })}
                        </TableHeaderCell>
                        <TableHeaderCell width="10rem">
                            {t("document.fields.status", { defaultValue: "Status" })}
                        </TableHeaderCell>
                        {targetId || showActions ? (
                            <TableHeaderCell width="10rem">
                                {t("document.fields.actions", { defaultValue: "Actions" })}
                            </TableHeaderCell>
                        ) : null}
                    </TableHeaderRow>
                }
                loading={activeBusy}
                loadingDelay={0}
                noDataText={noDataText}
                overflowMode="Popin"
            >
                {rows.map((row) => (
                    <TableRow key={row.documentLinkId} rowKey={row.documentLinkId}>
                        <TableCell>{readOnly || !showActions || parentSaveMode ? <Text>{row.documentTypeName || NONE_TEXT}</Text> : <Select value={typeDrafts[row.documentId] ?? row.documentTypeId ?? ""} disabled={busy || documentTypes.loading || Boolean(documentTypes.error) || savingMetadataIds.has(row.documentId)} accessibleName={t("document.fields.documentType")} onChange={(event) => updateTypeDraft(row.documentId, event.detail.selectedOption.value ?? "")}>
                            {!row.documentTypeId ? <Option value="" selected={!typeDrafts[row.documentId]}>{t("basicData.choose")}</Option> : null}
                            {documentTypes.items.map((type) => <Option key={type.id} value={type.id} selected={(typeDrafts[row.documentId] ?? row.documentTypeId) === type.id}>{type.name}</Option>)}
                        </Select>}</TableCell>
                        <TableCell>{renderDocumentTitleControl(row)}</TableCell>
                        <TableCell>
                            <Text title={[
                                t("document.fields.mimeType"), displayText(row.mimeType),
                                t("document.fields.uploadedAt"), row.uploadedAt ? formatPersianDate(row.uploadedAt) : NONE_TEXT,
                            ].join(" — ")}>{row.fileName}</Text>
                            <Text>{t("document.fields.version")}: {row.documentVersionNumber} — {formatFileSize(row.fileSize)}</Text>
                        </TableCell>
                        <TableCell>{versionStatusText(row, t)}</TableCell>
                        {targetId || showActions ? (
                            <TableCell>{renderRowActions(row)}</TableCell>
                        ) : null}
                    </TableRow>
                ))}
            </Table>

            {!readOnly && showActions ? (
                <DeleteConfirmDialog
                    open={Boolean(deleteCandidate)}
                    title={t("document.delete.title", { defaultValue: "Delete Document" })}
                    message={t("document.delete.confirm", {
                        defaultValue: "Remove document \"{{title}}\" from this item?",
                        title: deleteCandidate?.title ?? "",
                    })}
                    confirmText={t("document.actions.delete", { defaultValue: "Delete" })}
                    cancelText={t("common.cancel", { defaultValue: "Cancel" })}
                    loading={activeBusy}
                    onClose={() => setDeleteCandidate(null)}
                    onConfirm={() => {
                        void confirmLinkDelete();
                    }}
                />
            ) : null}
        </div>
    );
}
import { SingleFileUploader } from "@/shared/components/SingleFileUploader";
