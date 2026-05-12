import type { MetricCard, RankingCard, ScopeSnapshot } from "../kpi";
import type {
    ConflictGridPresetMetrics,
    ConflictGridViewConfig,
    ConflictKpiRankingRow,
} from "./protocol";
import type { ConflictGridLayoutValue } from "./rowIds";
import type { ConflictGridWorkerClient } from "./workerClient";

export type ConflictKpiProvider = {
    getPresetMetrics: () => Promise<ConflictGridPresetMetrics>;
    getSelectionSnapshot: (
        layout: ConflictGridLayoutValue,
        selectedRowIds: Array<string | number>,
    ) => Promise<ScopeSnapshot>;
    getRankingRows: (card: RankingCard) => Promise<ConflictKpiRankingRow[]>;
    getMetricCardValue: (card: MetricCard) => Promise<number | null>;
};

export function createConflictKpiProvider(options: {
    client: ConflictGridWorkerClient;
    bootstrapLayout: ConflictGridLayoutValue;
    getViewConfig?: (() => ConflictGridViewConfig | null | undefined) | undefined;
}): ConflictKpiProvider {
    function getViewConfig(): ConflictGridViewConfig | undefined {
        return options.getViewConfig?.() ?? undefined;
    }

    return {
        async getPresetMetrics() {
            const payload = await options.client.bootstrap(
                options.bootstrapLayout,
                getViewConfig(),
            );
            return payload.presetMetrics;
        },
        getSelectionSnapshot(layout, selectedRowIds) {
            return options.client.getSelectionSnapshot(
                layout,
                selectedRowIds,
                getViewConfig(),
            );
        },
        getRankingRows(card) {
            return options.client.getRankingRows(card, getViewConfig());
        },
        getMetricCardValue(card) {
            return options.client.getMetricCardValue(card, getViewConfig());
        },
    };
}
