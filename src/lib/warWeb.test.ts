import { describe, expect, it } from "vitest";
import {
    rankWarWebAllianceIdsByTotalMetric,
    resolveWarWebScopedGridMatrixPlan,
    resolveWarWebMetricMeta,
    resolveWarWebHeaderSemantics,
} from "./warWeb";
import type { Conflict } from "./types";

function createConflict(): Conflict {
    return {
        name: "Test conflict",
        coalitions: [
            {
                name: "Alpha",
                alliance_ids: [101, 102],
                alliance_names: ["Alpha One", "Alpha Two"],
            },
            {
                name: "Beta",
                alliance_ids: [201, 202],
                alliance_names: ["Beta One", "Beta Two"],
            },
        ],
        war_web: {
            headers: ["wars"],
            data: [
                [
                    [0, 0, 5, 2],
                    [0, 0, 3, 7],
                    [4, 6, 0, -5],
                    [1, Number.NaN, 0, 0],
                ],
            ],
        },
    } as unknown as Conflict;
}

describe("rankWarWebAllianceIdsByTotalMetric", () => {
    it("ranks each coalition by total outgoing plus incoming metric value", () => {
        const conflict = createConflict();

        expect(rankWarWebAllianceIdsByTotalMetric(conflict, "wars")).toEqual([
            [102, 101],
            [201, 202],
        ]);
    });

    it("falls back to coalition order when the header is missing", () => {
        const conflict = createConflict();

        expect(rankWarWebAllianceIdsByTotalMetric(conflict, "damage")).toEqual([
            [101, 102],
            [201, 202],
        ]);
    });

    it("ranks row-owned war outcome metrics by row totals instead of outgoing plus incoming", () => {
        const conflict = {
            ...createConflict(),
            war_web: {
                headers: ["wars_won"],
                data: [
                    [
                        [0, 0, 9, 1],
                        [0, 0, 2, 3],
                        [8, 4, 0, 0],
                        [7, 6, 0, 0],
                    ],
                ],
            },
        } as unknown as Conflict;

        expect(rankWarWebAllianceIdsByTotalMetric(conflict, "wars_won")).toEqual([
            [101, 102],
            [202, 201],
        ]);
    });

    it("describes war participation and outcome headers with row-owned labels", () => {
        expect(resolveWarWebHeaderSemantics("wars").rankMode).toBe("row-total");
        expect(resolveWarWebHeaderSemantics("wars_won").scopedGridMode).toBe("attack");
        expect(resolveWarWebScopedGridMatrixPlan("wars_won", 1)).toEqual({
            supported: true,
            rowHeader: "wars_won",
            transposeHeader: "wars_lost",
            rowTarget: "dealt",
            transposeTarget: "taken",
        });

        expect(resolveWarWebMetricMeta("wars")).toMatchObject({
            primaryToRowLabel: expect.any(Function),
            rowToPrimaryLabel: expect.any(Function),
            directionNote: expect.any(Function),
        });
        expect(resolveWarWebMetricMeta("wars").primaryToRowLabel("wars")).toBe(
            "Wars started by Selected",
        );
        expect(resolveWarWebMetricMeta("wars_won").primaryToRowLabel("wars won")).toBe(
            "wars won as attacker: Selected",
        );
    });
});
