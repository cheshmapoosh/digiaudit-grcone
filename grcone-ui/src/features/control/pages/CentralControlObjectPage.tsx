import { CatalogFormGrid } from "@/shared/components/CatalogFormGrid";
import { CatalogParentHeader } from "@/shared/components/CatalogParentHeader";
import { DialogFooter } from "@/shared/components/DialogFooter";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CatalogActionButton as Button } from "@/shared/components/CatalogActionButton";
import { ObjectStatus, Input, Label, ListItemStandard, MessageStrip, MultiComboBox, MultiComboBoxItem, Option, Select, SelectDialog, Tab, Text, TextArea } from "@ui5/webcomponents-react";
import "@ui5/webcomponents-icons/dist/value-help.js";

import {
  DocumentManager,
  EMPTY_PARENT_SAVE_DOCUMENT_DRAFT_STATE,
  toDocumentAggregateRequest,
  type DocumentAggregateDraftError,
  type ParentSaveDocumentDraftState,
} from "@/features/document";
import type { CatalogActionPermissions } from "@/features/central-catalog/security/catalogPermissions";
import ControlSubprocessScopesTab from "@/features/control-scope/components/ControlSubprocessScopesTab";
import { useControlScopePermissions } from "@/features/control-scope/security/controlScopePermissions";
import type { ProcessNode } from "@/features/process/domain/process.model";
import { intersectValidity } from "@/features/process/domain/subprocessScopeValidity";
import { ControlRiskTemplateAssignmentsTab, EMPTY_RISK_CONTROL_ASSIGNMENT_DRAFT_STATE, useRiskControlAssignmentPermissions, type RiskControlAssignmentDraftState } from "@/features/risk-control-assignment";
import { ControlRequirementAssignmentsTab, EMPTY_REQUIREMENT_CONTROL_ASSIGNMENT_DRAFT_STATE, useRequirementControlAssignmentPermissions, type RequirementControlAssignmentDraftState } from "@/features/requirement-control-assignment";
import { ControlControlObjectiveAssignmentsTab, EMPTY_CONTROL_CONTROL_OBJECTIVE_ASSIGNMENT_DRAFT_STATE, useControlControlObjectiveAssignmentPermissions, type ControlControlObjectiveAssignmentDraftState } from "@/features/control-control-objective-assignment";
import { DetailTabContainer } from "@/shared/components/DetailTabContainer";
import { PersianDatePicker, type PersianDateDraftState } from "@/shared/components/PersianDatePicker";
import { formatPersianDate } from "@/shared/utils/date.utils";
import InitialControlSubprocessTab from "../components/InitialControlSubprocessTab";
import type {
  CentralControlAutomationType,
  CentralControlClass,
  CentralControlDetail,
  CentralControlEditableStatus,
  CentralControlEvidenceLevel,
  CentralControlGroupSummary,
  CentralControlImportance,
  CentralControlNature,
  CentralControlOperationFrequency,
  CentralControlPurpose,
  CentralControlRelevance,
  CentralControlRisk,
  CentralControlTestAutomationType,
  CentralControlTestingTechnique,
  CentralControlTriggerType,
  CreateCentralControlCommand,
  UpdateCentralControlCommand,
} from "../domain/centralControl.model";

export type CentralControlObjectMode = "create" | "view" | "edit";
export type CentralControlTabKey =
  | "general"
  | "subprocesses"
  | "regulations"
  | "requirements"
  | "risks"
  | "controlObjectives"
  | "documents";

interface FormState {
  code: string;
  title: string;
  description: string;
  controlGroupId: string | null;
  controlClass: CentralControlClass | "";
  importance: CentralControlImportance | "";
  controlRisk: CentralControlRisk | "";
  automationType: CentralControlAutomationType | "";
  controlPurpose: CentralControlPurpose | "";
  nature: CentralControlNature | "";
  controlRelevance: CentralControlRelevance[];
  triggerType: CentralControlTriggerType | "";
  eventDescription: string;
  operationFrequency: CentralControlOperationFrequency | "";
  toBeTested: "" | "true" | "false";
  testAutomationType: CentralControlTestAutomationType | "";
  testingTechnique: CentralControlTestingTechnique | "";
  evidenceLevel: CentralControlEvidenceLevel | "";
  status: CentralControlEditableStatus;
  validFrom: string;
  validTo: string;
}

