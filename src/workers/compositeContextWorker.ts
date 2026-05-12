import {
    isCompositeMergeError,
    mergeCompositeConflict,
    type CompositeMergeDiagnostics,
} from "../lib/compositeMerge";
import { loadConflictSourceInWorker } from "../lib/conflictSourceLoader";
import type { Conflict } from "../lib/types";

export type CompositeContextWorkerResult = {
    mode: "composite";
    conflict: Conflict;
    conflictId: null;
    signature: string;
    sourceConflictIds: string[];
    selectedAllianceId: number;
    diagnostics: CompositeMergeDiagnostics;
    warnings: string[];
    aavaCapable: boolean;
    aavaIncompatibilities: string[];
};

type FetchAndMergeRequest = {
    id: number;
    action: "fetchAndMerge";
    signature: string;
    conflicts: Array<{ id: string }>;
    version: string | number;
    selectedAllianceId: number;
};

export type CompositeContextWorkerRequest = FetchAndMergeRequest;

type WorkerSuccess<T> = {
    id: number;
    ok: true;
    result: T;
};

type WorkerFailure = {
    id: number;
    ok: false;
    error: string;
    details?: string[];
    kind?: "domain" | "runtime";
};

async function loadConflicts(
    conflicts: Array<{ id: string }>,
    version: string | number,
): Promise<Array<{ id: string; data: Conflict }>> {
    return Promise.all(
        conflicts.map(async (conflict) => ({
            id: conflict.id,
            data: await loadConflictSourceInWorker({
                id: conflict.id,
                version,
            }),
        })),
    );
}

function resolveCompositeContext(
    signature: string,
    selectedAllianceId: number,
    conflicts: Array<{ id: string; data: Conflict }>,
): CompositeContextWorkerResult {
    const merged = mergeCompositeConflict(conflicts, selectedAllianceId);
    return {
        mode: "composite",
        conflict: merged.conflict,
        conflictId: null,
        signature,
        sourceConflictIds: [...merged.diagnostics.mergedConflictIds],
        selectedAllianceId,
        diagnostics: merged.diagnostics,
        warnings: [...merged.diagnostics.warnings],
        aavaCapable: merged.diagnostics.aavaCapable,
        aavaIncompatibilities: [...merged.diagnostics.aavaIncompatibilities],
    };
}

async function handleRequest(
    request: CompositeContextWorkerRequest,
): Promise<CompositeContextWorkerResult> {
    const loadedConflicts = await loadConflicts(request.conflicts, request.version);
    return resolveCompositeContext(
        request.signature,
        request.selectedAllianceId,
        loadedConflicts,
    );
}

self.onmessage = async (event: MessageEvent<CompositeContextWorkerRequest>) => {
    const request = event.data;
    try {
        const result = await handleRequest(request);
        const response: WorkerSuccess<CompositeContextWorkerResult> = {
            id: request.id,
            ok: true,
            result,
        };
        self.postMessage(response);
    } catch (error) {
        const response: WorkerFailure = {
            id: request.id,
            ok: false,
            error: error instanceof Error
                ? error.message
                : "Composite context worker failed",
            details: isCompositeMergeError(error) ? error.details : undefined,
            kind: isCompositeMergeError(error) ? "domain" : "runtime",
        };
        self.postMessage(response);
    }
};
