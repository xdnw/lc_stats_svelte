import type { ColumnPreset } from "./columnPresets";
import {
    filterConflictCustomColumnsForLayout,
    getConflictCustomColumnIdsForLayout,
    type ConflictCustomColumnCapabilities,
    type ConflictCustomColumnConfig,
} from "./conflictCustomColumns";
import type { ConflictGridScopeConfig, ConflictGridViewConfig } from "./conflictGrid/protocol";
import { ConflictGridLayout } from "./conflictGrid/rowIds";
import { parseConflictLayoutQuery } from "./conflictLayoutQueryState";
import type { GridPageSize, GridQueryState } from "./grid/types";
import {
    normalizeConflictGridScopeIds,
} from "./conflictGrid/protocol";
import {
    DEFAULT_CONFLICT_TABLE_LAYOUT_PRESET,
    createDefaultConflictTableLayoutState,
    isConflictTableLayoutStateEqual,
    type ConflictTableLayoutPreset,
    type ConflictTableLayoutState,
} from "./conflictTablePresets";
import { normalizeConflictLayoutColumns } from "./conflictLayoutQueryState";

export type ConflictTableScopeCoalition = {
    alliance_ids: number[];
};

type ConflictTableComparableStateInput = {
    sort: string;
    order: "asc" | "desc";
    columns: string[];
    customColumns?: ConflictCustomColumnConfig[];
    statsMode?: ConflictTableLayoutState["statsMode"];
    scopeEntity?: ConflictTableLayoutState["scopeEntity"];
    scopedIdsByCoalition?: ConflictTableLayoutState["scopedIdsByCoalition"];
};

export function parseConflictTableRouteState(
    query: URLSearchParams,
    defaults: ConflictTableLayoutState = createDefaultConflictTableLayoutState(),
): ConflictTableLayoutState {
    return sanitizeConflictTableScopedCustomColumns(
        parseConflictLayoutQuery(query, defaults),
    );
}

export function createConflictTableQueryDefaults(): {
    layout: "coalition";
    sort: string;
    order: "desc";
    columns: string;
    scope: null;
    sc0: null;
    sc1: null;
} {
    return {
        layout: "coalition",
        sort: DEFAULT_CONFLICT_TABLE_LAYOUT_PRESET.sort,
        order: "desc",
        columns: DEFAULT_CONFLICT_TABLE_LAYOUT_PRESET.columns.join("."),
        scope: null,
        sc0: null,
        sc1: null,
    };
}

export function getConflictTableActiveCustomColumnIds(
    layoutState: ConflictTableLayoutState,
): string[] {
    return getConflictCustomColumnIdsForLayout(
        layoutState.layout,
        layoutState.customColumns,
        getConflictTableCustomColumnCapabilities(layoutState),
    );
}

export function getConflictTableCustomColumnsForGrid(
    layoutState: ConflictTableLayoutState,
): ConflictCustomColumnConfig[] {
    return filterConflictCustomColumnsForLayout(
        layoutState.layout,
        layoutState.customColumns,
        getConflictTableCustomColumnCapabilities(layoutState),
    );
}

export function getConflictTableCustomColumnCapabilities(
    layoutState: Pick<ConflictTableLayoutState, "layout" | "statsMode" | "scopeEntity">,
): ConflictCustomColumnCapabilities {
    return {
        allowMemberRollups: !(
            layoutState.layout === ConflictGridLayout.ALLIANCE &&
            layoutState.statsMode === "scoped" &&
            layoutState.scopeEntity === "alliance"
        ),
    };
}

function sanitizeConflictTableScopedCustomColumns(
    layoutState: ConflictTableLayoutState,
): ConflictTableLayoutState {
    const capabilities = getConflictTableCustomColumnCapabilities(layoutState);
    if (capabilities.allowMemberRollups) {
        return layoutState;
    }

    const customColumns = filterConflictCustomColumnsForLayout(
        layoutState.layout,
        layoutState.customColumns,
        capabilities,
    );
    if (customColumns.length === layoutState.customColumns.length) {
        return layoutState;
    }

    return {
        ...layoutState,
        columns: normalizeConflictLayoutColumns(layoutState.layout, layoutState.columns, {
            customColumnIds: getConflictCustomColumnIdsForLayout(
                layoutState.layout,
                customColumns,
                capabilities,
            ),
        }),
        customColumns,
    };
}

