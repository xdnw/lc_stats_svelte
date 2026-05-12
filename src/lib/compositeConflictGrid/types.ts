import type {
    GridExportResult,
    GridPageResult,
    GridPageRow,
    GridQueryState,
    GridRowId,
    GridSummaryByColumnKey,
} from "../grid/types";
import type { ConflictGridLayoutValue } from "../conflictGrid/rowIds";
import type { MetricCard, RankingCard, ScopeSnapshot } from "../kpi";
import type {
    ConflictGridPrewarmResult,
    ConflictGridScopeEntity,
    ConflictGridScopeWarmResult,
    ConflictGridViewConfig,
    ConflictKpiRankingRow,
} from "../conflictGrid/protocol";
import type {
    CompositeConflictGridBootstrapPayload,
    CompositeConflictGridDatasetRef,
    CompositeConflictGridResolveResult,
} from "./protocol";

export type CompositeConflictGridClient = {
    readonly conflictId: string;
    readonly datasetRef: CompositeConflictGridDatasetRef;
    bootstrap: (
        layout: ConflictGridLayoutValue,
        viewConfig?: ConflictGridViewConfig,
    ) => Promise<CompositeConflictGridBootstrapPayload>;
    query: (
        layout: ConflictGridLayoutValue,
        state: GridQueryState,
        viewConfig?: ConflictGridViewConfig,
    ) => Promise<GridPageResult>;
    querySummary: (
        layout: ConflictGridLayoutValue,
        state: GridQueryState,
        viewConfig?: ConflictGridViewConfig,
    ) => Promise<GridSummaryByColumnKey>;
    getRowDetails: (
        layout: ConflictGridLayoutValue,
        rowId: GridRowId,
        state: GridQueryState,
        viewConfig?: ConflictGridViewConfig,
    ) => Promise<GridPageRow | null>;
    getFilteredRowIds: (
        layout: ConflictGridLayoutValue,
        state: GridQueryState,
        viewConfig?: ConflictGridViewConfig,
    ) => Promise<GridRowId[]>;
    exportRows: (
        layout: ConflictGridLayoutValue,
        state: GridQueryState,
        viewConfig?: ConflictGridViewConfig,
    ) => Promise<GridExportResult>;
    prewarmLayouts: (
        layouts?: ConflictGridLayoutValue[],
        aggressive?: boolean,
    ) => Promise<ConflictGridPrewarmResult>;
    scopeWarm: (
        entity: ConflictGridScopeEntity,
    ) => Promise<ConflictGridScopeWarmResult>;
    getSelectionSnapshot: (
        layout: ConflictGridLayoutValue,
        selectedRowIds: GridRowId[],
        viewConfig?: ConflictGridViewConfig,
    ) => Promise<ScopeSnapshot>;
    getRankingRows: (
        card: RankingCard,
        viewConfig?: ConflictGridViewConfig,
    ) => Promise<ConflictKpiRankingRow[]>;
    getMetricCardValue: (
        card: MetricCard,
        viewConfig?: ConflictGridViewConfig,
    ) => Promise<number | null>;
    destroy: () => void;
};

export type CompositeConflictGridSession = {
    resolve: () => Promise<CompositeConflictGridResolveResult>;
    createClient: (selectedAllianceId: number) => CompositeConflictGridClient;
    destroy: () => void;
};
