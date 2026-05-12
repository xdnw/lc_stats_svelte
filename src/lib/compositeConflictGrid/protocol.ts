import type {
    GridExportResult,
    GridPageResult,
    GridPageRow,
    GridQueryState,
    GridRowId,
    GridSummaryByColumnKey,
} from "../grid/types";
import type { CompositeMergeDiagnostics } from "../compositeMerge";
import type { MetricCard, RankingCard, ScopeSnapshot } from "../kpi";
import type {
    ConflictGridBootstrapPayload,
    ConflictGridPrewarmResult,
    ConflictGridScopeEntity,
    ConflictGridScopeWarmResult,
    ConflictGridViewConfig,
    ConflictKpiRankingRow,
} from "../conflictGrid/protocol";
import type { ConflictGridLayoutValue } from "../conflictGrid/rowIds";
import type { CompositeAllianceOption } from "../compositeConflictSelection";

export type CompositeConflictGridSourceConflict = {
    id: string;
};

export type CompositeConflictGridDatasetRef = {
    datasetKey: string;
    signature: string;
    conflicts: CompositeConflictGridSourceConflict[];
    selectedAllianceId: number;
    version: string;
    basePath?: string;
};

export type CompositeConflictGridResolveResult = {
    signature: string;
    resolvedConflictIds: string[];
    failedConflictIds: string[];
    allianceOptions: CompositeAllianceOption[];
    defaultAllianceId: number | null;
    noCommonAllianceDetails: string[];
};

export type CompositeConflictGridBootstrapPayload = ConflictGridBootstrapPayload & {
    composite: {
        diagnostics: CompositeMergeDiagnostics;
        warnings: string[];
        resolvedConflictIds: string[];
        failedConflictIds: string[];
        selectedAllianceId: number;
    };
};

export type CompositeConflictGridResolveRequest = {
    id: number;
    action: "resolve";
    signature: string;
    conflicts: CompositeConflictGridSourceConflict[];
    version: string;
};

export type CompositeConflictGridBootstrapRequest = {
    id: number;
    action: "bootstrap";
    dataset: CompositeConflictGridDatasetRef;
    layout: ConflictGridLayoutValue;
    viewConfig: ConflictGridViewConfig;
};

export type CompositeConflictGridTableQueryRequest = {
    id: number;
    action: "tableQuery";
    dataset: CompositeConflictGridDatasetRef;
    layout: ConflictGridLayoutValue;
    state: GridQueryState;
    viewConfig: ConflictGridViewConfig;
};

export type CompositeConflictGridSummaryQueryRequest = {
    id: number;
    action: "summaryQuery";
    dataset: CompositeConflictGridDatasetRef;
    layout: ConflictGridLayoutValue;
    state: GridQueryState;
    viewConfig: ConflictGridViewConfig;
};

export type CompositeConflictGridRowDetailsRequest = {
    id: number;
    action: "rowDetails";
    dataset: CompositeConflictGridDatasetRef;
    layout: ConflictGridLayoutValue;
    rowId: GridRowId;
    state: GridQueryState;
    viewConfig: ConflictGridViewConfig;
};

export type CompositeConflictGridFilteredRowIdsRequest = {
    id: number;
    action: "filteredRowIds";
    dataset: CompositeConflictGridDatasetRef;
    layout: ConflictGridLayoutValue;
    state: GridQueryState;
    viewConfig: ConflictGridViewConfig;
};

export type CompositeConflictGridExportRequest = {
    id: number;
    action: "export";
    dataset: CompositeConflictGridDatasetRef;
    layout: ConflictGridLayoutValue;
    state: GridQueryState;
    viewConfig: ConflictGridViewConfig;
};

export type CompositeConflictGridSelectionSnapshotRequest = {
    id: number;
    action: "selectionSnapshot";
    dataset: CompositeConflictGridDatasetRef;
    layout: ConflictGridLayoutValue;
    selectedRowIds: GridRowId[];
    viewConfig: ConflictGridViewConfig;
};

export type CompositeConflictGridRankingRequest = {
    id: number;
    action: "ranking";
    dataset: CompositeConflictGridDatasetRef;
    card: RankingCard;
    viewConfig: ConflictGridViewConfig;
};

export type CompositeConflictGridMetricRequest = {
    id: number;
    action: "metric";
    dataset: CompositeConflictGridDatasetRef;
    card: MetricCard;
    viewConfig: ConflictGridViewConfig;
};

export type CompositeConflictGridPrewarmRequest = {
    id: number;
    action: "prewarm";
    dataset: CompositeConflictGridDatasetRef;
    layouts?: ConflictGridLayoutValue[];
    aggressive?: boolean;
};

export type CompositeConflictGridScopeWarmRequest = {
    id: number;
    action: "scopeWarm";
    dataset: CompositeConflictGridDatasetRef;
    entity: ConflictGridScopeEntity;
};

export type CompositeConflictGridWorkerRequest =
    | CompositeConflictGridResolveRequest
    | CompositeConflictGridBootstrapRequest
    | CompositeConflictGridTableQueryRequest
    | CompositeConflictGridSummaryQueryRequest
    | CompositeConflictGridRowDetailsRequest
    | CompositeConflictGridFilteredRowIdsRequest
    | CompositeConflictGridExportRequest
    | CompositeConflictGridSelectionSnapshotRequest
    | CompositeConflictGridRankingRequest
    | CompositeConflictGridMetricRequest
    | CompositeConflictGridPrewarmRequest
    | CompositeConflictGridScopeWarmRequest;

export type CompositeConflictGridWorkerSuccessMap = {
    resolve: CompositeConflictGridResolveResult;
    bootstrap: CompositeConflictGridBootstrapPayload;
    tableQuery: GridPageResult;
    summaryQuery: GridSummaryByColumnKey;
    rowDetails: GridPageRow | null;
    filteredRowIds: GridRowId[];
    export: GridExportResult;
    selectionSnapshot: ScopeSnapshot;
    ranking: ConflictKpiRankingRow[];
    metric: number | null;
    prewarm: ConflictGridPrewarmResult;
    scopeWarm: ConflictGridScopeWarmResult;
};
