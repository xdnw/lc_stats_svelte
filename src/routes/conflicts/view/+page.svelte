<script lang="ts">
    import "../../../styles/conflict-shell.css";
    import { browser } from "$app/environment";
    import { base } from "$app/paths";
    import { page } from "$app/stores";
    import { onDestroy, onMount } from "svelte";
    import Breadcrumbs from "../../../components/Breadcrumbs.svelte";
    import ColumnPresetManager from "../../../components/ColumnPresetManager.svelte";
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
    import { createConflictGridProvider } from "$lib/conflictGrid/conflictGridProvider";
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
    import type {
        GridBootstrapResult,
        GridPageSize,
        GridQueryState,
    } from "$lib/grid/types";
    import { yieldToMain } from "$lib/misc";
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

    type ConflictCustomColumnModalComponent =
        typeof import("../../../components/ConflictCustomColumnModal.svelte").default;
    type ConflictCustomColumnAuthoringModule =
        typeof import("$lib/conflictCustomColumnAuthoring");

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
    let compositeGridProvider = null;
    let compositeGridPageSizePreference: GridPageSize | null = null;
    let compositeGridInitialState: Partial<GridQueryState> | null = null;
    let compositeGridResetVersion = 0;
    let mergeDiagnostics: CompositeMergeDiagnostics | null = null;
    let mergeRequestId = 0;
    let customMetricSourceColumns: Array<{ key: string; title: string }> = [];
    let customMetricOptions: ConflictCustomMetricOption[] = [];
    let customMetricKeys: string[] = [];
    let conflictCustomColumnModalComponent: ConflictCustomColumnModalComponent | null = null;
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
    let conflictCustomColumnModalLoadPromise: Promise<void> | null = null;
    let conflictCustomColumnAuthoringLoadPromise: Promise<void> | null = null;

    let layoutState = createDefaultConflictTableLayoutState();
    let selectedLayoutPresetKey: string | null = DEFAULT_CONFLICT_TABLE_LAYOUT_PRESET_KEY;
    let lastParsedUrlSearch = "";

    $: compositeTabCapabilities = {
        aava: mergeDiagnostics ? mergeDiagnostics.aavaCapable : true,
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
                  getViewConfig: () =>
                      buildConflictTableViewConfig({
                          layoutState,
                          customColumnsForGrid: getConflictTableCustomColumnsForGrid(layoutState),
                      }),
              });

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
    }>): void {
        customMetricSourceColumns = columns.map(({ key, title }) => ({ key, title }));
        syncConflictCustomMetricOptions();
    }

    function resetCompositeGridState(): void {
        compositeGridInitialState = buildCompositeGridInitialState();
        compositeGridResetVersion += 1;
    }

    function parseLayoutFromQuery(query: URLSearchParams): void {
        layoutState = parseConflictTableRouteState(query);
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
        };
    }

    function currentCompositeStorageKey(): string | null {
        if (!browser) return null;
        return scopedStorageKey(selectedAllianceId);
    }

    function syncQueryAndStorage(replace = true): void {
        const ids = encodeCompositeSelectionIds(data.conflictIds);
        const serializedLayout = serializeConflictLayoutQuery(layoutState);
        setQueryParams(
            {
                ids,
                aid: selectedAllianceId,
                grid: serializeGridPageSizeQueryState(compositeGridPageSizePreference),
                ...serializedLayout,
            },
            {
                replace,
                defaults: queryDefaults(),
            },
        );
        saveCurrentQueryParams(scopedStorageKey(selectedAllianceId));
    }

    function handleLayoutSelect(layout: number): void {
        layoutState = applyConflictTableLayoutSelection(layoutState, layout);
        resetCompositeGridState();
        syncQueryAndStorage(true);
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
        syncQueryAndStorage(true);
    }

    function handleColumnPresetLoad(preset: ColumnPreset): void {
        const { changed, nextState } = applyConflictTableColumnPreset({
            layoutState,
            preset,
        });

        layoutState = nextState;
        selectedLayoutPresetKey = detectConflictTableLayoutPresetKey(layoutState);
        resetCompositeGridState();

        if (changed) {
            syncQueryAndStorage(true);
        }
    }

    function prepareShareLink(): void {
        syncQueryAndStorage(true);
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
        syncQueryAndStorage(true);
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
        syncQueryAndStorage(true);
    }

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

    function destroyCompositeClient(): void {
        compositeGridClient?.destroy();
        compositeGridClient = null;
    }

    function destroyCompositeSession(): void {
        compositeGridSession?.destroy();
        compositeGridSession = null;
    }

    async function beginCompositeBootstrap(syncQuery = true): Promise<void> {
        destroyCompositeClient();
        mergeDiagnostics = null;
        mergeWarnings = [];
        clearLoadError();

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
            clearLoadError();
            if (syncQuery) {
                syncQueryAndStorage(true);
            }
            void prewarmCompositeSecondaryLayouts(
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

        selectedAllianceId = defaultAllianceId ?? allianceOptions[0]?.id ?? selectedAllianceId;
        selectedAllianceIdValue = selectedAllianceId == null ? "" : String(selectedAllianceId);
        compositeGridPageSizePreference = null;
        resetCompositeGridState();
        void beginCompositeBootstrap(true);
    }

    const isResetDirty = () => {
        return (
            !isConflictTableDefaultPresetState(layoutState) ||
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
        syncQueryAndStorage(true);
    }

    function handleCompositeGridReady(
        event: CustomEvent<{ bootstrap: GridBootstrapResult }>,
    ): void {
        syncMetricOptions(event.detail.bootstrap.columns);
    }

    onMount(() => {
        applySavedQueryParamsIfMissing(
            ["aid", "layout", "sort", "order", "columns", "cc", "grid"],
            ["ids"],
            scopedStorageKey(data.selectedAllianceId),
        );

        const query = getCurrentQueryParams();
        parseLayoutFromQuery(query);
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
                onLayoutSelect={handleLayoutSelect}
                layoutPresetKeys={layoutPresetKeys}
                {selectedLayoutPresetKey}
                onLayoutPresetSelect={applyLayoutPresetKey}
                columnPresetManagerComponent={ColumnPresetManager}
                currentColumns={layoutState.columns}
                currentCustomColumns={layoutState.customColumns}
                currentSort={layoutState.sort}
                currentOrder={layoutState.order}
                currentKpis={[]}
                currentKpiConfig={null}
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
            >
                <svelte:fragment slot="beforeGrid">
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

                    {#if mergeDiagnostics && !mergeDiagnostics.aavaCapable}
                        <div class="alert alert-warning py-2 mt-2">
                            AA vs AA is disabled: {mergeDiagnostics.aavaIncompatibilities.join(" ")}
                        </div>
                    {/if}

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
        {/if}
    {/if}
</div>
