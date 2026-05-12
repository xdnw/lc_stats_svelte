import { describe, expect, it } from "vitest";
import {
    parseConflictLayoutQuery,
    serializeConflictLayoutQuery,
} from "./conflictLayoutQueryState";
import {
    parseConflictCustomColumnsFromQuery,
    serializeConflictCustomColumnsForQuery,
} from "./conflictCustomColumns";

const DEFAULTS = {
    layout: 0 as const,
    sort: "off:wars",
    order: "desc" as const,
    columns: ["name", "net:damage", "off:wars"],
    customColumns: [],
    statsMode: "full" as const,
    scopeEntity: null,
    scopedIdsByCoalition: [[], []] as [number[], number[]],
};

describe("conflictLayoutQueryState", () => {
    it("restores the required name column for legacy alliance links", () => {
        const query = new URLSearchParams({
            layout: "alliance",
            columns: "loss:missile.loss:nuke.loss:infra.off:wars",
        });

        expect(parseConflictLayoutQuery(query, DEFAULTS)).toEqual({
            layout: 1,
            sort: "off:wars",
            order: "desc",
            columns: [
                "name",
                "loss:missile",
                "loss:nuke",
                "loss:infra",
                "off:wars",
            ],
            customColumns: [],
            statsMode: "full",
            scopeEntity: null,
            scopedIdsByCoalition: [[], []],
        });
    });

    it("restores the required alliance and name columns for nation layout", () => {
        const query = new URLSearchParams({
            layout: "nation",
            sort: "net:damage",
            order: "asc",
            columns: "name.net:damage.off:wars",
        });

        expect(parseConflictLayoutQuery(query, DEFAULTS)).toEqual({
            layout: 2,
            sort: "net:damage",
            order: "asc",
            columns: ["alliance", "name", "net:damage", "off:wars"],
            customColumns: [],
            statsMode: "full",
            scopeEntity: null,
            scopedIdsByCoalition: [[], []],
        });
    });

    it("drops stale custom column ids when cc is missing", () => {
        const query = new URLSearchParams({
            layout: "alliance",
            columns: "name.cc-stale.loss:infra.off:wars",
        });

        expect(parseConflictLayoutQuery(query, DEFAULTS)).toEqual({
            layout: 1,
            sort: "off:wars",
            order: "desc",
            columns: ["name", "loss:infra", "off:wars"],
            customColumns: [],
            statsMode: "full",
            scopeEntity: null,
            scopedIdsByCoalition: [[], []],
        });
    });

    it("round-trips cc query state before columns normalization", () => {
        const cc = serializeConflictCustomColumnsForQuery([
            {
                kind: "member-rollup",
                label: "War-heavy nations",
                reducer: "count",
                display: "number",
                expr: {
                    kind: "compare",
                    op: "gt",
                    left: { kind: "metric", metric: "off:wars" },
                    right: { kind: "value", value: 5 },
                },
            },
        ]);
        const parsedCustomColumns = parseConflictCustomColumnsFromQuery(cc);
        const query = new URLSearchParams({
            layout: "alliance",
            columns: `name.${parsedCustomColumns[0]?.id ?? "cc-missing"}.loss:infra.off:wars.cc-stale`,
            cc: cc ?? "",
        });

        const parsed = parseConflictLayoutQuery(query, DEFAULTS);
        expect(parsed.customColumns).toEqual(parsedCustomColumns);
        expect(parsed.columns).toEqual([
            "name",
            parsed.customColumns[0].id,
            "loss:infra",
            "off:wars",
        ]);
        expect(parsed.statsMode).toBe("full");
        expect(parsed.scopeEntity).toBeNull();
        expect(parsed.scopedIdsByCoalition).toEqual([[], []]);
    });

    it("serializes normalized layout state without changing query shape", () => {
        expect(
            serializeConflictLayoutQuery({
                layout: 1,
                sort: "off:wars",
                order: "desc",
                columns: ["name", "loss:infra", "off:wars"],
                customColumns: [],
                statsMode: "full",
                scopeEntity: null,
                scopedIdsByCoalition: [[], []],
            }),
        ).toEqual({
            layout: "alliance",
            sort: "off:wars",
            order: "desc",
            columns: "name.loss:infra.off:wars",
            cc: null,
            stats: "full",
            scope: null,
            sc0: null,
            sc1: null,
        });
    });

    it("drops member-rollup ids from nation layout normalization", () => {
        const cc = serializeConflictCustomColumnsForQuery([
            {
                kind: "member-rollup",
                label: "War-heavy nations",
                reducer: "count",
                display: "number",
                expr: {
                    kind: "compare",
                    op: "gt",
                    left: { kind: "metric", metric: "off:wars" },
                    right: { kind: "value", value: 5 },
                },
            },
        ]);
        const parsedCustomColumns = parseConflictCustomColumnsFromQuery(cc);
        const query = new URLSearchParams({
            layout: "nation",
            columns: `alliance.name.${parsedCustomColumns[0]?.id ?? "cc-missing"}.off:wars`,
            cc: cc ?? "",
        });

        const parsed = parseConflictLayoutQuery(query, DEFAULTS);
        expect(parsed.customColumns).toEqual(parsedCustomColumns);
        expect(parsed.columns).toEqual(["alliance", "name", "off:wars"]);
    });

    it("normalizes scoped query state into sorted deduped ids", () => {
        const query = new URLSearchParams({
            layout: "alliance",
            stats: "scoped",
            scope: "alliance",
            sc0: "7.5.7.bad.3",
            sc1: "10.2.10",
        });

        expect(parseConflictLayoutQuery(query, DEFAULTS)).toMatchObject({
            statsMode: "scoped",
            scopeEntity: "alliance",
            scopedIdsByCoalition: [[3, 5, 7], [2, 10]],
        });
    });

    it("preserves hidden scoped selections when parsing a full-mode query against current state", () => {
        const query = new URLSearchParams({
            layout: "alliance",
            stats: "full",
        });

        expect(
            parseConflictLayoutQuery(query, {
                ...DEFAULTS,
                layout: 1,
                statsMode: "full",
                scopeEntity: "alliance",
                scopedIdsByCoalition: [[10304], [11657]],
            }),
        ).toMatchObject({
            layout: 1,
            statsMode: "full",
            scopeEntity: null,
            scopedIdsByCoalition: [[10304], [11657]],
        });
    });
});
