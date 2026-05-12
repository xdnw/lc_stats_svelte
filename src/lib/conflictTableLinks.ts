import {
    normalizeConflictGridScopeIds,
    type ConflictGridScopeConfig,
    type ConflictGridStatsMode,
} from "./conflictGrid/protocol";
import {
    buildTabHref,
    type ConflictLayoutTab,
    type ConflictTabHrefContext,
} from "./conflictTabs";

export function buildConflictTableViewHref(options: {
    hrefContext: ConflictTabHrefContext;
    layout: ConflictLayoutTab;
    statsMode?: ConflictGridStatsMode;
    scope?: ConflictGridScopeConfig | null;
}): string | null {
    const baseHref = buildTabHref(options.layout, options.hrefContext);
    if (!baseHref) return null;

    const statsMode = options.statsMode === "scoped" ? "scoped" : "full";
    const scopeEntity = statsMode === "scoped"
        ? options.scope?.entity ?? null
        : null;
    const scopedIdsByCoalition = statsMode === "scoped"
        ? [
            normalizeConflictGridScopeIds(options.scope?.coalitionEntityIds[0]),
            normalizeConflictGridScopeIds(options.scope?.coalitionEntityIds[1]),
        ]
        : [[], []];

    const [pathname, rawSearch = ""] = baseHref.split("?");
    const search = new URLSearchParams(rawSearch);

    search.set("layout", options.layout);
    search.set("stats", statsMode);

    if (scopeEntity) {
        search.set("scope", scopeEntity);
    } else {
        search.delete("scope");
    }

    const sc0 = scopedIdsByCoalition[0].join(".");
    const sc1 = scopedIdsByCoalition[1].join(".");
    if (statsMode === "scoped" && sc0.length > 0) {
        search.set("sc0", sc0);
    } else {
        search.delete("sc0");
    }
    if (statsMode === "scoped" && sc1.length > 0) {
        search.set("sc1", sc1);
    } else {
        search.delete("sc1");
    }

    const serialized = search.toString();
    return serialized ? `${pathname}?${serialized}` : pathname;
}

export function buildConflictAllianceScopedHref(options: {
    hrefContext: ConflictTabHrefContext;
    coalitionIndex: 0 | 1;
    allianceId: number;
}): string | null {
    return buildConflictTableViewHref({
        hrefContext: options.hrefContext,
        layout: "alliance",
        statsMode: "scoped",
        scope: {
            entity: "alliance",
            coalitionEntityIds: options.coalitionIndex === 0
                ? [[options.allianceId], []]
                : [[], [options.allianceId]],
        },
    });
}