<script lang="ts">
    import { onDestroy, tick } from "svelte";
    import type { ColumnPreset } from "$lib/columnPresets";
    import type { ConflictTab, ConflictTabCapabilities, ConflictRouteKind } from "$lib/conflictTabs";
    import type { ConflictGridStatsMode } from "$lib/conflictGrid/protocol";
    import type { ConflictReturnQuery } from "$lib/conflictReturnQuery";
    import GridLoadingShell from "$lib/grid/GridLoadingShell.svelte";
    import type {
        GridDataProvider,
        GridPageSize,
        GridQueryState,
    } from "$lib/grid/types";
    import { buildStringSelectionItems, firstSelectedString, validateSingleSelection } from "$lib/selectionModalHelpers";
    import type { ConflictCustomColumnConfig } from "$lib/conflictCustomColumns";
    import type { SharedKpiConfig } from "$lib/kpi";
    import AllianceFilterModal from "./AllianceFilterModal.svelte";
    import ConflictRouteTabs from "./ConflictRouteTabs.svelte";
    import ShareResetBar from "./ShareResetBar.svelte";

    type ColumnPresetManagerComponent = typeof import("./ColumnPresetManager.svelte").default;
    type SelectionModalComponent = typeof import("./SelectionModal.svelte").default;
    type DataGridComponent = typeof import("$lib/grid/DataGrid.svelte").default;

    interface $$Slots {
        "toolbar-items": {};
        beforeGrid: {};
    }

    export let conflictId: string | null = null;
    export let compositeIds: string[] | null = null;
    export let selectedAllianceId: number | null = null;
    export let activeTab: ConflictTab = "coalition";
    export let routeKind: ConflictRouteKind | null = null;
    export let currentLayout = 0;
    export let onLayoutSelect: ((layout: number) => void) | null = null;
    export let capabilities: ConflictTabCapabilities = {};
    export let preservedQuery: ConflictReturnQuery | null = null;

    type AllianceScopeCoalition = {
        name?: string;
        alliance_ids: number[];
        alliance_names?: Array<string | null | undefined>;
    };

    export let compactControls = false;
    export let statsMode: ConflictGridStatsMode = "full";
    export let enableScopedAllianceMode = false;
    export let onStatsModeChange:
        | ((mode: ConflictGridStatsMode) => void)
        | null = null;
    export let allianceScopeCoalitions: AllianceScopeCoalition[] = [];
    export let scopedAllianceIdsByCoalition: [number[], number[]] = [[], []];
    export let onScopedAllianceIdsChange:
        | ((coalitionIndex: 0 | 1, ids: number[]) => void)
        | null = null;
    export let scopedModeDescription =
        "Scoped matchup stats change the numbers. The Alliance name filter only changes which rows stay visible.";
    export let layoutPresetKeys: string[] = [];
    export let selectedLayoutPresetKey: string | null = null;
    export let onLayoutPresetSelect: ((key: string) => void) | null = null;
    export let enablePresetOverflowMenu = false;
    export let selectionModalComponent: SelectionModalComponent | null = null;
    export let onRequestLayoutPresetModalHydration: (() => void) | null = null;

    export let columnPresetManagerComponent: ColumnPresetManagerComponent | null = null;
    export let currentColumns: string[] = [];
    export let currentCustomColumns: ConflictCustomColumnConfig[] = [];
    export let currentSort = "";
    export let currentOrder: "asc" | "desc" = "desc";
    export let currentKpis: string[] = [];
    export let currentKpiConfig: SharedKpiConfig | Record<string, unknown> | null = null;
    export let columnPresetStorageKey: string | null = null;
    export let onColumnPresetLoad: ((preset: ColumnPreset) => void) | null = null;

    export let onReset: (() => void) | null = null;
    export let onSharePrepare: (() => void | Promise<void>) | null = null;
    export let resetDirty = false;

    export let gridComponent: DataGridComponent | null = null;
    export let provider: GridDataProvider | null = null;
    export let initialState: Partial<GridQueryState> | null = null;
    export let gridResetKey = "";
    export let exportBaseFileName = "";
    export let exportDatasetKey = "";
    export let exportDatasetLabel = "";
    export let exportButtonLabel = "Export";
    export let columnFooterActionLabel: string | undefined = undefined;
    export let columnFooterActionButtonClass: string | undefined = undefined;
    export let emptyMessage = "No rows match the current view.";
    export let loadingMessage = "Loading table...";
    export let caption = "Conflict grid";
    export let gridPageSizePreference: GridPageSize | null = null;
    export let onGridReady: ((event: CustomEvent<any>) => void) | null = null;
    export let onGridStateChange: ((event: CustomEvent<any>) => void) | null = null;
    export let onGridColumnAction: ((event: CustomEvent<any>) => void) | null = null;
    export let onGridSelectionChange: ((event: CustomEvent<any>) => void) | null = null;
    export let onGridCellAction: ((event: CustomEvent<any>) => void) | null = null;
    export let onGridQueryResult: ((event: CustomEvent<any>) => void) | null = null;
    export let onGridError: ((event: CustomEvent<any>) => void) | null = null;

    let layoutPresetViewportEl: HTMLDivElement | null = null;
    let layoutPresetButtonsEl: HTMLDivElement | null = null;
    let layoutPresetResizeObserver: ResizeObserver | null = null;
    let showPresetOverflowMenu = false;

    function disconnectLayoutPresetObserver(): void {
        layoutPresetResizeObserver?.disconnect();
        layoutPresetResizeObserver = null;
    }

    function updateLayoutPresetMode(): void {
        if (!enablePresetOverflowMenu || !layoutPresetViewportEl || !layoutPresetButtonsEl) {
            showPresetOverflowMenu = false;
            return;
        }

        showPresetOverflowMenu =
            layoutPresetButtonsEl.scrollWidth > layoutPresetViewportEl.clientWidth;
    }

    function connectLayoutPresetObserver(): void {
        disconnectLayoutPresetObserver();
        if (!enablePresetOverflowMenu || typeof ResizeObserver === "undefined") {
            return;
        }
        if (!layoutPresetViewportEl || !layoutPresetButtonsEl) {
            return;
        }

        layoutPresetResizeObserver = new ResizeObserver(() => {
            updateLayoutPresetMode();
        });
        layoutPresetResizeObserver.observe(layoutPresetViewportEl);
        layoutPresetResizeObserver.observe(layoutPresetButtonsEl);
    }

    function handleLayoutPresetModalApply(event: CustomEvent<{ ids: Array<string | number> }>): void {
        const key = firstSelectedString(event.detail.ids);
        if (key) {
            onLayoutPresetSelect?.(key);
        }
    }

    function handleColumnPresetLoad(event: CustomEvent<{ preset: ColumnPreset }>): void {
        onColumnPresetLoad?.(event.detail.preset);
    }

    function handleGridReady(event: CustomEvent<any>): void {
        onGridReady?.(event);
    }

    function handleGridStateChange(event: CustomEvent<any>): void {
        onGridStateChange?.(event);
    }

    function handleGridColumnAction(event: CustomEvent<any>): void {
        onGridColumnAction?.(event);
    }

    function handleGridSelectionChange(event: CustomEvent<any>): void {
        onGridSelectionChange?.(event);
    }

    function handleGridCellAction(event: CustomEvent<any>): void {
        onGridCellAction?.(event);
    }

    function handleGridQueryResult(event: CustomEvent<any>): void {
        onGridQueryResult?.(event);
    }

    function handleGridError(event: CustomEvent<any>): void {
        onGridError?.(event);
    }

    function scopeSelectionSummary(coalitionIndex: 0 | 1): string {
        const selectedIds = scopedAllianceIdsByCoalition[coalitionIndex] ?? [];
        const coalition = allianceScopeCoalitions[coalitionIndex];
        if (!coalition || selectedIds.length === 0) {
            return `Coalition ${coalitionIndex + 1} scope: all alliances`;
        }

        if (selectedIds.length === 1) {
            const selectedId = selectedIds[0];
            const selectedIndex = coalition.alliance_ids.indexOf(selectedId);
            const selectedName = coalition.alliance_names?.[selectedIndex] ?? null;
            return `Coalition ${coalitionIndex + 1} scope: ${selectedName ?? selectedId}`;
        }

        return `Coalition ${coalitionIndex + 1} scope: ${selectedIds.length} alliances`;
    }

    function handleStatsModeClick(nextMode: ConflictGridStatsMode): void {
        onStatsModeChange?.(nextMode);
    }

    function handleScopeCommit(
        coalitionIndex: 0 | 1,
        event: CustomEvent<{ ids: number[] }>,
    ): void {
        onScopedAllianceIdsChange?.(coalitionIndex, event.detail.ids);
    }

    $: if (enablePresetOverflowMenu && layoutPresetViewportEl && layoutPresetButtonsEl) {
        void tick().then(() => {
            connectLayoutPresetObserver();
            updateLayoutPresetMode();
        });
    } else if (!enablePresetOverflowMenu) {
        disconnectLayoutPresetObserver();
        showPresetOverflowMenu = false;
    }

    $: if (showPresetOverflowMenu && enablePresetOverflowMenu && !selectionModalComponent) {
        onRequestLayoutPresetModalHydration?.();
    }

    onDestroy(() => {
        disconnectLayoutPresetObserver();
    });
