import { createConflictGridDataset } from "../lib/conflictGrid/dataset";
import { loadConflictSourceInWorker } from "../lib/conflictSourceLoader";
import type {
    ConflictGridWorkerRequest,
    ConflictGridDatasetRef,
} from "../lib/conflictGrid/protocol";

type ConflictGridDataset = ReturnType<typeof createConflictGridDataset>;

type EnsuredDataset = {
    dataset: ConflictGridDataset;
    createdNow: boolean;
};

type WorkerSuccess<T> = {
    id: number;
    ok: true;
    result: T;
};

type WorkerFailure = {
    id: number;
    ok: false;
    error: string;
};

const datasetCache = new Map<string, ConflictGridDataset>();
const pendingDatasetLoads = new Map<string, Promise<EnsuredDataset>>();

async function ensureDataset(
    datasetRef: ConflictGridDatasetRef,
) : Promise<EnsuredDataset> {
    const cached = datasetCache.get(datasetRef.datasetKey);
    if (cached) {
        return {
            dataset: cached,
            createdNow: false,
        };
    }

    const pending = pendingDatasetLoads.get(datasetRef.datasetKey);
    if (pending) return pending;

    const nextPending = loadConflictSourceInWorker({
        id: datasetRef.conflictId,
        version: datasetRef.version,
    })
        .then((data) => {
            const dataset = createConflictGridDataset({
                datasetKey: datasetRef.datasetKey,
                conflictId: datasetRef.conflictId,
                data,
                tableRouteContext: {
                    routeKind: "single",
                    conflictId: datasetRef.conflictId,
                    basePath: datasetRef.basePath,
                },
            });
            datasetCache.set(datasetRef.datasetKey, dataset);
            pendingDatasetLoads.delete(datasetRef.datasetKey);
            return {
                dataset,
                createdNow: true,
            };
        })
        .catch((error) => {
            pendingDatasetLoads.delete(datasetRef.datasetKey);
            throw error;
        });

    pendingDatasetLoads.set(datasetRef.datasetKey, nextPending);
    return nextPending;
}

async function handleRequest(request: ConflictGridWorkerRequest): Promise<unknown> {
    if (request.action === "release") {
        pendingDatasetLoads.delete(request.datasetKey);
        return {
            released: datasetCache.delete(request.datasetKey),
        };
    }

    const ensured = await ensureDataset(request.dataset);
    const dataset = ensured.dataset;

    switch (request.action) {
        case "bootstrap": {
            const payload = dataset.bootstrap(request.layout, request.viewConfig);
            return {
                ...payload,
                timings: {
                    datasetCreateMs: ensured.createdNow ? dataset.creationMs : 0,
                    layoutBootstrapMs: payload.timings.layoutBootstrapMs,
                },
            };
        }
        case "tableQuery":
            return dataset.query(request.layout, request.state, request.viewConfig);
        case "summaryQuery":
            return dataset.querySummary(
                request.layout,
                request.state,
                request.viewConfig,
            );
        case "rowDetails":
            return dataset.getRowDetails(
                request.layout,
                request.rowId,
                request.state,
                request.viewConfig,
            );
        case "filteredRowIds":
            return dataset.getFilteredRowIds(
                request.layout,
                request.state,
                request.viewConfig,
            );
        case "export":
            return dataset.exportRows(
                request.layout,
                request.state,
                request.viewConfig,
            );
        case "selectionSnapshot":
            return dataset.getSelectionSnapshot(
                request.layout,
                request.selectedRowIds,
                request.viewConfig,
            );
        case "ranking":
            return dataset.getRankingRows(request.card, request.viewConfig);
        case "metric":
            return dataset.getMetricCardValue(request.card, request.viewConfig);
        case "prewarm":
            return dataset.prewarm(request.layouts, request.aggressive ?? false);
        case "scopeWarm":
            return dataset.scopeWarm(request.entity);
    }
}

self.onmessage = async (event: MessageEvent<ConflictGridWorkerRequest>) => {
    const request = event.data;
    const startedAt = typeof performance !== "undefined"
        ? performance.now()
        : Date.now();
    try {
        const result = await handleRequest(request);
        const endedAt = typeof performance !== "undefined"
            ? performance.now()
            : Date.now();
        if (import.meta.env.DEV) {
            console.debug("[conflictGridWorker]", request.action, {
                elapsedMs: Math.round((endedAt - startedAt) * 100) / 100,
                datasetKey:
                    "dataset" in request
                        ? request.dataset.datasetKey
                        : request.datasetKey,
            });
        }
        const response: WorkerSuccess<unknown> = {
            id: request.id,
            ok: true,
            result,
        };
        self.postMessage(response);
    } catch (error) {
        const response: WorkerFailure = {
            id: request.id,
            ok: false,
            error: error instanceof Error ? error.message : "Conflict grid worker failed",
        };
        self.postMessage(response);
    }
};
