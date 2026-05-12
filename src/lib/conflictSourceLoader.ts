import { decompressBson } from "./binary";
import { readStreamBytes } from "./compressedBytes";
import { createAppUnpackr } from "./msgpack";
import { getConflictDataUrl } from "./runtime";
import type { Conflict } from "./types";

export type ConflictSourceRef = {
    id: string;
};

const unpackr = createAppUnpackr();

export function createConflictSourceRef(id: string): ConflictSourceRef {
    return { id };
}

export function createConflictSourceRefs(ids: string[]): ConflictSourceRef[] {
    return ids.map((id) => createConflictSourceRef(id));
}

export function getConflictSourceUrl(
    conflictId: string,
    version: string | number,
): string {
    return getConflictDataUrl(conflictId, version);
}

export async function loadConflictSourceOnMainThread(options: {
    id: string;
    version: string | number;
}): Promise<Conflict> {
    return (await decompressBson(getConflictSourceUrl(options.id, options.version), {
        strategy: "worker-bytes",
    })) as Conflict;
}

export async function loadConflictSourceInWorker(options: {
    id: string;
    version: string | number;
}): Promise<Conflict> {
    const response = await fetch(getConflictSourceUrl(options.id, options.version));
    if (!response.body) {
        throw new Error("Response body is null");
    }
    const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
    const bytes = await readStreamBytes(stream);
    return unpackr.unpack(bytes) as Conflict;
}