</script>

<ConflictRouteTabs
    {conflictId}
    {compositeIds}
    {selectedAllianceId}
    active={activeTab}
    mode="layout-picker"
    {routeKind}
    currentLayout={currentLayout}
    {capabilities}
    {preservedQuery}
    onLayoutSelect={onLayoutSelect}
/>

<ul
    class={`layout-picker-bar ux-floating-controls nav nav-pills m-0 p-2 ux-surface mb-3 d-flex flex-wrap gap-1 ${compactControls ? "ux-compact-controls" : ""}`}
>
    <li class="layout-preset-slot d-flex align-items-center gap-2 me-1">
        <span>Layout Picker:</span>
        <div class="layout-preset-viewport" bind:this={layoutPresetViewportEl}>
            <div
                class="layout-preset-buttons"
                class:layout-preset-buttons-hidden={showPresetOverflowMenu}
                bind:this={layoutPresetButtonsEl}
            >
                {#each layoutPresetKeys as key}
                    <button
                        class="btn btn-sm ux-layout-preset-button"
                        class:is-active={selectedLayoutPresetKey === key}
                        on:click={() => onLayoutPresetSelect?.(key)}>{key}</button
                    >
                {/each}
            </div>
            {#if showPresetOverflowMenu}
                {#if selectionModalComponent}
                    <svelte:component
                        this={selectionModalComponent}
                        title="Choose Layout Preset"
                        description="Pick a preset column layout for the current conflict table."
                        items={buildStringSelectionItems(layoutPresetKeys)}
                        selectedIds={selectedLayoutPresetKey ? [selectedLayoutPresetKey] : []}
                        applyLabel="Use preset"
                        singleSelect={true}
                        searchPlaceholder="Search presets..."
                        buttonClass="btn btn-sm ux-layout-preset-button layout-preset-more"
                        buttonLabel="More presets"
                        size="sm"
                        on:apply={handleLayoutPresetModalApply}
                        validateSelection={(ids) => validateSingleSelection(ids, "layout preset")}
                    />
                {:else}
                    <button
                        class="btn btn-sm ux-layout-preset-button layout-preset-more"
                        type="button"
                        disabled
                    >
                        Loading presets...
                    </button>
                {/if}
            {/if}
        </div>
    </li>

    <li>
        {#if columnPresetManagerComponent}
            <svelte:component
                this={columnPresetManagerComponent}
                currentColumns={currentColumns}
                currentCustomColumns={currentCustomColumns}
                currentSort={currentSort}
                currentOrder={currentOrder}
                currentKpis={currentKpis}
                currentKpiConfig={currentKpiConfig}
                storageKey={columnPresetStorageKey}
                on:load={handleColumnPresetLoad}
            />
        {:else}
            <button class="btn ux-btn btn-sm" type="button" disabled>
                Loading layouts...
            </button>
        {/if}
    </li>

    <slot name="toolbar-items" />

    <li class="d-flex flex-wrap gap-1 justify-content-end">
        <ShareResetBar
            {onReset}
            onSharePrepare={onSharePrepare}
            {resetDirty}
        />
    </li>
</ul>

{#if enableScopedAllianceMode && currentLayout === 1}
    <div class="ux-conflict-scope-shell ux-surface p-2 mb-2">
        <div class="d-flex align-items-center justify-content-between gap-2 flex-wrap mb-2">
            <div class="fw-bold">Alliance stats mode</div>
            <div class="btn-group btn-group-sm" role="group" aria-label="Alliance stats mode">
                <button
                    class="btn ux-layout-preset-button"
                    class:is-active={statsMode === "full"}
                    type="button"
                    on:click={() => handleStatsModeClick("full")}>Full conflict stats</button
                >
                <button
                    class="btn ux-layout-preset-button"
                    class:is-active={statsMode === "scoped"}
                    type="button"
                    on:click={() => handleStatsModeClick("scoped")}>Scoped matchup stats</button
                >
            </div>
        </div>

        {#if statsMode === "scoped"}
            <p class="ux-muted mb-2">{scopedModeDescription}</p>
            <div class="d-flex gap-2 flex-wrap">
                <AllianceFilterModal
                    title="Coalition 1 scope"
                    description="Choose the Coalition 1 alliances included in scoped matchup stats. Leaving this empty keeps all Coalition 1 alliances in scope."
                    coalitions={allianceScopeCoalitions}
                    selectedIds={scopedAllianceIdsByCoalition[0]}
                    mode="coalition-scoped"
                    coalitionIndex={0}
                    validationMode="none"
                    buttonLabel={scopeSelectionSummary(0)}
                    size="sm"
                    on:commit={(event) => handleScopeCommit(0, event)}
                />
                <AllianceFilterModal
                    title="Coalition 2 scope"
                    description="Choose the Coalition 2 alliances included in scoped matchup stats. Leaving this empty keeps all Coalition 2 alliances in scope."
                    coalitions={allianceScopeCoalitions}
                    selectedIds={scopedAllianceIdsByCoalition[1]}
                    mode="coalition-scoped"
                    coalitionIndex={1}
                    validationMode="none"
                    buttonLabel={scopeSelectionSummary(1)}
                    size="sm"
                    on:commit={(event) => handleScopeCommit(1, event)}
                />
            </div>
        {/if}
    </div>
{/if}

<slot name="beforeGrid" />

{#if provider}
    {#if gridComponent}
        <svelte:component
            this={gridComponent}
            {provider}
            {initialState}
            resetKey={gridResetKey}
            {exportBaseFileName}
            {exportDatasetKey}
            {exportDatasetLabel}
            {exportButtonLabel}
            {columnFooterActionLabel}
            {columnFooterActionButtonClass}
            {emptyMessage}
            {loadingMessage}
            {caption}
            on:ready={handleGridReady}
            on:stateChange={handleGridStateChange}
            on:columnAction={handleGridColumnAction}
            on:selectionChange={handleGridSelectionChange}
            on:cellAction={handleGridCellAction}
            on:queryResult={handleGridQueryResult}
            on:error={handleGridError}
        />
    {:else}
        <GridLoadingShell
            {loadingMessage}
            {caption}
            pageSize={gridPageSizePreference}
        />
    {/if}
{/if}

<style>
    .layout-preset-slot {
        min-width: 0;
        flex: 1 1 640px;
    }

    .layout-preset-viewport {
        min-width: 0;
        flex: 1 1 auto;
        overflow: hidden;
        position: relative;
    }

    .layout-preset-buttons {
        display: inline-flex;
        flex-wrap: nowrap;
        gap: 0.25rem;
        white-space: nowrap;
    }

    .layout-preset-buttons-hidden {
        visibility: hidden;
        pointer-events: none;
    }

    :global(.layout-preset-more) {
        position: absolute;
        top: 0;
        left: 0;
    }

    @media (max-width: 991.98px) {
        .layout-preset-slot {
            flex: 1 1 100%;
        }
    }

    .ux-conflict-scope-shell {
        display: block;
    }
</style>