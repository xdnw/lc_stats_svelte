import { describe, expect, it } from "vitest";
import {
    detectConflictTableLayoutPresetKey,
    isConflictTableDefaultPresetState,
} from "./conflictTablePresets";

describe("conflictTablePresets", () => {
    it("treats custom-column layouts as custom even when native columns match a preset", () => {
        const state = {
            layout: 0 as const,
            sort: "off:wars",
            order: "desc" as const,
            columns: ["name", "net:damage", "off:wars", "cc-abc123"],
            customColumns: [
                {
                    id: "cc-abc123",
                    kind: "member-rollup" as const,
                    label: "War-heavy nations",
                    reducer: "count" as const,
                    display: "number" as const,
                    expr: {
                        kind: "compare" as const,
                        op: "gt" as const,
                        left: { kind: "metric" as const, metric: "off:wars" },
                        right: { kind: "value" as const, value: 5 },
                    },
                },
            ],
            statsMode: "full" as const,
            scopeEntity: null,
            scopedIdsByCoalition: [[], []] as [number[], number[]],
        };

        expect(detectConflictTableLayoutPresetKey(state)).toBeNull();
        expect(isConflictTableDefaultPresetState(state)).toBe(false);
    });

    it("treats scoped layouts as custom even when columns match the default preset", () => {
        const state = {
            layout: 0 as const,
            sort: "off:wars",
            order: "desc" as const,
            columns: ["name", "net:damage", "off:wars"],
            customColumns: [],
            statsMode: "scoped" as const,
            scopeEntity: "alliance" as const,
            scopedIdsByCoalition: [[1, 2], [3]] as [number[], number[]],
        };

        expect(detectConflictTableLayoutPresetKey(state)).toBeNull();
        expect(isConflictTableDefaultPresetState(state)).toBe(false);
    });
});