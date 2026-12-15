import { describe, expect, it } from "vitest";
import {
    buildConflictAllianceCellView,
    buildConflictAllianceScopedHref,
} from "./conflictTableLinks";

describe("conflictTableLinks", () => {
    it("builds scoped alliance hrefs on ordinary conflict table routes", () => {
        expect(
            buildConflictAllianceScopedHref({
                hrefContext: {
                    routeKind: "single",
                    conflictId: "161",
                },
                coalitionIndex: 1,
                allianceId: 11657,
            }),
        ).toBe("/conflict?id=161&layout=alliance&scope=alliance&sc1=11657");
    });

    it("falls back to the external alliance page when no table route context exists", () => {
        expect(
            buildConflictAllianceCellView({
                text: "Samurai",
                allianceId: 10304,
                coalitionIndex: 0,
            }),
        ).toEqual({
            kind: "link",
            text: "Samurai",
            href: "https://politicsandwar.com/alliance/id=10304",
            external: true,
        });
    });
});