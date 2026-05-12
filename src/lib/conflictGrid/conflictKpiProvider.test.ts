import { describe, expect, it, vi } from "vitest";
import { createConflictKpiProvider } from "./conflictKpiProvider";
import { ConflictGridLayout } from "./rowIds";
import type { ConflictGridWorkerClient } from "./workerClient";
import type { ConflictGridViewConfig } from "./protocol";
import type { MetricCard, RankingCard, ScopeSnapshot } from "../kpi";

function createClient(): ConflictGridWorkerClient {
    return {
        conflictId: "fixture-conflict",
        datasetRef: {
            datasetKey: "conflict-grid:fixture-conflict:v1",
            conflictId: "fixture-conflict",
            version: "1",
        },
        bootstrap: vi.fn(async () => ({
            datasetKey: "conflict-grid:fixture-conflict:v1",
            layout: ConflictGridLayout.ALLIANCE,
            meta: {} as never,
            grid: { columns: [], rowCount: 0 },
            presetMetrics: {} as never,
            timings: { datasetCreateMs: 0, layoutBootstrapMs: 0 },
        })),
        query: vi.fn(async () => ({ rows: [], filteredRowCount: 0, totalRowCount: 0 } as never)),
        querySummary: vi.fn(async () => ({})),
        getRowDetails: vi.fn(async () => null),
        getFilteredRowIds: vi.fn(async () => []),
        exportRows: vi.fn(async () => ({ columns: [], rows: [] } as never)),
        prewarmLayouts: vi.fn(async () => ({
            datasetKey: "conflict-grid:fixture-conflict:v1",
            warmedLayouts: [],
            metricVectorsWarmed: 0,
            elapsedMs: 0,
        })),
        scopeWarm: vi.fn(async () => ({
            datasetKey: "conflict-grid:fixture-conflict:v1",
            entity: "alliance" as const,
            supported: true,
            warmed: true,
            elapsedMs: 0,
        })),
        getSelectionSnapshot: vi.fn(async () => ({
            allianceIds: [],
            nationIds: [],
            label: "0 alliances",
        } satisfies ScopeSnapshot)),
        getRankingRows: vi.fn(async () => []),
        getMetricCardValue: vi.fn(async () => null),
        destroy: vi.fn(),
    };
}

describe("conflictKpiProvider", () => {
    it("passes the current view config through KPI and selection requests", async () => {
        const client = createClient();
        const viewConfig: ConflictGridViewConfig = {
            customColumns: [],
            statsMode: "scoped",
            scope: {
                entity: "alliance",
                coalitionEntityIds: [[1, 2], [3]],
            },
        };
        const rankingCard: RankingCard = {
            id: "ranking-1",
            kind: "ranking",
            entity: "alliance",
            metric: "dealt:damage",
            scope: "all",
            limit: 5,
        };
        const metricCard: MetricCard = {
            id: "metric-1",
            kind: "metric",
            entity: "alliance",
            metric: "dealt:damage",
            scope: "all",
            aggregation: "sum",
        };
        const provider = createConflictKpiProvider({
            client,
            bootstrapLayout: ConflictGridLayout.ALLIANCE,
            getViewConfig: () => viewConfig,
        });

        await provider.getPresetMetrics();
        await provider.getSelectionSnapshot(ConflictGridLayout.ALLIANCE, [101]);
        await provider.getRankingRows(rankingCard);
        await provider.getMetricCardValue(metricCard);

        expect(client.bootstrap).toHaveBeenCalledWith(
            ConflictGridLayout.ALLIANCE,
            viewConfig,
        );
        expect(client.getSelectionSnapshot).toHaveBeenCalledWith(
            ConflictGridLayout.ALLIANCE,
            [101],
            viewConfig,
        );
        expect(client.getRankingRows).toHaveBeenCalledWith(rankingCard, viewConfig);
        expect(client.getMetricCardValue).toHaveBeenCalledWith(metricCard, viewConfig);
    });
});