interface Props {
  mode: CentralControlObjectMode;
  value: CentralControlDetail | null;
  initialControlGroupId?: string | null;
  initialSubprocess?: ProcessNode;
  allowControlGroupSelection?: boolean;
  groups: CentralControlGroupSummary[];
  activeTab: CentralControlTabKey;
  busy: boolean;
  permissions: CatalogActionPermissions;
  error: string | null;
  documentError: DocumentAggregateDraftError | null;
  onErrorClose: () => void;
  onSubmit: (payload: CreateCentralControlCommand | UpdateCentralControlCommand) => Promise<boolean>;
  onCancel: () => void;
  onEdit: () => void;
  onActiveTabChange: (tab: CentralControlTabKey) => void;
  onDirtyChange: (dirty: boolean) => void;
}

const EMPTY_DATE_DRAFT: PersianDateDraftState = { draftValue: "", valid: true, dirty: false };
const CONTROL_CLASSES: CentralControlClass[] = ["ACTIVITY_LEVEL", "ENTITY_LEVEL"];
const IMPORTANCE_VALUES: CentralControlImportance[] = ["PRIMARY", "SECONDARY"];
const CONTROL_RISKS: CentralControlRisk[] = ["LOW", "MEDIUM", "HIGH"];
const AUTOMATION_TYPES: CentralControlAutomationType[] = ["MANUAL", "SYSTEM", "SEMI_AUTOMATED"];
const PURPOSES: CentralControlPurpose[] = ["PREVENTIVE", "DETECTIVE"];
const NATURES: CentralControlNature[] = ["ADJUSTMENT", "AUTHORIZATION", "INITIATION", "MATCH", "PROCESSING", "RECONCILIATION", "RECORDING", "RESTRICTED_ACCESS", "REVIEW", "SAFEGUARDING_OF_ASSETS", "SEGREGATION_OF_DUTIES"];
const RELEVANCE_VALUES: CentralControlRelevance[] = ["CONTROL_ACTIVITIES", "CONTROL_ENVIRONMENT", "INFORMATION_AND_COMMUNICATION", "MONITORING", "FRAUD_PREVENTION_AND_DETECTION", "RISK_ASSESSMENT"];
const TRIGGERS: CentralControlTriggerType[] = ["EVENT", "DATE"];
const FREQUENCIES: CentralControlOperationFrequency[] = ["ANNUAL", "BI_WEEKLY", "CONTINUAL", "DAILY", "MONTHLY", "QUARTERLY", "SEMI_MONTHLY", "WEEKLY"];
const TEST_AUTOMATION: CentralControlTestAutomationType[] = ["AUTOMATED", "MANUAL", "SEMI_AUTOMATED"];
const TESTING_TECHNIQUES: CentralControlTestingTechnique[] = ["ATTRIBUTE_SAMPLING", "DOCUMENT_INSPECTION_WITH_INQUIRY", "CONTROL_OBSERVATION_WITH_INQUIRY", "CONTROL_REPERFORMANCE_WITH_INQUIRY"];
const EVIDENCE_LEVELS: CentralControlEvidenceLevel[] = ["NO_TESTING", "SELF_ASSESSMENT", "CONTROL_DESIGN_AND_EFFECTIVENESS", "NOT_APPLICABLE"];

function toForm(value: CentralControlDetail | null, initialControlGroupId?: string | null, creating = false): FormState {
  return {
    code: value?.code ?? "",
    title: value?.title ?? "",
    description: value?.description ?? "",
    controlGroupId: value?.controlGroupId ?? initialControlGroupId ?? null,
    controlClass: value?.controlClass ?? "",
    importance: value?.importance ?? "",
    controlRisk: value?.controlRisk ?? "",
    automationType: value?.automationType ?? "",
    controlPurpose: value?.controlPurpose ?? "",
    nature: value?.nature ?? "",
    controlRelevance: value?.controlRelevance ?? [],
    triggerType: value?.triggerType ?? "",
    eventDescription: value?.eventDescription ?? "",
    operationFrequency: value?.operationFrequency ?? "",
    toBeTested: value?.toBeTested == null ? "" : value.toBeTested ? "true" : "false",
    testAutomationType: value?.testAutomationType ?? "",
    testingTechnique: value?.testingTechnique ?? "",
    evidenceLevel: value?.evidenceLevel ?? "",
    status: !creating && value?.status === "INACTIVE" ? "INACTIVE" : "ACTIVE",
    validFrom: value?.validFrom ?? "",
    validTo: value?.validTo ?? "",
  };
}

