import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConflictKPIWidget } from "./kpi";
import {
    loadCompositeSharedKpiWidgets,
    loadSharedKpiWidgets,
    persistCompositeSharedKpiWidgets,
    persistSharedKpiWidgets,
} from "./conflictKpiState";

function createLocalStorageMock(): Storage {
    const store = new Map<string, string>();

    return {
        get length() {
            return store.size;
        },
        clear() {
            store.clear();
        },
        getItem(key: string) {
            return store.has(key) ? store.get(key)! : null;
        },
        key(index: number) {
            return [...store.keys()][index] ?? null;
        },
        removeItem(key: string) {
            store.delete(key);
        },
        setItem(key: string, value: string) {
            store.set(key, value);
        },
    };
}

describe("conflictKpiState", () => {
    beforeAll(() => {
        vi.stubGlobal("localStorage", createLocalStorageMock());
    });

    beforeEach(() => {
        localStorage.clear();
    });

    it("keeps composite KPI widgets isolated from single-conflict storage", () => {
        const singleWidgets: ConflictKPIWidget[] = [
            {
                id: "preset-wars",
                kind: "preset",
                key: "wars",
            },
        ];
        const compositeWidgets: ConflictKPIWidget[] = [
            {
                id: "preset-duration",
                kind: "preset",
                key: "duration",
            },
        ];

        persistSharedKpiWidgets("161", singleWidgets);
        persistCompositeSharedKpiWidgets("161", compositeWidgets);

        expect(loadSharedKpiWidgets("161", () => "unused-single")).toEqual(singleWidgets);
        expect(loadCompositeSharedKpiWidgets("161", () => "unused-composite")).toEqual(
            compositeWidgets,
        );
    });
});