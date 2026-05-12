import type {
    OffWarsPerNationStats,
    CoalitionSummaryRow,
} from "../conflictKpiPresetComputations";
import {
    sanitizeConflictCustomColumns,
    serializeConflictCustomColumnsForQuery,
    type ConflictCustomColumnConfig,
} from "../conflictCustomColumns";
import type {
    GridBootstrapResult,
    GridExportResult,
    GridPageResult,
    GridPageRow,
    GridQueryState,
    GridRowId,
    GridSummaryByColumnKey,
} from "../grid/types";
import type { MetricCard, RankingCard, ScopeSnapshot } from "../kpi";
import type { ConflictGridLayoutValue } from "./rowIds";

export type ConflictGridDatasetRef = {
    datasetKey: string;
    conflictId: string;
    version: string;
    basePath?: string;
};

export type ConflictGridStatsMode = "full" | "scoped";

export type ConflictGridScopeEntity = "alliance" | "nation";

export type ConflictGridScopeConfig = {
    entity: ConflictGridScopeEntity;
    coalitionEntityIds: [number[], number[]];
};

export type ConflictGridViewConfig = {
    customColumns: ConflictCustomColumnConfig[];
    statsMode: ConflictGridStatsMode;
    scope: ConflictGridScopeConfig | null;
};

