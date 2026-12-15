import {
    normalizeConflictGridScopeIds,
    type ConflictGridScopeConfig,
} from "./conflictGrid/protocol";
import {
    buildTabHref,
    type ConflictLayoutTab,
    type ConflictTabHrefContext,
} from "./conflictTabs";
import type { GridCellView } from "./grid/types";

export function buildConflictTableViewHref(options: {
    hrefContext: ConflictTabHrefContext;
    layout: ConflictLayoutTab;
    scope?: ConflictGridScopeConfig | null;
}): string | null {
    const baseHref = buildTabHref(options.layout, options.hrefContext);
    if (!baseHref) return null;

    const scopedIdsByCoalition: [number[], number[]] = [
        normalizeConflictGridScopeIds(options.scope?.coalitionEntityIds[0]),
        normalizeConflictGridScopeIds(options.scope?.coalitionEntityIds[1]),
    ];
    const hasScopedIds =
        scopedIdsByCoalition[0].length > 0 || scopedIdsByCoalition[1].length > 0;
    const scopeEntity = hasScopedIds ? options.scope?.entity ?? null : null;

    const [pathname, rawSearch = ""] = baseHref.split("?");
    const search = new URLSearchParams(rawSearch);

    search.set("layout", options.layout);

    if (scopeEntity) {
        search.set("scope", scopeEntity);
    } else {
        search.delete("scope");
    }

    const sc0 = scopedIdsByCoalition[0].join(".");
    const sc1 = scopedIdsByCoalition[1].join(".");
    if (scopeEntity && sc0.length > 0) {
        search.set("sc0", sc0);
    } else {
        search.delete("sc0");
    }
    if (scopeEntity && sc1.length > 0) {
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
        scope: {
            entity: "alliance",
            coalitionEntityIds: options.coalitionIndex === 0
                ? [[options.allianceId], []]
                : [[], [options.allianceId]],
        },
    });
}

export function buildConflictAllianceCellView(options: {
    text: string;
    allianceId: number;
    coalitionIndex: 0 | 1;
    hrefContext?: ConflictTabHrefContext;
}): GridCellView {
    const href = options.hrefContext
        ? buildConflictAllianceScopedHref({
            hrefContext: options.hrefContext,
            coalitionIndex: options.coalitionIndex,
            allianceId: options.allianceId,
        })
        : null;

    if (href) {
        return {
            kind: "link",
            text: options.text,
            href,
        };
    }

    return {
        kind: "link",
        text: options.text,
        href: `https://politicsandwar.com/alliance/id=${options.allianceId}`,
        external: true,
    };
}