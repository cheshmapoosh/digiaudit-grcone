export interface ValidityRange {
    validFrom: string | null;
    validTo: string | null;
}

export function intersectValidity(subprocess: ValidityRange, item: Partial<ValidityRange>): ValidityRange | null {
    const itemFrom = item.validFrom ?? null;
    const itemTo = item.validTo ?? null;
    const from = subprocess.validFrom === null || (itemFrom !== null && itemFrom > subprocess.validFrom)
        ? itemFrom : subprocess.validFrom;
    const to = subprocess.validTo === null || (itemTo !== null && itemTo < subprocess.validTo)
        ? itemTo : subprocess.validTo;
    return from !== null && to !== null && from > to ? null : { validFrom: from, validTo: to };
}

export function resolveSubprocessScopeValidity<Row extends ValidityRange & {
    editState: string;
    original: { status: string } | null;
}>(
    rows: Row[],
    options: (Partial<ValidityRange> & { id: string })[],
    subprocessValidity: ValidityRange,
    itemId: (row: Row) => string,
) {
    const ranges = new Map(options.map(item => [item.id, intersectValidity(subprocessValidity, item)]));
    let hasDisjointDraft = false;
    const datedRows = rows.map(row => {
        if (row.editState === "FINAL" || row.editState === "DRAFT_PENDING_DELETE"
            || (row.original && row.original.status !== "DELETED")) return row;
        const range = ranges.get(itemId(row));
        if (range) return { ...row, ...range };
        hasDisjointDraft = true;
        return { ...row, validFrom: null, validTo: null };
    });
    return { ranges, datedRows, hasDisjointDraft };
}