export function buildConflictTableViewConfig(options: {
    layoutState: ConflictTableLayoutState;
    customColumnsForGrid: ConflictCustomColumnConfig[];
    scopeCoalitions?: ConflictTableScopeCoalition[] | null;
}): ConflictGridViewConfig {
    const normalizedLayoutState = normalizeConflictTableScopeState(
        options.layoutState,
        options.scopeCoalitions,
    );
    const scope: ConflictGridScopeConfig | null =
        normalizedLayoutState.statsMode === "scoped" &&
        normalizedLayoutState.scopeEntity
            ? {
                entity: normalizedLayoutState.scopeEntity,
                coalitionEntityIds: [
                    [...normalizedLayoutState.scopedIdsByCoalition[0]],
                    [...normalizedLayoutState.scopedIdsByCoalition[1]],
                ],
            }
            : null;

    return {
        customColumns: options.customColumnsForGrid,
        statsMode: normalizedLayoutState.statsMode,
        scope,
    };
}

function normalizeScopedIdsAgainstAvailable(
    scopedIds: number[],
    availableIds: number[],
): number[] {
    if (availableIds.length === 0) {
        return [];
    }
    const availableIdSet = new Set(availableIds);
    return scopedIds.filter((id) => availableIdSet.has(id));
}

export function normalizeConflictTableScopeState(
    layoutState: ConflictTableLayoutState,
    scopeCoalitions?: ConflictTableScopeCoalition[] | null,
): ConflictTableLayoutState {
    const scopedIdsByCoalition: [number[], number[]] = [
        [...layoutState.scopedIdsByCoalition[0]],
        [...layoutState.scopedIdsByCoalition[1]],
    ];

    if (layoutState.scopeEntity !== "alliance") {
        const hasAnyScopedIds =
            scopedIdsByCoalition[0].length > 0 || scopedIdsByCoalition[1].length > 0;
        return {
            ...layoutState,
            statsMode:
                layoutState.statsMode === "scoped" &&
                layoutState.scopeEntity != null &&
                hasAnyScopedIds
                    ? "scoped"
                    : "full",
            scopeEntity:
                layoutState.statsMode === "scoped" && hasAnyScopedIds
                    ? layoutState.scopeEntity
                    : null,
            scopedIdsByCoalition,
        };
    }

    const availableIdsByCoalition: [number[], number[]] = [
        normalizeConflictGridScopeIds(scopeCoalitions?.[0]?.alliance_ids ?? []),
        normalizeConflictGridScopeIds(scopeCoalitions?.[1]?.alliance_ids ?? []),
    ];
    const hasAvailableCoalitionIds =
        availableIdsByCoalition[0].length > 0 || availableIdsByCoalition[1].length > 0;
    if (!hasAvailableCoalitionIds) {
        const hasAnyScopedIds =
            scopedIdsByCoalition[0].length > 0 || scopedIdsByCoalition[1].length > 0;
        return {
            ...layoutState,
            statsMode: hasAnyScopedIds ? "scoped" : "full",
            scopeEntity: hasAnyScopedIds ? "alliance" : null,
            scopedIdsByCoalition,
        };
    }

    const filteredScopedIdsByCoalition: [number[], number[]] = [
        availableIdsByCoalition[0].length > 0
            ? normalizeScopedIdsAgainstAvailable(
                scopedIdsByCoalition[0],
                availableIdsByCoalition[0],
            )
            : scopedIdsByCoalition[0],
        availableIdsByCoalition[1].length > 0
            ? normalizeScopedIdsAgainstAvailable(
                scopedIdsByCoalition[1],
                availableIdsByCoalition[1],
            )
            : scopedIdsByCoalition[1],
    ];

    const hasNarrowerScopedSelection = filteredScopedIdsByCoalition.some(
        (scopedIds, coalitionIndex) => {
            const availableIds = availableIdsByCoalition[coalitionIndex as 0 | 1];
            return (
                scopedIds.length > 0 &&
                (availableIds.length === 0 || scopedIds.length < availableIds.length)
            );
        },
    );

    return {
        ...layoutState,
        statsMode: hasNarrowerScopedSelection ? "scoped" : "full",
        scopeEntity: hasNarrowerScopedSelection ? "alliance" : null,
        scopedIdsByCoalition: filteredScopedIdsByCoalition,
    };
}

