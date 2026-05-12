import type { Conflict } from "./types";

export type WarWebScopedGridMode = "loss" | "attack" | "unsupported";

export type WarWebHeaderSemantics = {
    labelKind:
        | "loss"
        | "consumption"
        | "loot"
        | "attack"
        | "declared"
        | "participation"
        | "outcome"
        | "war-type"
        | "row-total";
    scopedGridMode: WarWebScopedGridMode;
    rankMode: "interaction-total" | "row-total";
};

export type WarWebScopedGridMatrixPlan = {
    supported: boolean;
    rowHeader: string;
    transposeHeader: string;
    rowTarget: "taken" | "dealt";
    transposeTarget: "taken" | "dealt";
};

export function trimHeader(header: string) {
    if (header.includes('_value')) {
        header = `~$${header.replace('_value', '')}`;
    }
    if (header.includes('_loss')) {
        header = header.replace('_loss', '');
    }
    if (header.includes('loss_')) {
        header = header.replace('loss_', '');
    }
    if (header === '~$loss') {
        header = 'damage';
    }
    return header.replaceAll('_', ' ');
}

export function getDefaultWarWebHeader(data: { war_web: { headers: string[] } }): string {
    if (data.war_web.headers.includes('wars')) return 'wars';
    return data.war_web.headers[0] ?? 'wars';
}

function normalizeWarWebMatrixValue(value: unknown): number {
    const numericValue = Number(value);
    return Number.isFinite(numericValue) && numericValue > 0 ? numericValue : 0;
}

export function resolveWarWebHeaderSemantics(
    header: string,
    headerType?: number | null,
): WarWebHeaderSemantics {
    if (
        header === "loss_value" ||
        header.startsWith("loss_") ||
        header.endsWith("_loss") ||
        header.endsWith("_loss_value")
    ) {
        return {
            labelKind: "loss",
            scopedGridMode: "loss",
            rankMode: "interaction-total",
        };
    }

    if (header.startsWith("consume_")) {
        return {
            labelKind: "consumption",
            scopedGridMode: "loss",
            rankMode: "interaction-total",
        };
    }

    if (header === "loot_value") {
        return {
            labelKind: "loot",
            scopedGridMode: "loss",
            rankMode: "interaction-total",
        };
    }

    if (header === "attacks" || header.endsWith("_attacks")) {
        return {
            labelKind: "attack",
            scopedGridMode: "attack",
            rankMode: "interaction-total",
        };
    }

    if (header === "wars_1st_2_turns") {
        return {
            labelKind: "declared",
            scopedGridMode: "attack",
            rankMode: "row-total",
        };
    }

    if (header === "wars") {
        return {
            labelKind: "participation",
            scopedGridMode: "attack",
            rankMode: "row-total",
        };
    }

    if (
        header === "wars_won" ||
        header === "wars_lost" ||
        header === "wars_expired" ||
        header === "wars_peaced" ||
        header === "wars_active"
    ) {
        return {
            labelKind: "outcome",
            scopedGridMode: "attack",
            rankMode: "row-total",
        };
    }

    if (header.endsWith("_wars")) {
        return {
            labelKind: "war-type",
            scopedGridMode: "attack",
            rankMode: "row-total",
        };
    }

    if (headerType === 0) {
        return {
            labelKind: "loss",
            scopedGridMode: "loss",
            rankMode: "interaction-total",
        };
    }

    return {
        labelKind: "row-total",
        scopedGridMode: headerType === 1 ? "attack" : "unsupported",
        rankMode: "row-total",
    };
}

export function resolveWarWebScopedGridMatrixPlan(
    header: string,
    headerType?: number | null,
): WarWebScopedGridMatrixPlan {
    const semantics = resolveWarWebHeaderSemantics(header, headerType);
    if (semantics.scopedGridMode === "loss") {
        return {
            supported: true,
            rowHeader: header,
            transposeHeader: header,
            rowTarget: "taken",
            transposeTarget: "dealt",
        };
    }
    if (semantics.scopedGridMode === "attack") {
        return {
            supported: true,
            rowHeader: header,
            transposeHeader:
                header === "wars_won"
                    ? "wars_lost"
                    : header === "wars_lost"
                      ? "wars_won"
                      : header,
            rowTarget: "dealt",
            transposeTarget: "taken",
        };
    }
    return {
        supported: false,
        rowHeader: header,
        transposeHeader: header,
        rowTarget: "dealt",
        transposeTarget: "taken",
    };
}

export function isWarWebScopedGridSupportedHeader(
    header: string,
    headerType?: number | null,
): boolean {
    return resolveWarWebScopedGridMatrixPlan(header, headerType).supported;
}