function hashConflictGridViewKey(input: string): string {
    let hash = 2166136261;
    for (let index = 0; index < input.length; index += 1) {
        hash ^= input.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
}

export function normalizeConflictGridViewConfig(
    viewConfig?: ConflictGridViewConfig | null,
): ConflictGridViewConfig {
    const statsMode = viewConfig?.statsMode === "scoped" ? "scoped" : "full";
    const scope =
        statsMode === "scoped"
            ? normalizeConflictGridScopeConfig(viewConfig?.scope ?? null)
            : null;

    return {
        customColumns: sanitizeConflictCustomColumns(
            viewConfig?.customColumns ?? [],
        ),
        statsMode,
        scope,
    };
}

export function normalizeConflictGridScopeIds(
    ids: number[] | readonly number[] | null | undefined,
): number[] {
    const values = Array.isArray(ids) ? ids : [];
    const normalized = values
        .map((value) => Math.trunc(Number(value)))
        .filter((value) => Number.isFinite(value) && value > 0);
    normalized.sort((left, right) => left - right);
    return normalized.filter(
        (value, index) => index === 0 || normalized[index - 1] !== value,
    );
}

export function normalizeConflictGridScopeConfig(
    scope?: ConflictGridScopeConfig | null,
): ConflictGridScopeConfig | null {
    if (!scope) return null;
    const entity = scope.entity === "nation" ? "nation" : "alliance";
    return {
        entity,
        coalitionEntityIds: [
            normalizeConflictGridScopeIds(scope.coalitionEntityIds?.[0]),
            normalizeConflictGridScopeIds(scope.coalitionEntityIds?.[1]),
        ],
    };
}

export function getConflictGridViewHash(
    viewConfig?: ConflictGridViewConfig | null,
): string {
    const normalized = normalizeConflictGridViewConfig(viewConfig);
    const serialized = serializeConflictCustomColumnsForQuery(
        normalized.customColumns,
    );
    const scope = normalized.scope == null
        ? ""
        : `${normalized.scope.entity}:${normalized.scope.coalitionEntityIds[0].join(".")}|${normalized.scope.coalitionEntityIds[1].join(".")}`;
    const serializedView = [
        `stats=${normalized.statsMode}`,
        `scope=${scope}`,
        `cc=${serialized ?? ""}`,
    ].join(";");
    if (serializedView === "stats=full;scope=;cc=") return "base";
    return `view-${hashConflictGridViewKey(serializedView)}`;
}

export type ConflictGridMeta = {
    conflictId: string;
    name: string;
    wiki: string;
    start: number;
    end: number;
    cb: string;
    status: string;
    posts: Record<string, [number, string, number]>;
    updateMs: number | null;
    coalitions: Array<{
        name: string;
        alliances: Array<{ id: number; name: string }>;
    }>;
};

export type ConflictGridPresetMetrics = {
    coalitionSummary: CoalitionSummaryRow[] | null;
    totalDamage: number | null;
    warsTracked: number | null;
    damageGap: number | null;
    leadingCoalition: CoalitionSummaryRow | null;
    offWarsPerNationStats: OffWarsPerNationStats | null;
};

export type ConflictGridLayoutBootstrap = {
    columns: GridBootstrapResult["columns"];
    rowCount: number;
};

export type ConflictGridBootstrapTimings = {
    datasetCreateMs: number;
    layoutBootstrapMs: number;
};

export type ConflictGridBootstrapPayload = {
    datasetKey: string;
    meta: ConflictGridMeta;
    layout: ConflictGridLayoutValue;
    grid: ConflictGridLayoutBootstrap;
    presetMetrics: ConflictGridPresetMetrics;
    timings: ConflictGridBootstrapTimings;
};

export type ConflictGridPrewarmResult = {
    datasetKey: string;
    warmedLayouts: ConflictGridLayoutValue[];
    metricVectorsWarmed: number;
    elapsedMs: number;
};

export type ConflictGridScopeWarmResult = {
    datasetKey: string;
    entity: ConflictGridScopeEntity;
    supported: boolean;
    warmed: boolean;
    elapsedMs: number;
};

export type ConflictKpiRankingRow = {
    label: string;
    nationId?: number;
    allianceName?: string;
    allianceId?: number;
    value: number;
    valueText: string;
};

export type ConflictGridBootstrapRequest = {
    id: number;
    action: "bootstrap";
    dataset: ConflictGridDatasetRef;
    layout: ConflictGridLayoutValue;
    viewConfig: ConflictGridViewConfig;
};

export type ConflictGridTableQueryRequest = {
    id: number;
    action: "tableQuery";
    dataset: ConflictGridDatasetRef;
    layout: ConflictGridLayoutValue;
    state: GridQueryState;
    viewConfig: ConflictGridViewConfig;
};

export type ConflictGridSummaryQueryRequest = {
    id: number;
    action: "summaryQuery";
    dataset: ConflictGridDatasetRef;
    layout: ConflictGridLayoutValue;
    state: GridQueryState;
    viewConfig: ConflictGridViewConfig;
};

export type ConflictGridRowDetailsRequest = {
    id: number;
    action: "rowDetails";
    dataset: ConflictGridDatasetRef;
    layout: ConflictGridLayoutValue;
    rowId: GridRowId;
    state: GridQueryState;
    viewConfig: ConflictGridViewConfig;
};

export type ConflictGridFilteredRowIdsRequest = {
    id: number;
    action: "filteredRowIds";
    dataset: ConflictGridDatasetRef;
    layout: ConflictGridLayoutValue;
    state: GridQueryState;
    viewConfig: ConflictGridViewConfig;
};

export type ConflictGridExportRequest = {
    id: number;
    action: "export";
    dataset: ConflictGridDatasetRef;
    layout: ConflictGridLayoutValue;
    state: GridQueryState;
    viewConfig: ConflictGridViewConfig;
};

export type ConflictGridSelectionSnapshotRequest = {
    id: number;
    action: "selectionSnapshot";
    dataset: ConflictGridDatasetRef;
    layout: ConflictGridLayoutValue;
    selectedRowIds: GridRowId[];
    viewConfig: ConflictGridViewConfig;
};

export type ConflictGridRankingRequest = {
    id: number;
    action: "ranking";
    dataset: ConflictGridDatasetRef;
    card: RankingCard;
    viewConfig: ConflictGridViewConfig;
};

export type ConflictGridMetricRequest = {
    id: number;
    action: "metric";
    dataset: ConflictGridDatasetRef;
    card: MetricCard;
    viewConfig: ConflictGridViewConfig;
};

export type ConflictGridPrewarmRequest = {
    id: number;
    action: "prewarm";
    dataset: ConflictGridDatasetRef;
    layouts?: ConflictGridLayoutValue[];
    aggressive?: boolean;
};

export type ConflictGridScopeWarmRequest = {
    id: number;
    action: "scopeWarm";
    dataset: ConflictGridDatasetRef;
    entity: ConflictGridScopeEntity;
};

export type ConflictGridReleaseRequest = {
    id: number;
    action: "release";
    datasetKey: string;
};

export type ConflictGridWorkerRequest =
    | ConflictGridBootstrapRequest
    | ConflictGridTableQueryRequest
    | ConflictGridSummaryQueryRequest
    | ConflictGridRowDetailsRequest
    | ConflictGridFilteredRowIdsRequest
    | ConflictGridExportRequest
    | ConflictGridSelectionSnapshotRequest
    | ConflictGridRankingRequest
    | ConflictGridMetricRequest
    | ConflictGridPrewarmRequest
    | ConflictGridScopeWarmRequest
    | ConflictGridReleaseRequest;

export type ConflictGridWorkerSuccessMap = {
    bootstrap: ConflictGridBootstrapPayload;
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
    release: { released: boolean };
};