export function applyConflictTableAllianceScopeSelection(options: {
    layoutState: ConflictTableLayoutState;
    coalitionIndex: 0 | 1;
    ids: number[];
    scopeCoalitions?: ConflictTableScopeCoalition[] | null;
}): ConflictTableLayoutState {
    const nextScopedIdsByCoalition: [number[], number[]] = [
        [...options.layoutState.scopedIdsByCoalition[0]],
        [...options.layoutState.scopedIdsByCoalition[1]],
    ];
    nextScopedIdsByCoalition[options.coalitionIndex] = [...options.ids];

    return sanitizeConflictTableScopedCustomColumns(
        normalizeConflictTableScopeState(
            {
                ...options.layoutState,
                statsMode: "scoped",
                scopeEntity: "alliance",
                scopedIdsByCoalition: nextScopedIdsByCoalition,
            },
            options.scopeCoalitions,
        ),
    );
}

export function buildConflictTableGridInitialState(options: {
    layoutState: ConflictTableLayoutState;
    pageSizePreference: GridPageSize | null;
}): Partial<GridQueryState> {
    const normalizedColumns = normalizeConflictLayoutColumns(
        options.layoutState.layout,
        options.layoutState.columns,
        {
            customColumnIds: getConflictTableActiveCustomColumnIds(options.layoutState),
        },
    );

    return {
        sort: {
            key: options.layoutState.sort,
            dir: options.layoutState.order,
        },
        visibleColumnKeys: [...normalizedColumns],
        columnOrderKeys: [...normalizedColumns],
        pageIndex: 0,
        pageSize: options.pageSizePreference ?? 10,
        filters: {},
        expandedRowIds: [],
        selectedRowIds: [],
    };
}

export function isSameConflictTableRouteLayoutState(
    layoutState: ConflictTableLayoutState,
    input: ConflictTableComparableStateInput,
): boolean {
    return isConflictTableLayoutStateEqual(layoutState, {
        sort: input.sort,
        order: input.order === "asc" ? "asc" : "desc",
        columns: input.columns,
        customColumns: input.customColumns ?? [],
        statsMode: input.statsMode ?? layoutState.statsMode,
        scopeEntity: input.scopeEntity ?? layoutState.scopeEntity,
        scopedIdsByCoalition:
            input.scopedIdsByCoalition ?? layoutState.scopedIdsByCoalition,
    });
}

export function applyConflictTableLayoutSelection(
    layoutState: ConflictTableLayoutState,
    layout: number,
): ConflictTableLayoutState {
    const nextLayout =
        layout === ConflictGridLayout.ALLIANCE
            ? ConflictGridLayout.ALLIANCE
            : layout === ConflictGridLayout.NATION
              ? ConflictGridLayout.NATION
              : ConflictGridLayout.COALITION;

    return sanitizeConflictTableScopedCustomColumns({
        ...layoutState,
        layout: nextLayout,
        columns: normalizeConflictLayoutColumns(
            nextLayout,
            layoutState.columns,
            {
                customColumnIds: getConflictTableActiveCustomColumnIds(layoutState),
            },
        ),
    });
}