export function rankWarWebAllianceIdsByTotalMetric(
    data: Pick<Conflict, "coalitions" | "war_web">,
    header: string,
): [number[], number[]] {
    const coalition0Ids =
        data.coalitions[0]?.alliance_ids.map((id) => Number(id)) ?? [];
    const coalition1Ids =
        data.coalitions[1]?.alliance_ids.map((id) => Number(id)) ?? [];
    const headerIndex = data.war_web.headers.indexOf(header);

    if (headerIndex < 0) {
        return [coalition0Ids, coalition1Ids];
    }

    const matrix = data.war_web.data[headerIndex] as number[][];
    const semantics = resolveWarWebHeaderSemantics(header);
    const totalAllianceCount = coalition0Ids.length + coalition1Ids.length;
    const rowSums = new Array<number>(totalAllianceCount).fill(0);
    const columnSums = new Array<number>(totalAllianceCount).fill(0);
    const scoreByMatrixIndex = new Array<number>(totalAllianceCount);

    for (let rowIndex = 0; rowIndex < totalAllianceCount; rowIndex += 1) {
        const row = matrix[rowIndex];
        if (row == null) continue;
        let rowTotal = 0;
        for (let columnIndex = 0; columnIndex < totalAllianceCount; columnIndex += 1) {
            const value = normalizeWarWebMatrixValue(row[columnIndex]);
            rowTotal += value;
            columnSums[columnIndex] += value;
        }
        rowSums[rowIndex] = rowTotal;
    }

    for (let allianceIndex = 0; allianceIndex < totalAllianceCount; allianceIndex += 1) {
        scoreByMatrixIndex[allianceIndex] =
            semantics.rankMode === "row-total"
                ? rowSums[allianceIndex]
                : rowSums[allianceIndex] + columnSums[allianceIndex];
    }

    function rankCoalition(allianceIds: number[], offset: number): number[] {
        return allianceIds
            .map((allianceId, localIndex) => ({
                allianceId,
                matrixIndex: offset + localIndex,
                score: scoreByMatrixIndex[offset + localIndex] ?? 0,
            }))
            .sort(
                (left, right) =>
                    right.score - left.score ||
                    left.matrixIndex - right.matrixIndex ||
                    left.allianceId - right.allianceId,
            )
            .map((entry) => entry.allianceId);
    }

    return [
        rankCoalition(coalition0Ids, 0),
        rankCoalition(coalition1Ids, coalition0Ids.length),
    ];
}

export type WarWebMetricMeta = {
    primaryToRowLabel: (h: string) => string;
    rowToPrimaryLabel: (h: string) => string;
    directionNote: (h: string) => string;
};

export function resolveWarWebMetricMeta(header: string): WarWebMetricMeta {
    const semantics = resolveWarWebHeaderSemantics(header);
    switch (semantics.labelKind) {
        case "loss":
            return {
                primaryToRowLabel: (h) => `${h} inflicted by Compared`,
                rowToPrimaryLabel: (h) => `${h} inflicted by Selected`,
                directionNote: (h) =>
                    `${h} counts losses suffered by the row side in battles against the other side.`,
            };
        case "consumption":
            return {
                primaryToRowLabel: (h) => `${h} consumed by Selected`,
                rowToPrimaryLabel: (h) => `${h} consumed by Compared`,
                directionNote: (h) =>
                    `${h} is the resources consumed by each side during battles against the other.`,
            };
        case "loot":
            return {
                primaryToRowLabel: () => "Loot taken by Compared",
                rowToPrimaryLabel: () => "Loot taken by Selected",
                directionNote: () =>
                    "loot_value is the loot taken by each side from the other.",
            };
        case "attack":
            return {
                primaryToRowLabel: (h) => `${h} by Selected`,
                rowToPrimaryLabel: (h) => `${h} by Compared`,
                directionNote: (h) =>
                    `${h} counts attacks launched by each side against the other.`,
            };
        case "declared":
            return {
                primaryToRowLabel: () => "Declared by Selected",
                rowToPrimaryLabel: () => "Declared by Compared",
                directionNote: () =>
                    "wars_1st_2_turns counts wars declared by each side in the first two turns of the conflict.",
            };
        case "participation":
            return {
                primaryToRowLabel: () => "Wars started by Selected",
                rowToPrimaryLabel: () => "Wars started by Compared",
                directionNote: () =>
                    "wars counts wars started by the row side against the other side.",
            };
        case "outcome":
            return {
                primaryToRowLabel: (h) => `${h} as attacker: Selected`,
                rowToPrimaryLabel: (h) => `${h} as attacker: Compared`,
                directionNote: (h) =>
                    `${h} counts attacker-side war outcomes for each side against the other.`,
            };
        case "war-type":
            return {
                primaryToRowLabel: (h) => `${h} started by Selected`,
                rowToPrimaryLabel: (h) => `${h} started by Compared`,
                directionNote: (h) =>
                    `${h} counts wars of that type started by each side.`,
            };
        default:
            return {
                primaryToRowLabel: (h) => `${h} by Selected side`,
                rowToPrimaryLabel: (h) => `${h} by Compared side`,
                directionNote: (h) =>
                    `${h} is stored from each row side's own perspective against the other side.`,
            };
    }
}
