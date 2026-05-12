<script lang="ts">
    import "../../../styles/conflict-shell.css";
    import { browser } from "$app/environment";
    import { base } from "$app/paths";
    import { page } from "$app/stores";
    import { onDestroy, onMount } from "svelte";
    import Breadcrumbs from "../../../components/Breadcrumbs.svelte";
    import ColumnPresetManager from "../../../components/ColumnPresetManager.svelte";
    import ConflictKpiSection from "../../../components/ConflictKpiSection.svelte";
    import ConflictTableShell from "../../../components/ConflictTableShell.svelte";
    import Progress from "../../../components/Progress.svelte";
    import { appConfig as config } from "$lib/appConfig";
    import { createCompositeConflictGridSession } from "$lib/compositeConflictGrid/session";
    import type {
        CompositeConflictGridClient,
        CompositeConflictGridSession,
    } from "$lib/compositeConflictGrid/types";
    import type {
        ConflictCustomColumnConfig,
        ConflictCustomMetricOption,
    } from "$lib/conflictCustomColumns";
    import { createConflictKpiPresentation } from "$lib/conflictKpiPresentation";
    import type { ConflictKpiContext } from "$lib/conflictKpiTypes";
    import { createConflictKpiWidgetActions } from "$lib/conflictKpiWidgetActions";
    import { createConflictGridProvider } from "$lib/conflictGrid/conflictGridProvider";
    import type { ConflictKpiProvider } from "$lib/conflictGrid/conflictKpiProvider";
    import type {
        ConflictGridMeta,
        ConflictGridPresetMetrics,
        ConflictKpiRankingRow,
    } from "$lib/conflictGrid/protocol";
    import DataGrid from "$lib/grid/DataGrid.svelte";
    import {
        parseGridPageSizeQueryState,
        serializeGridPageSizeQueryState,
    } from "$lib/grid/queryState";
    import { modalWithCloseButton } from "$lib/modals";
    import { recordPerfSpan } from "$lib/perf";
    import {
        decodeQueryParamValue,
        getCurrentQueryParams,
        setQueryParams,
    } from "$lib/queryState";
    import {
        applySavedQueryParamsIfMissing,
        getCompositeContextStorageScope,
        getScopedPageStorageKey,
        saveCurrentQueryParams,
    } from "$lib/queryStorage";
    import { encodeCompositeSelectionIds } from "$lib/conflictIds";
    import type { CompositeMergeDiagnostics } from "$lib/compositeMerge";
    import {
        normalizeConflictLayoutColumns,
        serializeConflictLayoutQuery,
    } from "$lib/conflictLayoutQueryState";
    import {
        layoutTabFromIndex,
    } from "$lib/conflictTabs";
    import type { ColumnPreset } from "$lib/columnPresets";
    import {
        formatAllianceName,
        formatDuration,
        formatNationName,
    } from "$lib/formatting";
    import type {
        GridBootstrapResult,
        GridPageSize,
        GridQueryState,
    } from "$lib/grid/types";
    import {
        makeKpiId,
        type ConflictKPIWidget,
        type MetricCard,
        type PresetCard,
        type PresetCardKey,
        type RankingCard,
        type WidgetEntity,
        type WidgetScope,
    } from "$lib/kpi";
    import { scheduleWhenIdle, yieldToMain } from "$lib/misc";

    type AllianceScopeCoalition = {
        name?: string;
        alliance_ids: number[];
        alliance_names?: Array<string | null | undefined>;
    };
    import {
        CONFLICT_TABLE_LAYOUT_PRESETS,
        CONFLICT_TABLE_LAYOUT_PRESET_KEYS,
        DEFAULT_CONFLICT_TABLE_LAYOUT_PRESET,
        DEFAULT_CONFLICT_TABLE_LAYOUT_PRESET_KEY,
        createDefaultConflictTableLayoutState,
        detectConflictTableLayoutPresetKey,
        isConflictTableDefaultPresetState,
    } from "$lib/conflictTablePresets";
    import {
        applyConflictTableColumnPreset,
        applyConflictTableGridStateChange,
        applyConflictTableLayoutPreset,
        applyConflictTableLayoutSelection,
        buildConflictTableGridInitialState,
        buildConflictTableViewConfig,
        getConflictTableActiveCustomColumnIds,
        getConflictTableCustomColumnsForGrid,
        parseConflictTableRouteState,
    } from "$lib/conflictTableRouteState";
    import {
        DEFAULT_KPI_WIDGETS,
        PRESET_CARD_DESCRIPTIONS,
        PRESET_CARD_LABELS,
        buildSelectionSnapshot as buildSelectionSnapshotFromState,
        formatKpiNumber,
        hasSelectionForScope as hasSelectionForScopeFromState,
        kpiAddReasonForScope as kpiAddReasonForScopeFromState,
        loadCompositeSharedKpiWidgets,
        parseKpiWidgetsFromUrl as parseKpiWidgetsFromUrlWithId,
        persistCompositeSharedKpiWidgets,
        sanitizeKpiWidgets,
        scopeLabel as scopeLabelFromState,
        serializeKpiWidgetsForUrl as serializeKpiWidgetsForUrlWithId,
        splitKpiWidgets,
        stripWidgetIds,
    } from "$lib/conflictKpiState";

    type ConflictCustomColumnModalComponent =
        typeof import("../../../components/ConflictCustomColumnModal.svelte").default;
    type KpiBuilderModalComponent =
        typeof import("../../../components/KpiBuilderModal.svelte").default;
    type ConflictCustomColumnAuthoringModule =
        typeof import("$lib/conflictCustomColumnAuthoring");
    type KPIWidget = ConflictKPIWidget;

    const Layout = {
        COALITION: 0,
        ALLIANCE: 1,
        NATION: 2,
    } as const;

    const layoutPresets = CONFLICT_TABLE_LAYOUT_PRESETS;
    const layoutPresetKeys = CONFLICT_TABLE_LAYOUT_PRESET_KEYS;

    export let data: {
        conflictIds: string[];
        invalidTokens: string[];
        limited: boolean;
        signature: string;
        selectedAllianceId: number | null;
    };

    let loading = true;
    let loadError: string | null = null;
    let loadErrorDetails: string[] = [];
    let mergeWarnings: string[] = [];
    let resolvedConflictIds: string[] = [];
    let failedConflictIds: string[] = [];

    let selectedAllianceId: number | null = data.selectedAllianceId;
    let selectedAllianceIdValue = selectedAllianceId == null ? "" : String(selectedAllianceId);
    let allianceOptions: Array<{ id: number; name: string }> = [];
    let defaultAllianceId: number | null = null;

    let compositeGridSession: CompositeConflictGridSession | null = null;
    let compositeGridClient: CompositeConflictGridClient | null = null;
    let compositeConflictKpiProvider: ConflictKpiProvider | null = null;
    let compositeGridProvider = null;
    let compositeGridPageSizePreference: GridPageSize | null = null;
    let compositeGridInitialState: Partial<GridQueryState> | null = null;
    let compositeGridResetVersion = 0;
    let mergeDiagnostics: CompositeMergeDiagnostics | null = null;
    let mergeRequestId = 0;
    let compositeConflictMeta: ConflictGridMeta | null = null;
    let compositePresetMetrics: ConflictGridPresetMetrics | null = null;
    let customMetricSourceColumns: Array<{ key: string; title: string }> = [];
    let customMetricOptions: ConflictCustomMetricOption[] = [];
    let customMetricKeys: string[] = [];
    let metricTitleByKey: Record<string, string> = {};
    let metricsOptions: string[] = [];
    let conflictCustomColumnModalComponent: ConflictCustomColumnModalComponent | null = null;
    let kpiBuilderModalComponent: KpiBuilderModalComponent | null = null;
    let buildConflictCustomMetricOptions:
        | ConflictCustomColumnAuthoringModule["buildConflictCustomMetricOptions"]
        | null = null;
    let upsertConflictCustomColumnState:
        | ConflictCustomColumnAuthoringModule["upsertConflictCustomColumnState"]
        | null = null;
    let deleteConflictCustomColumnState:
        | ConflictCustomColumnAuthoringModule["deleteConflictCustomColumnState"]
        | null = null;
    let showConflictCustomColumnModal = false;
    let showKpiBuilderModal = false;
    let conflictCustomColumnModalLoadPromise: Promise<void> | null = null;
    let conflictCustomColumnAuthoringLoadPromise: Promise<void> | null = null;
    let kpiBuilderModalLoadPromise: Promise<void> | null = null;
    let kpiChromeLoadPromise: Promise<void> | null = null;

    let tableReady = false;
    let presetKpiReady = false;
    let secondaryReady = false;
    let secondaryKpiReady = false;
    let kpiCollapsed = false;
    let kpiChromeScheduled = false;
    let draggingWidgetId: string | null = null;
    let kpiWidgets: KPIWidget[] = [...DEFAULT_KPI_WIDGETS];
    let presetCards: PresetCard[] = [];
    let rankingCards: RankingCard[] = [];
    let metricCards: MetricCard[] = [];
    let rankingRowsByWidgetId: Record<string, ConflictKpiRankingRow[] | undefined> = {};
    let metricValuesByWidgetId: Record<string, number | null | undefined> = {};
    let selectedAllianceIdsForKpi = new Set<number>();
    let selectedNationIdsForKpi = new Set<number>();
    let selectedSnapshotLabel = "No selection";
    let latestSelectionToken = 0;
    let latestSecondaryToken = 0;
    let lastSelectionKey = "";
    let lastSecondaryDependencyKey = "";
    let selectedCompositeGridRowIds: Array<string | number> = [];

    let rankingEntityToAdd: WidgetEntity = "nation";
    let rankingMetricToAdd = "net:damage";
    let rankingScopeToAdd: WidgetScope = "all";
    let rankingLimitToAdd = 10;
    let metricEntityToAdd: WidgetEntity = "nation";
    let metricMetricToAdd = "net:damage";
    let metricScopeToAdd: WidgetScope = "all";
    let metricAggToAdd: "sum" | "avg" = "sum";
    let metricNormalizeByToAdd = "";

    const kpiWidgetSignatureCache = new WeakMap<ConflictKPIWidget[], string>();
    const defaultKpiWidgetSignature = JSON.stringify(
        stripWidgetIds(DEFAULT_KPI_WIDGETS),
    );

    let layoutState = createDefaultConflictTableLayoutState();
    let selectedLayoutPresetKey: string | null = DEFAULT_CONFLICT_TABLE_LAYOUT_PRESET_KEY;
    let lastParsedUrlSearch = "";
    let allianceScopeCoalitions: AllianceScopeCoalition[] = [];
    const compositeKpiCollapseStorageKey = () =>
        `lc_stats:conflicts:${data.signature}:kpi-collapsed`;

    $: compositeTabCapabilities = {
        tiering: false,
        bubble: false,
        chord: false,
    };

    $: preservedLayoutQuery = serializeConflictLayoutQuery(layoutState);

    $: {
        const detectedKey = detectConflictTableLayoutPresetKey(layoutState);
        if (selectedLayoutPresetKey !== detectedKey) {
            selectedLayoutPresetKey = detectedKey;
        }
    }

    $: {
        if (browser) {
            const nextSearch = $page.url.search;
            if (nextSearch !== lastParsedUrlSearch) {
                lastParsedUrlSearch = nextSearch;
                parseLayoutFromQuery($page.url.searchParams);
            }
        }
    }

    $: {
        const split = splitKpiWidgets(kpiWidgets);
        presetCards = split.presetCards;
        rankingCards = split.rankingCards;
        metricCards = split.metricCards;
    }

    $: compositeGridProvider =
        compositeGridClient == null
            ? null
            : createConflictGridProvider({
                  client: compositeGridClient,
                  layout: layoutState.layout,
                  defaultSort: {
                      key: DEFAULT_CONFLICT_TABLE_LAYOUT_PRESET.sort,
                      dir: "desc",
                  },
                  defaultVisibleColumnKeys: normalizeConflictLayoutColumns(
                      layoutState.layout,
                      DEFAULT_CONFLICT_TABLE_LAYOUT_PRESET.columns,
                      {
                          customColumnIds: getConflictTableActiveCustomColumnIds(layoutState),
                      },
                  ),
                  getViewConfig: () => getCompositeGridViewConfig(),
              });

    $: durationSoFar = compositeConflictMeta
        ? formatDuration(
              Math.max(
                  0,
                  Math.round(
                      ((compositeConflictMeta.end === -1 ? Date.now() : compositeConflictMeta.end) -
                          compositeConflictMeta.start) /
                          1000,
                  ),
              ),
          )
        : "N/A";

    $: if (!tableReady || !compositeConflictKpiProvider) {
        lastSecondaryDependencyKey = "";
    } else {
        const nextDependencyKey = `${getKpiWidgetSignature(kpiWidgets)}::${selectionDependencyKey()}::${data.signature}`;
        if (nextDependencyKey !== lastSecondaryDependencyKey) {
            lastSecondaryDependencyKey = nextDependencyKey;
            void hydrateSecondaryWidgets();
        }
    }

    function getCompositeGridViewConfig() {
        return buildConflictTableViewConfig({
            layoutState,
            customColumnsForGrid: getConflictTableCustomColumnsForGrid(layoutState),
        });
    }

    function updateSecondaryReady(): void {
        secondaryReady = tableReady && secondaryKpiReady;
    }

    function clearSelectionSnapshot(): void {
        latestSelectionToken += 1;
        lastSelectionKey = "";
        selectedAllianceIdsForKpi = new Set<number>();
        selectedNationIdsForKpi = new Set<number>();
        selectedSnapshotLabel = "No selection";
    }

    function clearCompositeKpiHydrationState(): void {
        tableReady = false;
        presetKpiReady = false;
        secondaryReady = false;
        secondaryKpiReady = false;
        kpiChromeScheduled = false;
        rankingRowsByWidgetId = {};
        metricValuesByWidgetId = {};
        selectedCompositeGridRowIds = [];
        clearSelectionSnapshot();
        lastSecondaryDependencyKey = "";
        latestSecondaryToken += 1;
    }

    function scopedStorageKey(aid: number | null): string {
        return getScopedPageStorageKey(
            window.location.pathname,
            getCompositeContextStorageScope(data.conflictIds, aid),
        );
    }

    function setLoadError(message: string, details: string[] = []): void {
        loadError = message;
        loadErrorDetails = details;
    }

    function clearLoadError(): void {
        loadError = null;
        loadErrorDetails = [];
    }

    function buildCompositeGridInitialState(): Partial<GridQueryState> {
        return buildConflictTableGridInitialState({
            layoutState,
            pageSizePreference: compositeGridPageSizePreference,
        });
    }

    function syncConflictCustomMetricOptions(): void {
        if (!buildConflictCustomMetricOptions) {
            return;
        }

        customMetricOptions = buildConflictCustomMetricOptions(customMetricSourceColumns);
        customMetricKeys = customMetricOptions.map((option) => option.value);
    }

    function syncMetricOptions(columns: Array<{
        key: string;
        title: string;
        metricEligible?: boolean;
    }>): void {
        const labels: Record<string, string> = {};
        columns.forEach((column) => {
            labels[column.key] = column.title;
        });
        metricTitleByKey = labels;
        customMetricSourceColumns = columns.map(({ key, title }) => ({ key, title }));
        syncConflictCustomMetricOptions();

        const nextMetricOptions = columns
            .filter((column) => column.metricEligible === true)
            .map((column) => column.key);
        metricsOptions = nextMetricOptions;

        const fallbackMetric = nextMetricOptions[0] ?? "net:damage";
        if (!nextMetricOptions.includes(rankingMetricToAdd)) {
            rankingMetricToAdd = fallbackMetric;
        }
        if (!nextMetricOptions.includes(metricMetricToAdd)) {
            metricMetricToAdd = fallbackMetric;
        }
        if (metricNormalizeByToAdd && !nextMetricOptions.includes(metricNormalizeByToAdd)) {
            metricNormalizeByToAdd = "";
        }
    }

    function resetCompositeGridState(): void {
        compositeGridInitialState = buildCompositeGridInitialState();
        compositeGridResetVersion += 1;
        clearCompositeKpiHydrationState();
    }

    function parseLayoutFromQuery(query: URLSearchParams): void {
        layoutState = parseConflictTableRouteState(query, layoutState);
    }

    function queryDefaults() {
        return {
            layout: "coalition",
            sort: DEFAULT_CONFLICT_TABLE_LAYOUT_PRESET.sort,
            order: "desc",
            columns: DEFAULT_CONFLICT_TABLE_LAYOUT_PRESET.columns.join("."),
            stats: "full",
            scope: null,
            sc0: null,
            sc1: null,
            kpiw: serializeKpiWidgetsForUrlWithId(DEFAULT_KPI_WIDGETS, makeKpiId),
        };
    }

    function currentCompositeStorageKey(): string | null {
        if (!browser) return null;
        return scopedStorageKey(selectedAllianceId);
    }

    type SyncCompositeUrlStateOptions = {
        includeKpi?: boolean;
        replace?: boolean;
    };

    function syncQueryAndStorage(options: SyncCompositeUrlStateOptions = {}): void {
        const ids = encodeCompositeSelectionIds(data.conflictIds);
        const serializedLayout = serializeConflictLayoutQuery(layoutState);
        const values: Record<string, string | number | boolean | null | undefined> = {
            ids,
            aid: selectedAllianceId,
            grid: serializeGridPageSizeQueryState(compositeGridPageSizePreference),
            ...serializedLayout,
        };
        if (options.includeKpi) {
            values.kpiw = serializeKpiWidgetsForUrlWithId(kpiWidgets, makeKpiId);
        }

        setQueryParams(values, {
            replace: options.replace ?? true,
            defaults: queryDefaults(),
        });
        saveCurrentQueryParams(scopedStorageKey(selectedAllianceId));
    }

    function handleLayoutSelect(layout: number): void {
        layoutState = applyConflictTableLayoutSelection(layoutState, layout);
        resetCompositeGridState();
        syncQueryAndStorage({ replace: true });
    }

    function handleStatsModeChange(nextMode: "full" | "scoped"): void {
        if (layoutState.statsMode === nextMode) {
            return;
        }

        layoutState = {
            ...layoutState,
            statsMode: nextMode,
            scopeEntity: layoutState.scopeEntity ?? "alliance",
        };
        resetCompositeGridState();
        syncQueryAndStorage({ replace: true });
    }

    function handleScopedAllianceIdsChange(
        coalitionIndex: 0 | 1,
        ids: number[],
    ): void {
        const nextScopedIdsByCoalition: [number[], number[]] = [
            [...layoutState.scopedIdsByCoalition[0]],
            [...layoutState.scopedIdsByCoalition[1]],
        ];
        nextScopedIdsByCoalition[coalitionIndex] = [...ids];

        layoutState = {
            ...layoutState,
            statsMode: "scoped",
            scopeEntity: "alliance",
            scopedIdsByCoalition: nextScopedIdsByCoalition,
        };
        resetCompositeGridState();
        syncQueryAndStorage({ replace: true });
    }

    function applyLayoutPresetKey(key: string): void {
        const preset = layoutPresets[key];
        if (!preset) return;
        const { changed, nextState } = applyConflictTableLayoutPreset({
            layoutState,
            preset,
        });
        if (!changed) {
            return;
        }

        layoutState = nextState;
        selectedLayoutPresetKey = key;
        resetCompositeGridState();
        syncQueryAndStorage({ replace: true });
    }

    function handleColumnPresetLoad(preset: ColumnPreset): void {
        const { changed, nextState } = applyConflictTableColumnPreset({
            layoutState,
            preset,
        });

        let includeKpi = false;

        if (preset.kpiConfig) {
            applyAndPersistKpiConfig(preset.kpiConfig);
            includeKpi = true;
        } else if (Array.isArray(preset.kpis) && preset.kpis.length > 0) {
            const keys = preset.kpis
                .filter((key: string) => key in PRESET_CARD_LABELS)
                .map((key: string) => key as PresetCardKey);
            if (keys.length > 0) {
                replaceWithPresetCards(keys);
                includeKpi = true;
            }
        }

        layoutState = nextState;
        selectedLayoutPresetKey = detectConflictTableLayoutPresetKey(layoutState);
        resetCompositeGridState();

        if (changed) {
            syncQueryAndStorage({ replace: true, includeKpi });
        }
    }

    function prepareShareLink(): void {
        syncQueryAndStorage({ replace: true, includeKpi: true });
    }

    function saveKpiConfig(): void {
        persistCompositeSharedKpiWidgets(data.signature, kpiWidgets);
    }

    function applyKpiConfig(config: unknown): void {
        if (!config || typeof config !== "object") return;
        const parsed = sanitizeKpiWidgets(
            (config as { widgets?: unknown }).widgets,
            makeKpiId,
        );
        if (parsed.length > 0) {
            kpiWidgets = parsed;
        }
    }

    function applyAndPersistKpiConfig(config: unknown): void {
        applyKpiConfig(config);
        saveKpiConfig();
    }

    function replaceWithPresetCards(keys: PresetCardKey[]): void {
        if (keys.length === 0) return;
        kpiWidgets = keys.map((key) => ({
            id: makeKpiId("preset"),
            kind: "preset",
            key,
        }));
        saveKpiConfig();
    }

    function loadKpiWidgets(signature: string, query: URLSearchParams): void {
        const stored = loadCompositeSharedKpiWidgets(signature, makeKpiId);
        kpiWidgets = stored ?? [...DEFAULT_KPI_WIDGETS];

        const decodedWidgets = decodeQueryParamValue("kpiw", query.get("kpiw"));
        if (!decodedWidgets) return;

        try {
            const parsed = parseKpiWidgetsFromUrlWithId(decodedWidgets, makeKpiId);
            if (parsed.length > 0) {
                kpiWidgets = parsed;
            }
        } catch (error) {
            console.warn("Failed to parse composite KPI widgets from URL", error);
        }
    }

    async function ensureKpiProviderLoaded(): Promise<void> {
        if (compositeConflictKpiProvider) {
            return;
        }

        if (!kpiChromeLoadPromise) {
            const client = compositeGridClient;
            kpiChromeLoadPromise = import("$lib/conflictGrid/conflictKpiProvider")
                .then((conflictKpiProviderModule) => {
                    if (
                        compositeConflictKpiProvider == null &&
                        client != null &&
                        client === compositeGridClient
                    ) {
                        compositeConflictKpiProvider =
                            conflictKpiProviderModule.createConflictKpiProvider({
                                client,
                                bootstrapLayout: layoutState.layout,
                                getViewConfig: getCompositeGridViewConfig,
                            });

                        if (selectedCompositeGridRowIds.length > 0) {
                            void resolveSelectionSnapshot(selectedCompositeGridRowIds);
                        }
                    }
                })
                .catch((error) => {
                    console.warn("Failed to load composite KPI provider", error);
                })
                .finally(() => {
                    kpiChromeLoadPromise = null;
                });
        }

        await kpiChromeLoadPromise;
    }

    async function ensureKpiBuilderModalLoaded(): Promise<void> {
        if (kpiBuilderModalComponent) {
            return;
        }

        if (!kpiBuilderModalLoadPromise) {
            kpiBuilderModalLoadPromise = import("../../../components/KpiBuilderModal.svelte")
                .then((module) => {
                    kpiBuilderModalComponent = module.default;
                })
                .catch((error) => {
                    console.warn("Failed to load composite KPI builder modal", error);
                })
                .finally(() => {
                    kpiBuilderModalLoadPromise = null;
                });
        }

        await kpiBuilderModalLoadPromise;
    }

    function openKpiBuilderModal(): void {
        void Promise.all([
            ensureKpiProviderLoaded(),
            ensureKpiBuilderModalLoaded(),
        ]).then(() => {
            showKpiBuilderModal = true;
        });
    }

    function closeKpiBuilderModal(): void {
        showKpiBuilderModal = false;
    }

    function startWidgetDrag(widgetId: string): void {
        draggingWidgetId = widgetId;
    }

    function endWidgetDrag(): void {
        draggingWidgetId = null;
    }

    function dropWidgetOn(targetWidgetId: string): void {
        if (!draggingWidgetId || draggingWidgetId === targetWidgetId) {
            draggingWidgetId = null;
            return;
        }

        const targetIndex = kpiWidgets.findIndex((widget) => widget.id === targetWidgetId);
        if (targetIndex === -1) {
            draggingWidgetId = null;
            return;
        }

        kpiWidgetActions.moveWidgetToIndex(draggingWidgetId, targetIndex);
        draggingWidgetId = null;
    }

    function toggleKpiCollapsed(): void {
        const nextCollapsed = !kpiCollapsed;
        kpiCollapsed = nextCollapsed;
        localStorage.setItem(compositeKpiCollapseStorageKey(), nextCollapsed ? "1" : "0");
        if (!nextCollapsed) {
            void ensureKpiProviderLoaded();
        }
    }

    function showKpi(): void {
        if (!kpiCollapsed) return;
        kpiCollapsed = false;
        localStorage.setItem(compositeKpiCollapseStorageKey(), "0");
        void ensureKpiProviderLoaded();
    }

    async function ensureConflictCustomColumnModalLoaded(): Promise<void> {
        if (conflictCustomColumnModalComponent) {
            return;
        }

        if (!conflictCustomColumnModalLoadPromise) {
            conflictCustomColumnModalLoadPromise = import(
                "../../../components/ConflictCustomColumnModal.svelte"
            )
                .then((module) => {
                    conflictCustomColumnModalComponent = module.default;
                })
                .catch((error) => {
                    console.warn("Failed to load composite custom-column modal", error);
                })
                .finally(() => {
                    conflictCustomColumnModalLoadPromise = null;
                });
        }

        await conflictCustomColumnModalLoadPromise;
    }

    async function ensureConflictCustomColumnAuthoringLoaded(): Promise<void> {
        if (
            buildConflictCustomMetricOptions &&
            upsertConflictCustomColumnState &&
            deleteConflictCustomColumnState
        ) {
            return;
        }

        if (!conflictCustomColumnAuthoringLoadPromise) {
            conflictCustomColumnAuthoringLoadPromise = import(
                "$lib/conflictCustomColumnAuthoring"
            )
                .then((module) => {
                    buildConflictCustomMetricOptions = module.buildConflictCustomMetricOptions;
                    upsertConflictCustomColumnState = module.upsertConflictCustomColumnState;
                    deleteConflictCustomColumnState = module.deleteConflictCustomColumnState;
                    syncConflictCustomMetricOptions();
                })
                .catch((error) => {
                    console.warn("Failed to load composite custom-column authoring helpers", error);
                })
                .finally(() => {
                    conflictCustomColumnAuthoringLoadPromise = null;
                });
        }

        await conflictCustomColumnAuthoringLoadPromise;
    }

    async function ensureConflictCustomColumnEditingLoaded(): Promise<void> {
        await Promise.all([
            ensureConflictCustomColumnModalLoaded(),
            ensureConflictCustomColumnAuthoringLoaded(),
        ]);
    }

    function openConflictCustomColumnModal(): void {
        void ensureConflictCustomColumnEditingLoaded().then(() => {
            if (
                !conflictCustomColumnModalComponent ||
                !buildConflictCustomMetricOptions ||
                !upsertConflictCustomColumnState ||
                !deleteConflictCustomColumnState
            ) {
                return;
            }
            showConflictCustomColumnModal = true;
        });
    }

    function closeConflictCustomColumnModal(): void {
        showConflictCustomColumnModal = false;
    }

    async function handleConflictCustomColumnSave(
        event: CustomEvent<{
            previousId: string | null;
            config: ConflictCustomColumnConfig;
        }>,
    ): Promise<void> {
        if (!upsertConflictCustomColumnState) {
            return;
        }

        const nextState = upsertConflictCustomColumnState(
            {
                layout: layoutState.layout,
                columns: layoutState.columns,
                customColumns: layoutState.customColumns,
            },
            {
                previousId: event.detail.previousId,
                config: event.detail.config,
                validMetricKeys: customMetricKeys,
            },
        );
        if (!nextState) {
            return;
        }

        layoutState.columns = nextState.columns;
        layoutState.customColumns = nextState.customColumns;
        selectedLayoutPresetKey = detectConflictTableLayoutPresetKey(layoutState);
        resetCompositeGridState();
        syncQueryAndStorage({ replace: true });
    }

    async function handleConflictCustomColumnDelete(
        event: CustomEvent<{ id: string }>,
    ): Promise<void> {
        if (!deleteConflictCustomColumnState) {
            return;
        }

        const nextState = deleteConflictCustomColumnState(
            {
                layout: layoutState.layout,
                columns: layoutState.columns,
                customColumns: layoutState.customColumns,
            },
            event.detail.id,
        );
        if (!nextState) {
            return;
        }

        layoutState.columns = nextState.columns;
        layoutState.customColumns = nextState.customColumns;
        selectedLayoutPresetKey = detectConflictTableLayoutPresetKey(layoutState);
        resetCompositeGridState();
        syncQueryAndStorage({ replace: true });
    }

    function metricLabel(metric: string): string {
        return kpiPresentation.metricLabel(metric);
    }

    function metricDescription(metric: string): string {
        return kpiPresentation.metricDescription(metric);
    }

    function widgetManagerLabel(widget: ConflictKPIWidget): string {
        return kpiPresentation.widgetManagerLabel(widget);
    }

    function widgetScopeLabel(widget: ConflictKPIWidget): string {
        return kpiPresentation.widgetScopeLabel(widget);
    }

    function applySelectionSnapshot(snapshot: {
        allianceIds: number[];
        nationIds: number[];
        label: string;
    }): void {
        selectedAllianceIdsForKpi = new Set(snapshot.allianceIds);
        selectedNationIdsForKpi = new Set(snapshot.nationIds);
        selectedSnapshotLabel = snapshot.label;
    }

    function selectionDependencyKey(): string {
        const allianceIds = [...selectedAllianceIdsForKpi]
            .sort((left, right) => left - right)
            .join(",");
        const nationIds = [...selectedNationIdsForKpi]
            .sort((left, right) => left - right)
            .join(",");
        return `a:${allianceIds}|n:${nationIds}|l:${selectedSnapshotLabel}`;
    }

    function getKpiWidgetSignature(widgets: ConflictKPIWidget[]): string {
        const cached = kpiWidgetSignatureCache.get(widgets);
        if (cached != null) {
            return cached;
        }

        const signature = JSON.stringify(stripWidgetIds(widgets));
        kpiWidgetSignatureCache.set(widgets, signature);
        return signature;
    }

    async function hydrateSecondaryWidgets(): Promise<void> {
        if (!tableReady || !compositeConflictKpiProvider) return;
        const kpiProvider = compositeConflictKpiProvider;
        const token = ++latestSecondaryToken;
        const secondaryWidgets = kpiWidgets.filter(
            (widget) => widget.kind === "ranking" || widget.kind === "metric",
        );

        rankingRowsByWidgetId = {};
        metricValuesByWidgetId = {};

        if (secondaryWidgets.length === 0) {
            secondaryKpiReady = true;
            updateSecondaryReady();
            return;
        }

        secondaryKpiReady = false;
        updateSecondaryReady();

        try {
            const nextRankingRows: Record<string, ConflictKpiRankingRow[]> = {};
            const nextMetricValues: Record<string, number | null> = {};

            await Promise.all(
                secondaryWidgets.map(async (widget) => {
                    if (widget.kind === "ranking") {
                        nextRankingRows[widget.id] = await kpiProvider.getRankingRows(widget);
                        return;
                    }
                    nextMetricValues[widget.id] = await kpiProvider.getMetricCardValue(widget);
                }),
            );

            if (token !== latestSecondaryToken) return;
            rankingRowsByWidgetId = nextRankingRows;
            metricValuesByWidgetId = nextMetricValues;
        } catch (error) {
            if (token !== latestSecondaryToken) return;
            console.warn("Failed to hydrate composite secondary KPI widgets", error);
        }

        if (token !== latestSecondaryToken) return;
        secondaryKpiReady = true;
        updateSecondaryReady();
    }

    const conflictKpiContext: ConflictKpiContext = {
        data: {
            getRawData: () => null,
            getEntityTable: () => null,
            getNamesByAllianceId: () => ({}),
            formatAllianceName,
            formatNationName,
        },
        widgets: {
            getWidgets: () => kpiWidgets,
            setWidgets: (widgets) => {
                kpiWidgets = widgets;
            },
            persistWidgets: (widgets) => {
                persistCompositeSharedKpiWidgets(data.signature, widgets);
            },
            makeId: makeKpiId,
        },
        selection: {
            hasSelectionForScope: (scope) =>
                hasSelectionForScopeFromState(
                    scope,
                    selectedAllianceIdsForKpi,
                    selectedNationIdsForKpi,
                ),
            buildSelectionSnapshot: () =>
                buildSelectionSnapshotFromState(
                    selectedAllianceIdsForKpi,
                    selectedNationIdsForKpi,
                ),
            scopeLabel: (scope, snapshot) =>
                scopeLabelFromState(scope, snapshot),
        },
        presentation: {
            presetCardLabels: PRESET_CARD_LABELS,
            trimHeader: (metric) => metricTitleByKey[metric] ?? metric,
        },
    };

    const kpiWidgetActions = createConflictKpiWidgetActions({
        context: conflictKpiContext,
    });

    const kpiPresentation = createConflictKpiPresentation({
        context: conflictKpiContext,
    });

    function openWarningsModal(): void {
        if (mergeWarnings.length === 0) return;

        const wrapper = document.createElement("div");
        wrapper.className = "overflow-auto";
        wrapper.style.maxHeight = "60vh";
        const list = document.createElement("ul");
        list.className = "mb-0";

        for (const warning of mergeWarnings) {
            const item = document.createElement("li");
            item.textContent = warning;
            list.appendChild(item);
        }

        wrapper.appendChild(list);
        modalWithCloseButton(`Composite merge warnings (${mergeWarnings.length})`, wrapper);
    }

    async function prewarmCompositeSecondaryLayouts(
        client: NonNullable<typeof compositeGridClient>,
        activeLayout: number,
        requestId: number,
    ): Promise<void> {
        await yieldToMain();
        if (requestId !== mergeRequestId) return;
        if (compositeGridClient !== client) return;

        const deferredLayouts = [Layout.COALITION, Layout.ALLIANCE, Layout.NATION].filter(
            (layout) => layout !== activeLayout,
        );
        if (deferredLayouts.length === 0) return;

        try {
            await client.prewarmLayouts(deferredLayouts);
        } catch {
            // Prewarm is opportunistic; route bootstrap already succeeded.
        }
    }

    function queueCompositeAllianceScopeWarm(
        client: NonNullable<typeof compositeGridClient>,
        activeLayout: number,
        requestId: number,
    ): void {
        if (activeLayout !== Layout.ALLIANCE) return;

        scheduleWhenIdle(() => {
            if (requestId !== mergeRequestId) return;
            if (compositeGridClient !== client) return;
            void client.scopeWarm("alliance").catch(() => {
                // Scope-source warm is opportunistic after bootstrap succeeds.
            });
        }, { timeout: 1500, fallbackDelayMs: 160 });
    }

    function destroyCompositeClient(): void {
        compositeGridClient?.destroy();
        compositeGridClient = null;
        compositeConflictKpiProvider = null;
    }

    function destroyCompositeSession(): void {
        compositeGridSession?.destroy();
        compositeGridSession = null;
    }

    async function beginCompositeBootstrap(syncQuery = true): Promise<void> {
        destroyCompositeClient();
        mergeDiagnostics = null;
        mergeWarnings = [];
        compositeConflictMeta = null;
        compositePresetMetrics = null;
        clearLoadError();
        clearCompositeKpiHydrationState();

        const selectedAid = selectedAllianceId;
        const session = compositeGridSession;
        if (!selectedAid || !session) {
            setLoadError("Select an alliance to build a composite conflict.");
            return;
        }

        const requestId = ++mergeRequestId;
        const client = session.createClient(selectedAid);
        compositeGridClient = client;
        resetCompositeGridState();

        try {
            const payload = await client.bootstrap(layoutState.layout);
            if (requestId !== mergeRequestId) {
                client.destroy();
                return;
            }

            if (payload.timings.datasetCreateMs > 0) {
                recordPerfSpan("conflictGrid.dataset.create", payload.timings.datasetCreateMs, {
                    routeTarget: "/conflicts/view",
                    source: "worker",
                    conflictId: data.signature,
                });
            }
            if (payload.timings.layoutBootstrapMs > 0) {
                recordPerfSpan(
                    "conflictGrid.bootstrap.layout",
                    payload.timings.layoutBootstrapMs,
                    {
                        routeTarget: "/conflicts/view",
                        source: "worker",
                        conflictId: data.signature,
                        layout: layoutState.layout,
                        datasetCreated: payload.timings.datasetCreateMs > 0,
                    },
                );
            }

            mergeDiagnostics = payload.composite.diagnostics;
            mergeWarnings = [...payload.composite.warnings];
            resolvedConflictIds = [...payload.composite.resolvedConflictIds];
            failedConflictIds = [...payload.composite.failedConflictIds];
            compositeConflictMeta = payload.meta;
            compositePresetMetrics = payload.presetMetrics;
            syncMetricOptions(payload.grid.columns);
            clearLoadError();
            if (syncQuery) {
                syncQueryAndStorage({ replace: true });
            }
            void prewarmCompositeSecondaryLayouts(
                client,
                layoutState.layout,
                requestId,
            );
            queueCompositeAllianceScopeWarm(
                client,
                layoutState.layout,
                requestId,
            );
        } catch (error: unknown) {
            if (requestId !== mergeRequestId) return;
            destroyCompositeClient();
            const message = error instanceof Error
                ? error.message
                : "Failed to build composite conflict.";
            const details = Array.isArray((error as { details?: unknown })?.details)
                ? ((error as { details?: string[] }).details as string[])
                : [];
            setLoadError(message, details);
        }
    }

    function handleAllianceChange(): void {
        const value = Number(selectedAllianceIdValue);
        selectedAllianceId = Number.isFinite(value) && value > 0 ? value : null;
        if (selectedAllianceId == null) return;
        void beginCompositeBootstrap(true);
    }

    function resetCompositeView(): void {
        layoutState = createDefaultConflictTableLayoutState();
        selectedLayoutPresetKey = DEFAULT_CONFLICT_TABLE_LAYOUT_PRESET_KEY;
        kpiWidgets = [...DEFAULT_KPI_WIDGETS];
        saveKpiConfig();

        selectedAllianceId = defaultAllianceId ?? allianceOptions[0]?.id ?? selectedAllianceId;
        selectedAllianceIdValue = selectedAllianceId == null ? "" : String(selectedAllianceId);
        compositeGridPageSizePreference = null;
        resetCompositeGridState();
        void beginCompositeBootstrap(true);
    }

    const isResetDirty = () => {
        const currentWidgets = getKpiWidgetSignature(kpiWidgets);
        return (
            !(
                isConflictTableDefaultPresetState(layoutState) &&
                currentWidgets === defaultKpiWidgetSignature
            ) ||
            selectedAllianceId !== defaultAllianceId ||
            compositeGridPageSizePreference != null
        );
    };

    function handleCompositeGridStateChange(
        event: CustomEvent<{ state: GridQueryState }>,
    ): void {
        const result = applyConflictTableGridStateChange({
            layoutState,
            state: event.detail.state,
            pageSizePreference: compositeGridPageSizePreference,
        });

        if (!result.changed) {
            return;
        }

        if (result.layoutChanged) {
            layoutState = result.nextLayoutState;
            selectedLayoutPresetKey = detectConflictTableLayoutPresetKey(layoutState);
        }

        compositeGridPageSizePreference = result.nextPageSizePreference;
        syncQueryAndStorage({ replace: true });
    }

    $: allianceScopeCoalitions = (compositeConflictMeta?.coalitions ?? []).map((coalition) => ({
        name: coalition.name,
        alliance_ids: coalition.alliances.map((alliance) => alliance.id),
        alliance_names: coalition.alliances.map((alliance) => alliance.name),
    }));

    function handleCompositeGridReady(
        event: CustomEvent<{ bootstrap: GridBootstrapResult }>,
    ): void {
        syncMetricOptions(event.detail.bootstrap.columns);
    }

    function handleCompositeGridQueryResult(): void {
        const isFirstUsableTable = !tableReady;
        tableReady = true;
        presetKpiReady = compositePresetMetrics != null;
        updateSecondaryReady();

        if (isFirstUsableTable && !kpiChromeScheduled && !kpiCollapsed) {
            kpiChromeScheduled = true;
            queueMicrotask(() => {
                void ensureKpiProviderLoaded();
            });
        }
    }

    async function resolveSelectionSnapshot(
        rowIds: Array<string | number>,
    ): Promise<void> {
        if (!compositeConflictKpiProvider || rowIds.length === 0) {
            clearSelectionSnapshot();
            return;
        }

        const token = ++latestSelectionToken;
        try {
            const snapshot = await compositeConflictKpiProvider.getSelectionSnapshot(
                layoutState.layout,
                rowIds,
            );
            if (token !== latestSelectionToken) return;
            applySelectionSnapshot(snapshot);
        } catch (error) {
            if (token !== latestSelectionToken) return;
            console.warn("Failed to resolve composite KPI selection snapshot", error);
            clearSelectionSnapshot();
        }
    }

    function handleCompositeGridSelectionChange(
        event: CustomEvent<{ selectedRowIds: Array<string | number> }>,
    ): void {
        const rowIds = event.detail.selectedRowIds;
        selectedCompositeGridRowIds = [...rowIds];
        const nextKey = rowIds.join("|");
        if (nextKey === lastSelectionKey) return;
        lastSelectionKey = nextKey;

        if (rowIds.length === 0) {
            clearSelectionSnapshot();
            return;
        }

        if (!compositeConflictKpiProvider) {
            return;
        }

        void resolveSelectionSnapshot(rowIds);
    }

    onMount(() => {
        kpiCollapsed = localStorage.getItem(compositeKpiCollapseStorageKey()) === "1";
        applySavedQueryParamsIfMissing(
            ["aid", "layout", "sort", "order", "columns", "cc", "stats", "scope", "sc0", "sc1", "kpiw", "grid"],
            ["ids"],
            scopedStorageKey(data.selectedAllianceId),
        );

        const query = getCurrentQueryParams();
        parseLayoutFromQuery(query);
        loadKpiWidgets(data.signature, query);
        compositeGridPageSizePreference = parseGridPageSizeQueryState(
            decodeQueryParamValue("grid", query.get("grid")),
        );

        const session = createCompositeConflictGridSession({
            signature: data.signature,
            conflictIds: data.conflictIds,
            version: String(config.version.conflict_data),
            basePath: base,
        });
        compositeGridSession = session;

        void session
            .resolve()
            .then((resolved) => {
                if (compositeGridSession !== session) return;

                resolvedConflictIds = [...resolved.resolvedConflictIds];
                failedConflictIds = [...resolved.failedConflictIds];

                if (resolved.resolvedConflictIds.length < 2) {
                    setLoadError(
                        "At least two conflicts must load successfully to build a composite conflict.",
                    );
                    return;
                }

                allianceOptions = [...resolved.allianceOptions];
                if (allianceOptions.length === 0) {
                    setLoadError(
                        "No alliance appears across all selected conflicts, so a composite conflict cannot be built.",
                        resolved.noCommonAllianceDetails,
                    );
                    return;
                }

                if (
                    selectedAllianceId == null ||
                    !allianceOptions.some((option) => option.id === selectedAllianceId)
                ) {
                    selectedAllianceId = resolved.defaultAllianceId;
                }
                selectedAllianceIdValue = selectedAllianceId == null ? "" : String(selectedAllianceId);
                defaultAllianceId = selectedAllianceId;

                void beginCompositeBootstrap(true);
            })
            .catch((error) => {
                console.error("Failed to initialize composite merge", error);
                setLoadError("Failed to load selected conflicts for composite merge.");
            })
            .finally(() => {
                if (compositeGridSession === session) {
                    loading = false;
                }
            });
    });

    onDestroy(() => {
        destroyCompositeClient();
        destroyCompositeSession();
    });
