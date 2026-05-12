import type { ColumnPreset } from "./columnPresets";
import {
    filterConflictCustomColumnsForLayout,
    getConflictCustomColumnIdsForLayout,
    type ConflictCustomColumnConfig,
} from "./conflictCustomColumns";
import type { ConflictGridScopeConfig, ConflictGridViewConfig } from "./conflictGrid/protocol";
import { ConflictGridLayout } from "./conflictGrid/rowIds";
import { parseConflictLayoutQuery } from "./conflictLayoutQueryState";
import type { GridPageSize, GridQueryState } from "./grid/types";
import {
    DEFAULT_CONFLICT_TABLE_LAYOUT_PRESET,
    createDefaultConflictTableLayoutState,
    isConflictTableLayoutStateEqual,
    type ConflictTableLayoutPreset,
    type ConflictTableLayoutState,
} from "./conflictTablePresets";
import { normalizeConflictLayoutColumns } from "./conflictLayoutQueryState";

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
    return parseConflictLayoutQuery(query, defaults);
}

export function getConflictTableActiveCustomColumnIds(
    layoutState: ConflictTableLayoutState,
): string[] {
    return getConflictCustomColumnIdsForLayout(
        layoutState.layout,
        layoutState.customColumns,
    );
}

export function getConflictTableCustomColumnsForGrid(
    layoutState: ConflictTableLayoutState,
): ConflictCustomColumnConfig[] {
    return filterConflictCustomColumnsForLayout(
        layoutState.layout,
        layoutState.customColumns,
    );
}

export function buildConflictTableViewConfig(options: {
    layoutState: ConflictTableLayoutState;
    customColumnsForGrid: ConflictCustomColumnConfig[];
}): ConflictGridViewConfig {
    const scope: ConflictGridScopeConfig | null =
        options.layoutState.statsMode === "scoped" && options.layoutState.scopeEntity
            ? {
                entity: options.layoutState.scopeEntity,
                coalitionEntityIds: [
                    [...options.layoutState.scopedIdsByCoalition[0]],
                    [...options.layoutState.scopedIdsByCoalition[1]],
                ],
            }
            : null;

    return {
        customColumns: options.customColumnsForGrid,
        statsMode: options.layoutState.statsMode,
        scope,
    };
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

    return {
        ...layoutState,
        layout: nextLayout,
        columns: normalizeConflictLayoutColumns(
            nextLayout,
            layoutState.columns,
            {
                customColumnIds: getConflictTableActiveCustomColumnIds(layoutState),
            },
        ),
    };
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
        nextState: {
            ...options.layoutState,
            columns: nextColumns,
            sort: nextSort,
            order: nextOrder,
            customColumns: nextCustomColumns,
        },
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