function normalized(form: FormState) {
  return {
    ...form,
    code: form.code.trim().toUpperCase(),
    title: form.title.trim(),
    description: form.description.trim(),
    controlRelevance: [...form.controlRelevance].sort(),
    eventDescription: form.triggerType === "EVENT" ? form.eventDescription.trim() : "",
    operationFrequency: form.triggerType === "DATE" ? form.operationFrequency : "",
  };
}

function readValue(event: { detail: { selectedOption: { value?: string } } }): string {
  // Select.value falls back to the label when the selected option has an empty value.
  return event.detail.selectedOption.value ?? "";
}

function Field({ label, required, fullWidth, children }: { label: string; required?: boolean; fullWidth?: boolean; children: ReactNode }) {
  return <div className={fullWidth ? "controlField controlFieldWide" : "controlField"}><Label showColon required={required}>{label}</Label>{children}</div>;
}

export default function CentralControlObjectPage({
  mode,
  value,
  initialControlGroupId,
  initialSubprocess,
  allowControlGroupSelection = false,
  groups,
  activeTab,
  busy,
  permissions,
  error,
  documentError,
  onErrorClose,
  onSubmit,
  onCancel,
  onEdit,
  onActiveTabChange,
  onDirtyChange,
}: Props) {
  const { t } = useTranslation();
  const controlScopePermissions = useControlScopePermissions();
  const riskAssignmentPermissions = useRiskControlAssignmentPermissions();
  const requirementAssignmentPermissions = useRequirementControlAssignmentPermissions();
  const objectiveAssignmentPermissions = useControlControlObjectiveAssignmentPermissions();
  const [form, setForm] = useState<FormState>(() => toForm(value, initialControlGroupId, mode === "create"));
  const [baseline, setBaseline] = useState(() => JSON.stringify(normalized(toForm(value, initialControlGroupId, mode === "create"))));
  const [validationError, setValidationError] = useState<string | null>(null);
  const [controlGroupPickerOpen, setControlGroupPickerOpen] = useState(false);
  const [controlGroupSearch, setControlGroupSearch] = useState("");
  const [subprocessDraft, setSubprocessDraft] = useState<ProcessNode | null>(null);
  const [subprocessPickerOpen, setSubprocessPickerOpen] = useState(false);
  const [documents, setDocuments] = useState<ParentSaveDocumentDraftState>(EMPTY_PARENT_SAVE_DOCUMENT_DRAFT_STATE);
  const [dateDrafts, setDateDrafts] = useState({ validFrom: EMPTY_DATE_DRAFT, validTo: EMPTY_DATE_DRAFT });
  const [riskAssignmentDraft, setRiskAssignmentDraft] = useState<RiskControlAssignmentDraftState>(EMPTY_RISK_CONTROL_ASSIGNMENT_DRAFT_STATE);
  const [objectiveAssignmentDraft, setObjectiveAssignmentDraft] = useState<ControlControlObjectiveAssignmentDraftState>(EMPTY_CONTROL_CONTROL_OBJECTIVE_ASSIGNMENT_DRAFT_STATE);
  const [requirementAssignmentDraft, setRequirementAssignmentDraft] = useState<RequirementControlAssignmentDraftState>(EMPTY_REQUIREMENT_CONTROL_ASSIGNMENT_DRAFT_STATE);
  const scopeRef = useRef(mode === "create" ? "CREATE" : value?.id ?? "EMPTY");
  const readOnly = mode === "view";
  const selectedSubprocess = initialSubprocess ?? subprocessDraft;
  const canSelectSubprocess = mode === "create" && controlScopePermissions.create && permissions.create;
  const showSubprocessTab = mode === "create" ? canSelectSubprocess : Boolean(value?.id && controlScopePermissions.view);
  const invalidDate = !dateDrafts.validFrom.valid || !dateDrafts.validTo.valid;
  const generalDirty = JSON.stringify(normalized(form)) !== baseline || dateDrafts.validFrom.dirty || dateDrafts.validTo.dirty;
  const dirty = generalDirty || documents.dirty || documents.uploading || riskAssignmentDraft.dirty || objectiveAssignmentDraft.dirty || requirementAssignmentDraft.dirty
    || Boolean(subprocessDraft) || subprocessPickerOpen;
  const scope = mode === "create" ? "CREATE" : value?.id ?? "EMPTY";
  const allRelevanceSelected = form.controlRelevance.length === RELEVANCE_VALUES.length;

  useEffect(() => {
    if (scopeRef.current === scope && dirty) return;
    const next = toForm(value, initialControlGroupId, mode === "create");
    const timer = window.setTimeout(() => {
      setForm(next);
      setBaseline(JSON.stringify(normalized(next)));
      setDocuments(EMPTY_PARENT_SAVE_DOCUMENT_DRAFT_STATE);
      setDateDrafts({ validFrom: EMPTY_DATE_DRAFT, validTo: EMPTY_DATE_DRAFT });
      setRiskAssignmentDraft(EMPTY_RISK_CONTROL_ASSIGNMENT_DRAFT_STATE);
      setObjectiveAssignmentDraft(EMPTY_CONTROL_CONTROL_OBJECTIVE_ASSIGNMENT_DRAFT_STATE);
      setRequirementAssignmentDraft(EMPTY_REQUIREMENT_CONTROL_ASSIGNMENT_DRAFT_STATE);
      setSubprocessDraft(null);
      setSubprocessPickerOpen(false);
      scopeRef.current = scope;
    }, 0);
    return () => window.clearTimeout(timer);
  }, [dirty, initialControlGroupId, mode, scope, value]);

  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  const change = <K extends keyof FormState>(key: K, next: FormState[K]) => setForm((current) => ({ ...current, [key]: next }));
  const selectedGroup = groups.find((group) => group.id === form.controlGroupId);
  const controlGroupPickerTitle = t("control.group.valueHelpTitle");
  const controlGroupSearchTerm = controlGroupSearch.trim().toLocaleLowerCase();

  const changeTrigger = (next: FormState["triggerType"]) => {
    setForm((current) => ({
      ...current,
      triggerType: next,
      eventDescription: next === "EVENT" ? current.eventDescription : "",
      operationFrequency: next === "DATE" ? current.operationFrequency : "",
    }));
  };

  const validate = () => {
    if (!form.code.trim()) { setValidationError(t("control.validation.codeRequired")); return false; }
    if (!form.title.trim()) { setValidationError(t("control.validation.nameRequired")); return false; }
    if (!selectedGroup) { setValidationError(t("control.validation.groupRequired")); onActiveTabChange("general"); return false; }
    if (invalidDate) { setValidationError(t("control.validation.invalidDate")); return false; }
    if (form.validFrom && form.validTo && form.validFrom > form.validTo) { setValidationError(t("control.validation.invalidValidityRange")); return false; }
    if (mode === "create" && selectedSubprocess) {
      if (!canSelectSubprocess) {
        setValidationError(t("common.dataAccessRequired"));
        return false;
      }
      if (!intersectValidity({ validFrom: form.validFrom || null, validTo: form.validTo || null }, selectedSubprocess)) {
        setValidationError(t("process.errors.controlValidityDisjoint"));
        onActiveTabChange("subprocesses");
        return false;
      }
    }
    if (!documents.ready || documents.invalid || documents.uploading) {
      setValidationError(t("control.validation.documentsNotReady"));
      onActiveTabChange("documents");
      return false;
    }
    if ([riskAssignmentDraft, objectiveAssignmentDraft, requirementAssignmentDraft].some(draft => !draft.ready || draft.invalid)) {
      setValidationError(t("centralAssignment.validation.notReady"));
      return false;
    }
    setValidationError(null);
    return true;
  };

  const submit = async () => {
    if (readOnly || subprocessPickerOpen || !validate()) return;
    const common = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      controlGroupId: form.controlGroupId,
      controlClass: form.controlClass || null,
      importance: form.importance || null,
      controlRisk: form.controlRisk || null,
      automationType: form.automationType || null,
      controlPurpose: form.controlPurpose || null,
      nature: form.nature || null,
      controlRelevance: form.controlRelevance,
      triggerType: form.triggerType || null,
      eventDescription: form.triggerType === "EVENT" ? (form.eventDescription.trim() || null) : null,
      operationFrequency: form.triggerType === "DATE" ? (form.operationFrequency || null) : null,
      toBeTested: form.toBeTested === "" ? null : form.toBeTested === "true",
      testAutomationType: form.testAutomationType || null,
      testingTechnique: form.testingTechnique || null,
      evidenceLevel: form.evidenceLevel || null,
      validFrom: form.validFrom || null,
      validTo: form.validTo || null,
      documents: toDocumentAggregateRequest(documents),
      riskAssignments: riskAssignmentDraft.changes,
      controlObjectiveAssignments: objectiveAssignmentDraft.changes,
      requirementAssignments: requirementAssignmentDraft.changes,
    };
    const payload: CreateCentralControlCommand | UpdateCentralControlCommand = mode === "create"
      ? { ...common, code: form.code.trim().toUpperCase(),
          initialSubprocess: selectedSubprocess ? { subprocessId: selectedSubprocess.id, version: selectedSubprocess.version } : undefined }
      : { ...common, status: form.status, version: value?.version ?? 0 };
    if (await onSubmit(payload)) {
      setBaseline(JSON.stringify(normalized(form)));
      onDirtyChange(false);
    }
  };

  const saveDisabled = busy || subprocessPickerOpen || invalidDate || documents.uploading || documents.invalid || !documents.ready
    || [riskAssignmentDraft, objectiveAssignmentDraft, requirementAssignmentDraft].some(draft => !draft.ready || draft.invalid)
    || (!generalDirty && !documents.dirty && !riskAssignmentDraft.dirty && !objectiveAssignmentDraft.dirty && !requirementAssignmentDraft.dirty && !subprocessDraft);

  const selectField = <T extends string>(label: string, selectedValue: T | "", values: readonly T[], key: keyof FormState, prefix: string) => (
    <Field label={label}>{readOnly ? <Text className="objectPageValue">{(selectedValue ? t(prefix + "." + selectedValue) : "—") || "—"}</Text> : <Select value={selectedValue} disabled={readOnly || busy} onChange={(event) => change(key, readValue(event) as never)}><Option value="">{t("common.notSpecified", { defaultValue: "تعیین نشده" })}</Option>{values.map((item) => <Option key={item} value={item}>{t(`${prefix}.${item}`)}</Option>)}</Select>}</Field>
  );

  return (
    <div className="controlObjectPage">
      <CatalogParentHeader objectTitle={form.title || t("control.object.title")} label={t("control.fields.controlGroup")} parentId={form.controlGroupId} required
        parent={selectedGroup ? { code: selectedGroup.code, title: selectedGroup.title, type: t("control.nodeType.group"), status: selectedGroup.status } : null} />

      <DetailTabContainer onTabSelect={(event) => {
        const key = event.detail.tab.getAttribute("data-tab-key") as CentralControlTabKey | null;
        if (key === "general" || key === "documents" || (key === "subprocesses" && showSubprocessTab)
          || (key === "risks" && riskAssignmentPermissions.view) || ((key === "requirements" || key === "regulations") && requirementAssignmentPermissions.view)
          || (key === "controlObjectives" && objectiveAssignmentPermissions.view)) onActiveTabChange(key);
      }}>
        <Tab text={t("control.tabs.general")} selected={activeTab === "general"} data-tab-key="general" />
        <Tab text={t("control.tabs.subprocesses")} selected={activeTab === "subprocesses"} disabled={!showSubprocessTab} data-tab-key="subprocesses" />
        <Tab text={t("control.tabs.regulations")} selected={activeTab === "regulations"} disabled={!requirementAssignmentPermissions.view} data-tab-key="regulations" />
        <Tab text={t("control.tabs.requirements")} selected={activeTab === "requirements"} disabled={!requirementAssignmentPermissions.view} data-tab-key="requirements" />
        <Tab text={t("control.tabs.risks")} selected={activeTab === "risks"} disabled={!riskAssignmentPermissions.view} data-tab-key="risks" />
        <Tab text={t("control.tabs.controlObjectives")} selected={activeTab === "controlObjectives"} disabled={!objectiveAssignmentPermissions.view} data-tab-key="controlObjectives" />
        <Tab text={t("control.tabs.documents")} selected={activeTab === "documents"} data-tab-key="documents" />
      </DetailTabContainer>

      {error ? <MessageStrip design="Negative" onClose={onErrorClose}>{error}</MessageStrip> : null}
      {validationError ? <MessageStrip design="Negative" onClose={() => setValidationError(null)}>{validationError}</MessageStrip> : null}

      <div className="controlObjectBody">
        <div className={activeTab === "general" ? "controlTabPanel" : "controlTabPanel controlTabPanelHidden"}>
          <CatalogFormGrid className="controlFormGrid">
            {mode === "create" && allowControlGroupSelection ? <Field label={t("control.fields.controlGroup")} required fullWidth>
              <Input value={selectedGroup ? `${selectedGroup.code} — ${selectedGroup.title}` : ""} readonly required
                disabled={busy} accessibleName={t("control.fields.controlGroup")}
                icon={<Button design="Transparent" icon="value-help" disabled={busy} accessibleName={controlGroupPickerTitle}
                  aria-haspopup="dialog" tooltip={controlGroupPickerTitle} onClick={() => setControlGroupPickerOpen(true)} />} />
            </Field> : null}
            <Field label={t("control.fields.code")} required>{readOnly ? <Text className="objectPageValue">{(form.code) || "—"}</Text> : <Input value={form.code} readonly={mode !== "create"} disabled={busy} maxlength={64} onInput={(e) => change("code", e.target.value)} />}</Field>
            <Field label={t("control.fields.name")} required>{readOnly ? <Text className="objectPageValue">{(form.title) || "—"}</Text> : <Input value={form.title} readonly={readOnly} disabled={busy} maxlength={255} onInput={(e) => change("title", e.target.value)} />}</Field>

            {selectField(t("control.fields.controlClass"), form.controlClass, CONTROL_CLASSES, "controlClass", "control.controlClass")}
            {selectField(t("control.fields.importance"), form.importance, IMPORTANCE_VALUES, "importance", "control.importance")}
            {selectField(t("control.fields.controlRisk"), form.controlRisk, CONTROL_RISKS, "controlRisk", "control.controlRisk")}
            {selectField(t("control.fields.automationType"), form.automationType, AUTOMATION_TYPES, "automationType", "control.automationType")}
            {selectField(t("control.fields.controlPurpose"), form.controlPurpose, PURPOSES, "controlPurpose", "control.controlPurpose")}
            {selectField(t("control.fields.nature"), form.nature, NATURES, "nature", "control.nature")}
            <Field label={t("control.fields.controlRelevance")} fullWidth>
              {readOnly ? <Text className="objectPageValue">{form.controlRelevance.map((item) => t(`control.controlRelevance.${item}`)).join("، ") || "—"}</Text> : <div className="controlRelevanceField">
                <div className="controlRelevanceActions">
                  <Button
                    design="Transparent"
                    disabled={readOnly || busy}
                    onClick={() => change("controlRelevance", allRelevanceSelected ? [] : [...RELEVANCE_VALUES])}
                  >
                    {t(allRelevanceSelected ? "control.actions.clearSelection" : "control.actions.selectAll")}
                  </Button>
                </div>
                <MultiComboBox
                  className="controlRelevanceMultiCombo"
                  disabled={readOnly || busy}
                  onSelectionChange={(event) => {
                    const selected = (event.detail.items ?? [])
                      .map((item) => item.getAttribute("data-value") as CentralControlRelevance)
                      .filter(Boolean);
                    change("controlRelevance", selected);
                  }}
                >
                  {RELEVANCE_VALUES.map((item) => <MultiComboBoxItem key={item} data-value={item} text={t(`control.controlRelevance.${item}`)} selected={form.controlRelevance.includes(item)} />)}
                </MultiComboBox>
              </div>}
            </Field>
            <Field label={t("control.fields.triggerType")}>
              {readOnly ? <Text className="objectPageValue">{(form.triggerType ? t("control.triggerType." + form.triggerType) : "—") || "—"}</Text> : <Select value={form.triggerType} disabled={readOnly || busy} onChange={(event) => changeTrigger(readValue(event) as FormState["triggerType"])}>
                <Option value="">{t("common.notSpecified", { defaultValue: "تعیین نشده" })}</Option>
                {TRIGGERS.map((item) => <Option key={item} value={item}>{t(`control.triggerType.${item}`)}</Option>)}
              </Select>}
            </Field>
            <Field label={t("control.fields.operationFrequency")}>{readOnly ? <Text className="objectPageValue">{(form.operationFrequency ? t("control.operationFrequency." + form.operationFrequency) : "—") || "—"}</Text> : <Select value={form.operationFrequency} disabled={readOnly || busy || form.triggerType !== "DATE"} onChange={(e) => change("operationFrequency", readValue(e) as FormState["operationFrequency"])}><Option value="">{t("common.notSpecified", { defaultValue: "تعیین نشده" })}</Option>{FREQUENCIES.map((item) => <Option key={item} value={item}>{t(`control.operationFrequency.${item}`)}</Option>)}</Select>}</Field>
            <Field label={t("control.fields.eventDescription")} fullWidth>
              {readOnly ? <Text className="objectPageValue">{(form.eventDescription) || "—"}</Text> : <TextArea
                rows={3}
                value={form.eventDescription}
                readonly={readOnly}
                disabled={busy || form.triggerType !== "EVENT"}
                maxlength={1000}
                onInput={(event) => change("eventDescription", event.target.value)}
              />}
            </Field>
            <Field label={t("control.fields.toBeTested")}>{readOnly ? <Text className="objectPageValue">{(form.toBeTested ? t(form.toBeTested === "true" ? "common.yes" : "common.no") : "—") || "—"}</Text> : <Select value={form.toBeTested} disabled={readOnly || busy} onChange={(e) => change("toBeTested", readValue(e) as FormState["toBeTested"])}><Option value="">{t("common.notSpecified", { defaultValue: "تعیین نشده" })}</Option><Option value="true">{t("common.yes", { defaultValue: "بله" })}</Option><Option value="false">{t("common.no", { defaultValue: "خیر" })}</Option></Select>}</Field>
            {selectField(t("control.fields.testAutomationType"), form.testAutomationType, TEST_AUTOMATION, "testAutomationType", "control.testAutomationType")}
            {selectField(t("control.fields.testingTechnique"), form.testingTechnique, TESTING_TECHNIQUES, "testingTechnique", "control.testingTechnique")}
            {selectField(t("control.fields.evidenceLevel"), form.evidenceLevel, EVIDENCE_LEVELS, "evidenceLevel", "control.evidenceLevel")}
            <Field label={t("control.fields.testPlan")}>{readOnly ? <Text className="objectPageValue">{"—"}</Text> : <Input value="" disabled accessibleName={t("control.fields.testPlan")} />}<Text>{t("control.testPlan.deferred")}</Text></Field>
            <Field label={t("control.fields.status")}>{mode === "create" ? <ObjectStatus state="Positive">{t("common.active")}</ObjectStatus> : readOnly ? <ObjectStatus state={form.status === "ACTIVE" ? "Positive" : "None"}>{t("control.status." + form.status)}</ObjectStatus> : <Select value={form.status} disabled={mode !== "edit" || busy} onChange={(e) => change("status", e.target.value as CentralControlEditableStatus)}><Option value="ACTIVE">{t("control.status.ACTIVE")}</Option><Option value="INACTIVE">{t("control.status.INACTIVE")}</Option></Select>}</Field>
            <Field label={t("control.fields.createdAt")}>{readOnly ? <Text className="objectPageValue">{formatPersianDate(value?.createdAt)}</Text> : <Input value={formatPersianDate(value?.createdAt)} readonly />}</Field>
            <div className="controlDateRangeRow">
              <Field label={t("control.fields.validFrom")}>{readOnly ? <Text className="objectPageValue">{(formatPersianDate(form.validFrom)) || "—"}</Text> : <PersianDatePicker value={form.validFrom} readonly={readOnly} disabled={busy} accessibleName={t("control.fields.validFrom")} invalidValueMessage={t("control.validation.invalidDate")} onChange={(next) => change("validFrom", next)} onDraftStateChange={(next) => setDateDrafts((current) => ({ ...current, validFrom: next }))} />}</Field>
              <Field label={t("control.fields.validTo")}>{readOnly ? <Text className="objectPageValue">{(formatPersianDate(form.validTo)) || "—"}</Text> : <PersianDatePicker value={form.validTo} readonly={readOnly} disabled={busy} accessibleName={t("control.fields.validTo")} invalidValueMessage={t("control.validation.invalidDate")} onChange={(next) => change("validTo", next)} onDraftStateChange={(next) => setDateDrafts((current) => ({ ...current, validTo: next }))} />}</Field>
            </div>
            <Field label={t("control.fields.description")} fullWidth>{readOnly ? <Text className="objectPageValue">{(form.description) || "—"}</Text> : <TextArea rows={3} value={form.description} readonly={readOnly} disabled={busy} onInput={(e) => change("description", e.target.value)} />}</Field>
          </CatalogFormGrid>
        </div>

        <div className={activeTab === "subprocesses" ? "controlTabPanel" : "controlTabPanel controlTabPanelHidden"}>
          {canSelectSubprocess ? <InitialControlSubprocessTab selection={selectedSubprocess} editable={!initialSubprocess} busy={busy}
            pickerOpen={subprocessPickerOpen} onChange={next => { setSubprocessDraft(next); setValidationError(null); }}
            onPickerOpenChange={setSubprocessPickerOpen} />
            : value?.id && showSubprocessTab ? <ControlSubprocessScopesTab controlId={value.id} /> : null}
        </div>

        <div className={activeTab === "risks" ? "controlTabPanel" : "controlTabPanel controlTabPanelHidden"}>{riskAssignmentPermissions.view ? <ControlRiskTemplateAssignmentsTab canonicalRows={value?.relations?.riskAssignments} controlId={value?.id ?? null} readOnly={readOnly} busy={busy} onDraftStateChange={setRiskAssignmentDraft} /> : null}</div>
        <div className={activeTab === "requirements" || activeTab === "regulations" ? "controlTabPanel" : "controlTabPanel controlTabPanelHidden"}>
          {requirementAssignmentPermissions.view ? <ControlRequirementAssignmentsTab canonicalRows={value?.relations?.requirementAssignments}
            controlId={value?.id ?? null} readOnly={readOnly} busy={busy} showRegulations={activeTab === "regulations"}
            onDraftStateChange={setRequirementAssignmentDraft} /> : null}
        </div>
        <div className={activeTab === "controlObjectives" ? "controlTabPanel" : "controlTabPanel controlTabPanelHidden"}>{objectiveAssignmentPermissions.view ? <ControlControlObjectiveAssignmentsTab canonicalRows={value?.relations?.controlObjectiveAssignments} controlId={value?.id ?? null} readOnly={readOnly} busy={busy} onDraftStateChange={setObjectiveAssignmentDraft} /> : null}</div>

        <div className={activeTab === "documents" ? "controlTabPanel" : "controlTabPanel controlTabPanelHidden"}>
          <DocumentManager targetType="CENTRAL_CONTROL" targetId={value?.id ?? null} readOnly={readOnly || !permissions.documentUpload} showActions={!readOnly && permissions.documentUpload} busy={busy} persistenceMode="PARENT_SAVE" aggregateError={documentError} onDraftStateChange={setDocuments} title={t("control.tabs.documents")} />
        </div>
      </div>

      {controlGroupPickerOpen ? <SelectDialog open headerText={controlGroupPickerTitle} selectionMode="Single"
        listProps={{ noDataText: t("common.noData") }}
        onSearchInput={(event) => setControlGroupSearch(event.detail.value)}
        onSearchReset={() => setControlGroupSearch("")}
        onConfirm={(event) => {
          const groupId = event.detail.selectedItems[0]?.dataset.controlGroupId;
          if (groupId && groups.some((group) => group.id === groupId)) change("controlGroupId", groupId);
        }}
        onClose={() => setControlGroupPickerOpen(false)}>
        {groups.filter((group) => `${group.code} ${group.title}`.toLocaleLowerCase().includes(controlGroupSearchTerm))
          .map((group) => <ListItemStandard key={group.id} data-control-group-id={group.id}
            description={group.code} selected={group.id === form.controlGroupId}>{group.title}</ListItemStandard>)}
      </SelectDialog> : null}

      <DialogFooter>
        {mode === "view" ? <>
          <Button design="Emphasized" disabled={busy || !permissions.update} onClick={onEdit}>{t("common.edit", { defaultValue: "ویرایش" })}</Button>
          <Button design="Transparent" disabled={busy} onClick={onCancel}>{t("common.close", { defaultValue: "بستن" })}</Button>
        </> : <><Button design="Emphasized" disabled={saveDisabled} onClick={submit}>{t("control.actions.submit")}</Button><Button design="Transparent" disabled={busy} onClick={onCancel}>{t("common.cancel", { defaultValue: "انصراف" })}</Button></>}
      </DialogFooter>

    </div>
  );
}