</script>

<svelte:head>
    <link rel="preconnect" href={config.data_origin} crossorigin="anonymous" />
    <title>Composite Conflict View</title>
</svelte:head>

<div class="container-fluid p-2 ux-page-body">
    <h1 class="m-0 mb-2 p-2 ux-surface ux-page-title">
        <div class="ux-page-title-stack">
            <Breadcrumbs
                items={[
                    { label: "Home", href: `${base}/` },
                    { label: "Conflicts", href: `${base}/conflicts` },
                    { label: "Composite" },
                ]}
            />
            <span class="ux-page-title-main">Composite Conflicts</span>
        </div>
    </h1>

    {#if loading}
        <Progress />
    {:else}
        <div class="ux-surface p-2 mb-2 d-flex flex-wrap align-items-center gap-2">
            <label class="fw-bold" for="composite-alliance">Friendly alliance:</label>
            <select
                id="composite-alliance"
                class="form-select form-select-sm fw-bold"
                style="width: auto; min-width: 16rem;"
                bind:value={selectedAllianceIdValue}
                on:change={handleAllianceChange}
            >
                {#each allianceOptions as option}
                    <option value={String(option.id)}>{option.name}</option>
                {/each}
            </select>

            <span class="ux-muted ms-2">
                Conflicts loaded: {resolvedConflictIds.length}/{data.conflictIds.length}
            </span>
        </div>

        {#if data.invalidTokens.length > 0}
            <div class="alert alert-warning py-2">
                Ignored invalid conflict IDs: {data.invalidTokens.join(", ")}
            </div>
        {/if}

        {#if data.limited}
            <div class="alert alert-warning py-2">
                Composite selection was limited to the first {data.conflictIds.length} unique conflicts.
            </div>
        {/if}

        {#if failedConflictIds.length > 0}
            <div class="alert alert-warning py-2">
                Some conflicts failed to load and were skipped: {failedConflictIds.join(", ")}
            </div>
        {/if}

        {#if loadError}
            <div class="alert alert-danger py-2">
                <div class="fw-bold">{loadError}</div>
                {#if loadErrorDetails.length > 0}
                    <ul class="mb-0 mt-1">
                        {#each loadErrorDetails as detail}
                            <li>{detail}</li>
                        {/each}
                    </ul>
                {/if}
            </div>
        {:else if compositeGridProvider}
            <ConflictTableShell
                conflictId={null}
                activeTab={layoutTabFromIndex(layoutState.layout)}
                routeKind="composite"
                compositeIds={data.conflictIds}
                {selectedAllianceId}
                capabilities={compositeTabCapabilities}
                preservedQuery={preservedLayoutQuery}
                currentLayout={layoutState.layout}
                statsMode={layoutState.statsMode}
                enableScopedAllianceMode={true}
                onStatsModeChange={handleStatsModeChange}
                {allianceScopeCoalitions}
                scopedAllianceIdsByCoalition={layoutState.scopedIdsByCoalition}
                onScopedAllianceIdsChange={handleScopedAllianceIdsChange}
                onLayoutSelect={handleLayoutSelect}
                layoutPresetKeys={layoutPresetKeys}
                {selectedLayoutPresetKey}
                onLayoutPresetSelect={applyLayoutPresetKey}
                columnPresetManagerComponent={ColumnPresetManager}
                currentColumns={layoutState.columns}
                currentCustomColumns={layoutState.customColumns}
                currentSort={layoutState.sort}
                currentOrder={layoutState.order}
                currentKpis={presetCards.map((card) => card.key)}
                currentKpiConfig={{
                    widgets: kpiWidgets,
                    presetCards,
                    rankingCards,
                    metricCards,
                }}
                columnPresetStorageKey={currentCompositeStorageKey()}
                onColumnPresetLoad={handleColumnPresetLoad}
                onReset={resetCompositeView}
                onSharePrepare={prepareShareLink}
                resetDirty={isResetDirty()}
                gridComponent={DataGrid}
                provider={compositeGridProvider}
                initialState={compositeGridInitialState}
                gridResetKey={`${data.signature}:${layoutState.layout}:${compositeGridResetVersion}`}
                exportBaseFileName={`composite-${data.signature}`}
                exportDatasetKey="composite"
                exportDatasetLabel="Composite conflict"
                exportButtonLabel="Export"
                columnFooterActionLabel="Conditional columns"
                columnFooterActionButtonClass="btn ux-btn ux-btn-danger btn-sm fw-bold"
                emptyMessage="No rows match the current composite layout."
                loadingMessage="Loading composite conflict table..."
                caption="Composite conflict grid"
                onGridReady={handleCompositeGridReady}
                onGridColumnAction={openConflictCustomColumnModal}
                onGridStateChange={handleCompositeGridStateChange}
                onGridSelectionChange={handleCompositeGridSelectionChange}
                onGridQueryResult={handleCompositeGridQueryResult}
            >
                <svelte:fragment slot="toolbar-items">
                    {#if kpiCollapsed}
                        <li>
                            <button class="btn ux-btn btn-sm" on:click={showKpi}>Show KPI</button>
                        </li>
                    {/if}

                    <li class="ms-auto">
                        <button class="btn ux-btn btn-sm" on:click={openKpiBuilderModal}
                            >KPI Builder</button
                        >
                    </li>
                </svelte:fragment>

                <svelte:fragment slot="beforeGrid">
                    <ConflictKpiSection
                        visible={!kpiCollapsed}
                        presetReady={presetKpiReady}
                        {kpiWidgets}
                        {draggingWidgetId}
                        {durationSoFar}
                        warsTracked={compositePresetMetrics?.warsTracked ?? null}
                        totalDamage={compositePresetMetrics?.totalDamage ?? null}
                        damageGap={compositePresetMetrics?.damageGap ?? null}
                        leadingCoalition={compositePresetMetrics?.leadingCoalition ?? null}
                        coalitionSummary={compositePresetMetrics?.coalitionSummary ?? null}
                        offWarsPerNationStats={compositePresetMetrics?.offWarsPerNationStats ?? null}
                        {secondaryReady}
                        {rankingRowsByWidgetId}
                        {metricValuesByWidgetId}
                        {formatKpiNumber}
                        {metricLabel}
                        {widgetScopeLabel}
                        on:toggleCollapse={toggleKpiCollapsed}
                        on:startDrag={(event) => startWidgetDrag(event.detail.id)}
                        on:endDrag={endWidgetDrag}
                        on:dropOn={(event) => dropWidgetOn(event.detail.id)}
                        on:removeWidget={(event) => kpiWidgetActions.removeWidget(event.detail.id)}
                    />

                    {#if mergeWarnings.length > 0}
                        <div class="alert alert-warning py-2 mt-2">
                            <div class="d-flex align-items-center justify-content-between gap-2 flex-wrap">
                                <div class="fw-bold mb-0">Merge warnings detected.</div>
                                <button class="btn btn-warning btn-sm fw-bold" type="button" on:click={openWarningsModal}>
                                    {mergeWarnings.length} warning{mergeWarnings.length === 1 ? "" : "s"}
                                </button>
                            </div>
                        </div>
                    {/if}

                    <div class="alert alert-info py-2 mt-2">
                        Composite graph tabs are disabled until merged graph data is available.
                    </div>

                    {#if mergeDiagnostics}
                        <div class="ux-surface p-2 mb-2">
                            <div class="fw-bold">Composite summary</div>
                            <div class="ux-muted">
                                Friendly alliance: {mergeDiagnostics.selectedAllianceName} ({mergeDiagnostics.selectedAllianceId})
                            </div>
                            <div class="ux-muted">
                                Included conflicts: {mergeDiagnostics.mergedConflictIds.join(", ")}
                            </div>
                        </div>
                    {/if}
                </svelte:fragment>
            </ConflictTableShell>

            {#if conflictCustomColumnModalComponent}
                <svelte:component
                    this={conflictCustomColumnModalComponent}
                    open={showConflictCustomColumnModal}
                    layout={layoutState.layout}
                    existingColumns={layoutState.customColumns}
                    metricOptions={customMetricOptions}
                    validMetricKeys={customMetricKeys}
                    on:close={closeConflictCustomColumnModal}
                    on:save={handleConflictCustomColumnSave}
                    on:delete={handleConflictCustomColumnDelete}
                />
            {/if}

            {#if kpiBuilderModalComponent}
                <svelte:component
                    this={kpiBuilderModalComponent}
                    open={showKpiBuilderModal}
                    title="KPI Builder"
                    widgets={kpiWidgets}
                    presetCardLabels={PRESET_CARD_LABELS}
                    presetCardDescriptions={PRESET_CARD_DESCRIPTIONS}
                    scopeOptions={[
                        { value: "all", label: "All" },
                        { value: "coalition1", label: "Coalition 1" },
                        { value: "coalition2", label: "Coalition 2" },
                        { value: "selection", label: "Selection snapshot" },
                    ]}
                    {metricsOptions}
                    {selectedSnapshotLabel}
                    canAddRanking={hasSelectionForScopeFromState(
                        rankingScopeToAdd,
                        selectedAllianceIdsForKpi,
                        selectedNationIdsForKpi,
                    )}
                    canAddMetric={hasSelectionForScopeFromState(
                        metricScopeToAdd,
                        selectedAllianceIdsForKpi,
                        selectedNationIdsForKpi,
                    )}
                    canAddRankingReason={kpiAddReasonForScopeFromState(
                        rankingScopeToAdd,
                        selectedAllianceIdsForKpi,
                        selectedNationIdsForKpi,
                    )}
                    canAddMetricReason={kpiAddReasonForScopeFromState(
                        metricScopeToAdd,
                        selectedAllianceIdsForKpi,
                        selectedNationIdsForKpi,
                    )}
                    {widgetManagerLabel}
                    {metricLabel}
                    {metricDescription}
                    on:close={closeKpiBuilderModal}
                    on:removeWidget={(event) => kpiWidgetActions.removeWidget(event.detail.id)}
                    on:moveWidget={(event) =>
                        kpiWidgetActions.moveWidget(event.detail.id, event.detail.delta)}
                    on:addPreset={(event) => kpiWidgetActions.addPresetCard(event.detail.key)}
                    on:addRanking={() =>
                        kpiWidgetActions.addRankingCard({
                            entity: rankingEntityToAdd,
                            metric: rankingMetricToAdd,
                            scope: rankingScopeToAdd,
                            limit: rankingLimitToAdd,
                        })}
                    on:addMetric={() =>
                        kpiWidgetActions.addMetricCard({
                            entity: metricEntityToAdd,
                            metric: metricMetricToAdd,
                            scope: metricScopeToAdd,
                            aggregation: metricAggToAdd,
                            normalizeBy: metricNormalizeByToAdd,
                        })}
                    bind:rankingEntityToAdd
                    bind:rankingMetricToAdd
                    bind:rankingScopeToAdd
                    bind:rankingLimitToAdd
                    bind:metricEntityToAdd
                    bind:metricMetricToAdd
                    bind:metricScopeToAdd
                    bind:metricAggToAdd
                    bind:metricNormalizeByToAdd
                />
            {/if}
        {/if}
    {/if}
</div>