export function applyConflictTableLayoutPreset(options: {
    layoutState: ConflictTableLayoutState;
    preset: ConflictTableLayoutPreset;
}): { changed: boolean; nextState: ConflictTableLayoutState } {
    const nextOrder: "asc" | "desc" =
        options.preset.order === "asc" ? "asc" : "desc";
    const nextColumns = normalizeConflictLayoutColumns(
        options.layoutState.layout,
        options.preset.columns,
        {
            customColumnIds: [],
        },
    );
    const changed = !isSameConflictTableRouteLayoutState(options.layoutState, {
        sort: options.preset.sort,
        order: nextOrder,
        columns: nextColumns,
        customColumns: [],
    });

    return {
        changed,
        nextState: {
            ...options.layoutState,
            columns: nextColumns,
            sort: options.preset.sort,
            order: nextOrder,
            customColumns: [],
        },
    };
}

export function applyConflictTableColumnPreset(options: {
    layoutState: ConflictTableLayoutState;
    preset: ColumnPreset;
}): { changed: boolean; nextState: ConflictTableLayoutState } {
    const nextCustomColumns = Array.isArray(options.preset.customColumns)
        ? [...options.preset.customColumns]
        : [];
    const nextSort = options.preset.sort || options.layoutState.sort;
    const nextOrder: "asc" | "desc" =
        options.preset.order === "asc"
            ? "asc"
            : options.preset.order === "desc"
              ? "desc"
              : options.layoutState.order;
    const nextColumns = Array.isArray(options.preset.columns)
        ? normalizeConflictLayoutColumns(
            options.layoutState.layout,
            options.preset.columns,
            {
                customColumnIds: getConflictCustomColumnIdsForLayout(
                    options.layoutState.layout,
                    nextCustomColumns,
                ),
            },
        )
        : normalizeConflictLayoutColumns(
            options.layoutState.layout,
            options.layoutState.columns,
            {
                customColumnIds: getConflictCustomColumnIdsForLayout(
                    options.layoutState.layout,
                    nextCustomColumns,
                ),
            },
        );
    const changed = !isSameConflictTableRouteLayoutState(options.layoutState, {
        sort: nextSort,
        order: nextOrder,
        columns: nextColumns,
        customColumns: nextCustomColumns,
    });

    return {
        changed,
        nextState: sanitizeConflictTableScopedCustomColumns({
            ...options.layoutState,
            columns: nextColumns,
            sort: nextSort,
            order: nextOrder,
            customColumns: nextCustomColumns,
        }),
    };
}

export function applyConflictTableGridStateChange(options: {
    layoutState: ConflictTableLayoutState;
    state: GridQueryState;
    pageSizePreference: GridPageSize | null;
}): {
    changed: boolean;
    layoutChanged: boolean;
    nextLayoutState: ConflictTableLayoutState;
    nextPageSizePreference: GridPageSize | null;
} {
    const visible = new Set(options.state.visibleColumnKeys);
    const orderedVisible = options.state.columnOrderKeys.filter((key) => visible.has(key));
    const nextColumns = normalizeConflictLayoutColumns(
        options.layoutState.layout,
        orderedVisible.length > 0 ? orderedVisible : options.layoutState.columns,
        {
            customColumnIds: getConflictTableActiveCustomColumnIds(options.layoutState),
        },
    );
    const nextSort = options.state.sort?.key ?? DEFAULT_CONFLICT_TABLE_LAYOUT_PRESET.sort;
    const nextOrder: "asc" | "desc" =
        options.state.sort?.dir === "asc" ? "asc" : "desc";
    const nextPageSizePreference = options.state.pageSize === 10
        ? null
        : options.state.pageSize;
    const layoutChanged = !isSameConflictTableRouteLayoutState(options.layoutState, {
        sort: nextSort,
        order: nextOrder,
        columns: nextColumns,
        customColumns: options.layoutState.customColumns,
    });
    const changed = layoutChanged || options.pageSizePreference !== nextPageSizePreference;

    return {
        changed,
        layoutChanged,
        nextLayoutState: layoutChanged
            ? {
                ...options.layoutState,
                columns: nextColumns,
                sort: nextSort,
                order: nextOrder,
            }
            : options.layoutState,
        nextPageSizePreference,
    };
}