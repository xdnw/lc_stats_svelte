import { describe, expect, it } from "vitest";
import { sanitizeConflictCustomColumn } from "./conflictCustomColumns";
import type { GridQueryState } from "./grid/types";
import {
    applyConflictTableAllianceScopeSelection,
    applyConflictTableColumnPreset,
    applyConflictTableGridStateChange,
    buildConflictTableViewConfig,
    createConflictTableQueryDefaults,
    getConflictTableCustomColumnCapabilities,
} from "./conflictTableRouteState";
import {
    DEFAULT_CONFLICT_TABLE_LAYOUT_PRESET,
    createDefaultConflictTableLayoutState,
} from "./conflictTablePresets";

function createGridState(overrides?: Partial<GridQueryState>): GridQueryState {
    return {
        sort: null,
        filters: {},
        pageIndex: 0,
        pageSize: 10,
        visibleColumnKeys: ["name", "dealt:damage", "off:wars"],
        columnOrderKeys: ["name", "dealt:damage", "off:wars", "def:wars"],
        expandedRowIds: [],
        selectedRowIds: [],
        ...overrides,
    };
}

describe("conflictTableRouteState", () => {
    it("builds shared conflict-table query defaults without route-local duplication", () => {
        expect(createConflictTableQueryDefaults()).toEqual({
            layout: "coalition",
            sort: DEFAULT_CONFLICT_TABLE_LAYOUT_PRESET.sort,
            order: "desc",
            columns: DEFAULT_CONFLICT_TABLE_LAYOUT_PRESET.columns.join("."),
            scope: null,
            sc0: null,
            sc1: null,
        });
    });

    it("builds scoped conflict-table view configs", () => {
        const layoutState = createDefaultConflictTableLayoutState();
        layoutState.statsMode = "scoped";
        layoutState.scopeEntity = "alliance";
        layoutState.scopedIdsByCoalition = [[101, 102], [201]];

        expect(
            buildConflictTableViewConfig({
                layoutState,
                customColumnsForGrid: [],
            }),
        ).toEqual({
            customColumns: [],
            statsMode: "scoped",
            scope: {
                entity: "alliance",
                coalitionEntityIds: [[101, 102], [201]],
            },
        });
    });

    it("collapses all-alliance selections back to full mode", () => {
        const layoutState = createDefaultConflictTableLayoutState();

        const nextState = applyConflictTableAllianceScopeSelection({
            layoutState,
            coalitionIndex: 0,
            ids: [101, 102],
            scopeCoalitions: [
                { alliance_ids: [101, 102] },
                { alliance_ids: [201] },
            ],
        });

        expect(
            buildConflictTableViewConfig({
                layoutState: nextState,
                customColumnsForGrid: [],
                scopeCoalitions: [
                    { alliance_ids: [101, 102] },
                    { alliance_ids: [201] },
                ],
            }),
        ).toEqual({
            customColumns: [],
            statsMode: "full",
            scope: null,
        });
    });

    it("applies grid state changes with canonicalized visible columns and page-size preference", () => {
        const layoutState = createDefaultConflictTableLayoutState();
        layoutState.layout = 2;
        layoutState.columns = ["name", "alliance", "dealt:damage"];

        const result = applyConflictTableGridStateChange({
            layoutState,
            state: createGridState({
                sort: { key: "off:wars", dir: "asc" },
                pageSize: 25,
                visibleColumnKeys: ["dealt:damage"],
                columnOrderKeys: ["dealt:damage", "alliance", "name"],
            }),
            pageSizePreference: null,
        });

        expect(result.changed).toBe(true);
        expect(result.layoutChanged).toBe(true);
        expect(result.nextPageSizePreference).toBe(25);
        expect(result.nextLayoutState.sort).toBe("off:wars");
        expect(result.nextLayoutState.order).toBe("asc");
        expect(result.nextLayoutState.columns).toEqual(["alliance", "name", "dealt:damage"]);
    });

    it("treats scoped grid initialization as a no-op when only route view state is preserved", () => {
        const layoutState = createDefaultConflictTableLayoutState();
        layoutState.layout = 1;
        layoutState.columns = ["name", "dealt:damage", "off:wars"];
        layoutState.statsMode = "scoped";
        layoutState.scopeEntity = "alliance";
        layoutState.scopedIdsByCoalition = [[], [11657]];

        const result = applyConflictTableGridStateChange({
            layoutState,
            state: createGridState({
                sort: { key: "off:wars", dir: "desc" },
                visibleColumnKeys: ["name", "dealt:damage", "off:wars"],
                columnOrderKeys: ["name", "dealt:damage", "off:wars"],
            }),
            pageSizePreference: null,
        });

        expect(result.changed).toBe(false);
        expect(result.layoutChanged).toBe(false);
        expect(result.nextLayoutState).toBe(layoutState);
        expect(result.nextPageSizePreference).toBeNull();
    });

    it("applies column presets while preserving scoped view state", () => {
        const customColumn = sanitizeConflictCustomColumn({
            kind: "row-formula",
            label: "Net damage delta",
            formula: {
                kind: "numeric",
                display: "money",
                expr: {
                    kind: "binary",
                    op: "sub",
                    left: { kind: "metric", metric: "dealt:damage" },
                    right: { kind: "metric", metric: "loss:damage" },
                },
            },
        });
        const layoutState = createDefaultConflictTableLayoutState();
        layoutState.statsMode = "scoped";
        layoutState.scopeEntity = "alliance";
        layoutState.scopedIdsByCoalition = [[101], [201]];

        const result = applyConflictTableColumnPreset({
            layoutState,
            preset: {
                columns: ["name", customColumn!.id],
                sort: customColumn!.id,
                order: "desc",
                customColumns: [customColumn!],
            },
        });

        expect(result.changed).toBe(true);
        expect(result.nextState.customColumns).toEqual([customColumn]);
        expect(result.nextState.columns).toEqual(["name", customColumn!.id]);
        expect(result.nextState.statsMode).toBe("scoped");
        expect(result.nextState.scopeEntity).toBe("alliance");
        expect(result.nextState.scopedIdsByCoalition).toEqual([[101], [201]]);
    });

    it("drops member-rollup columns when scoped Alliance mode becomes active", () => {
        const memberRollup = sanitizeConflictCustomColumn({
            kind: "member-rollup",
            label: "Scoped wars",
            reducer: "count",
            display: "number",
            expr: {
                kind: "compare",
                op: "gt",
                left: { kind: "metric", metric: "off:wars" },
                right: { kind: "value", value: 0 },
            },
        });
        const layoutState = createDefaultConflictTableLayoutState();
        layoutState.layout = 1;
        layoutState.columns = ["name", memberRollup!.id, "off:wars"];
        layoutState.customColumns = [memberRollup!];

        const nextState = applyConflictTableAllianceScopeSelection({
            layoutState,
            coalitionIndex: 1,
            ids: [201],
            scopeCoalitions: [
                { alliance_ids: [101, 102] },
                { alliance_ids: [201, 202] },
            ],
        });

        expect(nextState.customColumns).toEqual([]);
        expect(nextState.columns).toEqual(["name", "off:wars"]);
        expect(getConflictTableCustomColumnCapabilities(nextState)).toEqual({
            allowMemberRollups: false,
        });
    });
});