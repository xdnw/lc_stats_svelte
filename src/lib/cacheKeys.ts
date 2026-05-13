import type { ScopeSnapshot } from "./kpi";
import type { CompositeContextCacheKey } from "./compositeContextCache";

export function buildScopeSnapshotKey(snapshot?: ScopeSnapshot): string {
    if (!snapshot) return "-";
    const allianceIds = snapshot.allianceIds?.join(".") ?? "";
    const nationIds = snapshot.nationIds?.join(".") ?? "";
    return `${allianceIds}|${nationIds}`;
}

export function buildCompositeContextCacheKey(
    signature: string,
    selectedAllianceId: number,
    conflictDataVersion: string,
): CompositeContextCacheKey {
    return `${signature}|aid:${selectedAllianceId}|v:${String(conflictDataVersion)}`;
}