import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  type OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import {
  API_URL,
  GlobalActionService,
  MemoryCacheAdapter,
  type PraxisAnalyticalDrawerHydrationInput,
  type PraxisAnalyticalDrawerSchema,
  type PraxisAnalyticalDrawerTab,
  PraxisRuntimeDiscoveryService,
  ResourceDiscoveryService,
  type ResourceSurfaceCatalogItem,
  ResourceSurfaceOpenAdapterService,
  SchemaMetadataClient,
  type SurfaceOpenPayload,
  hydrateAnalyticalDrawerSchemaFromMetadata,
  resolvePraxisSchemasFilteredUrl,
} from '@praxisui/core';
import { PraxisTable } from '@praxisui/table';
import { firstValueFrom } from 'rxjs';
import { CustomizationModeService } from '../customization-mode.service';
import {
  QUICKSTART_RESOURCE_PATH,
  TABLE_CONFIG,
  TABLE_ACTIONS_SNIPPET,
  TABLE_DYNAMIC_FILTERS_CONFIG,
  EMPLOYEE_MISSIONS_SURFACE_PAYLOAD,
  EMPLOYEE_PAYROLL_SURFACE_PAYLOAD,
  TABLE_FILTERS_SNIPPET,
  TABLE_RELATED_SURFACES_CONFIG,
  TABLE_SNIPPET,
} from '../quickstart-content';
import { PRAXIS_API_BASE_URL } from '../quickstart-platform-config';

type RelatedSurfaceRowActionEvent = {
  action?: string;
  row?: Record<string, unknown>;
};

type RelatedSurfaceRowActionHandler = (row: Record<string, unknown>) => void;

@Component({
  selector: 'app-table-example-page',
  standalone: true,
  imports: [CommonModule, RouterLink, MatIconModule, PraxisTable],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="example-page">
      <a class="back-link" routerLink="/">Back to home</a>

      <header class="page-header">
        <div>
          <p class="eyebrow">Praxis Table</p>
          <h1>Metadata-driven table with a remote contract</h1>
        </div>
        <mat-icon>table_chart</mat-icon>
      </header>

      <div class="page-grid">
        <article class="panel panel--snippet">
          <h2>Configured snippet</h2>
          <pre><code>{{ snippet }}</code></pre>
        </article>

        <article class="panel example-stage" data-testid="table-runtime-metadata-stage">
          <div class="stage-header">
            <div>
              <p class="stage-step">Runtime Grounding</p>
              <h2>Runtime discovery &amp; analytical drawer hydration</h2>
            </div>
            <div class="stage-actions">
              <button
                type="button"
                class="meta-action-btn"
                data-testid="refresh-runtime-discovery-btn"
                (click)="refreshRuntimeDiscovery()"
              >
                Refresh discovery
              </button>
              <button
                type="button"
                class="meta-action-btn"
                data-testid="refresh-drawer-hydration-btn"
                (click)="loadHydratedAnalyticalDrawerPreview()"
              >
                Refresh drawer schema
              </button>
            </div>
          </div>

          <div class="metadata-cards-grid">
            <section class="meta-card" data-testid="table-runtime-discovery-panel">
              <div class="meta-card__header">
                <h3>Runtime Discovery</h3>
                <span class="status-pill" [attr.data-status]="discoveryStatus()">
                  {{ discoveryStatus() }}
                </span>
              </div>
              <dl class="meta-kv">
                <div>
                  <dt>Resources</dt>
                  <dd data-testid="discovery-resources-count">{{ discoveryResourcesCount() }}</dd>
                </div>
                <div>
                  <dt>Standalone rule sets</dt>
                  <dd data-testid="discovery-rulesets-count">{{ discoveryRuleSetsCount() }}</dd>
                </div>
                <div>
                  <dt>Inspector targets</dt>
                  <dd data-testid="discovery-targets-count">{{ discoveryTargetsCount() }}</dd>
                </div>
                @if (discoveryDigest()) {
                  <div>
                    <dt>Catalog digest</dt>
                    <dd data-testid="discovery-digest">{{ discoveryDigest() }}</dd>
                  </div>
                }
              </dl>
              @if (discoveredResource(); as resource) {
                <p class="meta-detail" data-testid="discovery-matched-resource">
                  Matched <strong>{{ resource.resourceKey }}</strong> ({{ resource.title }}):
                  {{ resource.surfaces.length }} surfaces · {{ resource.actions.length }} actions ·
                  {{ resource.ruleSetBindings.length }} rule bindings
                </p>
              } @else if (discoveryLastError()) {
                <p class="meta-detail meta-detail--muted" data-testid="discovery-error">
                  Discovery state: {{ discoveryLastError() }}
                </p>
              } @else {
                <p class="meta-detail meta-detail--muted">
                  Consumes <code>/api/praxis/runtime/discovery</code> with ETag/304 and fail-closed access handling.
                </p>
              }
            </section>

            <section class="meta-card" data-testid="table-hydrated-drawer-preview">
              <div class="meta-card__header">
                <h3>Hydrated Analytical Drawer</h3>
                <span
                  class="status-pill"
                  [attr.data-status]="hydratedDrawerLoading() ? 'loading' : hydratedDrawerError() ? 'degraded' : hydratedDrawerSchema() ? 'ready' : 'idle'"
                >
                  {{ hydratedDrawerLoading() ? 'loading' : hydratedDrawerError() ? 'unavailable' : hydratedDrawerSchema() ? 'hydrated' : 'idle' }}
                </span>
              </div>
              @if (hydratedDrawerSchema(); as drawerSchema) {
                <div class="drawer-summary" data-testid="hydrated-drawer-summary">
                  <p class="meta-detail">
                    <strong>{{ drawerSchema.classificationPill || 'Analytical Dossier' }}</strong>
                    @if (drawerSchema.titleExpr) {
                      · Title expr: <code>{{ drawerSchema.titleExpr }}</code>
                    }
                    @if (drawerSchema.subtitleExpr) {
                      · Subtitle expr: <code>{{ drawerSchema.subtitleExpr }}</code>
                    }
                  </p>
                  @if (hydratedDrawerCalcMemoryTitle(); as calcTitle) {
                    <p class="meta-detail" data-testid="hydrated-drawer-calc-memory">
                      Calculation memory: <strong>{{ calcTitle }}</strong>
                    </p>
                  }
                  <ul class="drawer-tabs-list" data-testid="hydrated-drawer-tabs">
                    @for (tab of hydratedDrawerTabs(); track tab.id) {
                      <li class="drawer-tab-chip" data-testid="hydrated-drawer-tab">
                        <span class="drawer-tab-chip__label">{{ tab.label }}</span>
                        <span class="drawer-tab-chip__meta">{{ describeDrawerTabContent(tab) }}</span>
                      </li>
                    }
                  </ul>
                </div>
              } @else if (hydratedDrawerError()) {
                <p class="meta-detail meta-detail--muted" data-testid="hydrated-drawer-error">
                  {{ hydratedDrawerError() }}
                </p>
              } @else {
                <p class="meta-detail meta-detail--muted">
                  Hydrates <code>PraxisAnalyticalDrawerSchema</code> directly from <code>/schemas/filtered</code>.
                </p>
              }
            </section>
          </div>
        </article>

        <article class="panel example-stage">
          <div class="stage-header">
            <div>
              <p class="stage-step">Baseline</p>
              <h2>Live example</h2>
            </div>
          </div>
          <p class="stage-copy">
            A small host config selects the core business columns, avatar renderer, date formatting, and
            server-side table behavior while the rows still come from the published resource.
          </p>
          <div class="runtime-panel runtime-panel--wide">
            <div class="runtime-shell runtime-shell--table runtime-shell--table-compact">
                <praxis-table
                  tableId="quickstart-table"
                  [resourcePath]="resourcePath"
                  [config]="tableConfig"
                  [enableCustomization]="customizationEnabled()"
                />
            </div>
          </div>
        </article>

        <article class="panel example-stage">
          <div class="stage-header">
            <div>
              <p class="stage-step">Evolution 1</p>
              <h2>Dynamic filters</h2>
            </div>
          </div>
          <p class="stage-copy">
            The table keeps the same resource contract and promotes dynamic filter UI from the
            backend metadata instead of hardcoding a local search form.
          </p>
          <pre><code>{{ filtersSnippet }}</code></pre>
          <div class="runtime-panel runtime-panel--wide">
            <div class="runtime-shell runtime-shell--table">
              <praxis-table
                tableId="quickstart-table-workforce-filters"
                [resourcePath]="resourcePath"
                [config]="tableFiltersConfig"
                [enableCustomization]="customizationEnabled()"
              />
            </div>
          </div>
        </article>

        <article class="panel example-stage">
          <div class="stage-header">
            <div>
              <p class="stage-step">Evolution 2</p>
              <h2>Related surfaces and row actions</h2>
            </div>
          </div>
          <p class="stage-copy">
            Row actions discover backend-published surfaces from the selected row. The backend owns
            the operation and schema; the host only selects the presentation widget for each surface.
          </p>
          <pre><code>{{ actionsSnippet }}</code></pre>
          <div class="runtime-panel runtime-panel--wide">
            <div class="runtime-shell runtime-shell--table">
              <praxis-table
                tableId="quickstart-table-surfaces-icons"
                componentInstanceId="quickstart-table-surfaces-icons"
                [resourcePath]="resourcePath"
                [config]="tableActionsConfig"
                [enableCustomization]="customizationEnabled()"
                (rowAction)="onRelatedSurfaceRowAction($event)"
              />
            </div>
          </div>
        </article>
      </div>
    </section>
  `,
  styles: [`
    .example-page { display:grid; gap:20px; min-width:0; }
    .back-link { color:var(--qs-example-link); text-decoration:underline; width:max-content; }
    .eyebrow { margin:0 0 8px; color:var(--qs-example-eyebrow); text-transform:uppercase; letter-spacing:.08em; font-size:.85rem; }
    .page-header { display:flex; justify-content:space-between; gap:18px; align-items:flex-start; }
    .page-header h1, .panel h2 { margin:0; }
    .page-header h1, .panel h2 { font-family:var(--font-display); color:var(--qs-example-title); }
    .page-grid { display:grid; gap:20px; min-width:0; }
    .panel { border:1px solid var(--qs-example-panel-border); padding:18px; background:var(--qs-example-panel-bg); box-shadow:var(--qs-example-panel-shadow); min-width:0; overflow:hidden; }
    .panel--snippet { width:100%; }
    .example-stage { display:grid; gap:14px; }
    .stage-header { display:flex; align-items:flex-start; justify-content:space-between; gap:16px; }
    .stage-actions { display:flex; flex-wrap:wrap; gap:8px; }
    .meta-action-btn { border:1px solid var(--qs-example-panel-border); background:transparent; color:var(--qs-example-title); padding:6px 12px; border-radius:6px; cursor:pointer; font-size:.82rem; font-weight:600; }
    .metadata-cards-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:14px; }
    .meta-card { border:1px dashed var(--qs-example-divider); border-radius:8px; padding:14px; display:grid; gap:10px; align-content:start; }
    .meta-card__header { display:flex; align-items:center; justify-content:space-between; gap:12px; }
    .meta-card__header h3 { margin:0; font-size:1rem; color:var(--qs-example-title); }
    .status-pill { font-size:.75rem; font-weight:700; text-transform:uppercase; padding:2px 8px; border-radius:999px; border:1px solid var(--qs-example-panel-border); }
    .meta-kv { display:grid; grid-template-columns:repeat(auto-fit, minmax(110px, 1fr)); gap:8px; margin:0; }
    .meta-kv dt { font-size:.75rem; color:var(--qs-example-muted); }
    .meta-kv dd { margin:2px 0 0; font-weight:700; color:var(--qs-example-title); }
    .meta-detail { margin:0; font-size:.88rem; color:var(--qs-example-title); line-height:1.45; }
    .meta-detail--muted { color:var(--qs-example-muted); }
    .drawer-summary { display:grid; gap:8px; }
    .drawer-tabs-list { list-style:none; margin:0; padding:0; display:flex; flex-wrap:wrap; gap:8px; }
    .drawer-tab-chip { border:1px solid var(--qs-example-panel-border); border-radius:6px; padding:6px 10px; display:grid; gap:2px; font-size:.82rem; }
    .drawer-tab-chip__label { font-weight:600; color:var(--qs-example-title); }
    .drawer-tab-chip__meta { font-size:.75rem; color:var(--qs-example-muted); }
    .stage-step { margin:0 0 4px; color:var(--qs-example-eyebrow); text-transform:uppercase; letter-spacing:.08em; font-size:.78rem; font-weight:700; }
    .stage-copy { margin:0; color:var(--qs-example-muted); max-width:820px; line-height:1.55; }
    pre { margin:12px 0 0; padding:16px; overflow:auto; background:var(--qs-example-code-bg); color:var(--qs-example-code-text); }
    .runtime-panel { margin-top:12px; max-width:100%; overflow:hidden; }
    .runtime-panel--wide { border-top:1px dashed var(--qs-example-divider); padding-top:14px; }
    .runtime-shell { width:100%; min-width:0; }
    .runtime-shell--table,
    .runtime-shell--table-compact { min-width:0; }
    .runtime-shell > praxis-table { display:block; }
    @media (max-width: 720px) {
      .stage-header { display:grid; }
      .runtime-shell--table,
      .runtime-shell--table-compact { min-width:0; }
    }
  `],
})
export class TableExamplePageComponent implements OnInit {
  private readonly customizationMode = inject(CustomizationModeService);
  private readonly globalActions = inject(GlobalActionService);
  private readonly discovery = inject(ResourceDiscoveryService);
  private readonly runtimeDiscovery = inject(PraxisRuntimeDiscoveryService);
  private readonly schemaMetadataClient =
    inject(SchemaMetadataClient, { optional: true }) ??
    new SchemaMetadataClient(new MemoryCacheAdapter());
  private readonly apiUrl = inject(API_URL, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
  private readonly surfaceAdapter = inject(ResourceSurfaceOpenAdapterService);
  private schemaAbortController: AbortController | null = null;
  private readonly relatedSurfaceRowActionHandlers: Record<string, RelatedSurfaceRowActionHandler> = {
    'hero-profile': (row) => this.openHeroProfileSurface(row),
    'payroll-history': (row) => this.openPayrollHistorySurface(row),
    'mission-participations': (row) => this.openMissionParticipationsSurface(row),
  };

  protected readonly snippet = TABLE_SNIPPET;
  protected readonly filtersSnippet = TABLE_FILTERS_SNIPPET;
  protected readonly actionsSnippet = TABLE_ACTIONS_SNIPPET;
  protected readonly resourcePath = QUICKSTART_RESOURCE_PATH;
  protected readonly tableConfig = TABLE_CONFIG;
  protected readonly tableFiltersConfig = TABLE_DYNAMIC_FILTERS_CONFIG;
  protected readonly tableActionsConfig = TABLE_RELATED_SURFACES_CONFIG;
  protected readonly customizationEnabled = this.customizationMode.customizationEnabled;

  protected readonly discoveryDigest = this.runtimeDiscovery.catalogDigest;
  protected readonly discoveryLastError = this.runtimeDiscovery.lastError;
  protected readonly discoveryResourcesCount = computed(
    () => this.runtimeDiscovery.resources().length,
  );
  protected readonly discoveryRuleSetsCount = computed(
    () => this.runtimeDiscovery.standaloneRuleSets().length,
  );
  protected readonly discoveryTargetsCount = computed(
    () => this.runtimeDiscovery.decisionInspectorTargets().length,
  );
  protected readonly discoveredResource = computed(
    () => this.runtimeDiscovery.findResourceByPath(this.resourcePath) ?? null,
  );
  protected readonly discoveryStatus = computed<'loading' | 'degraded' | 'ready' | 'idle'>(() => {
    if (this.runtimeDiscovery.loading()) {
      return 'loading';
    }
    if (this.runtimeDiscovery.degraded()) {
      return 'degraded';
    }
    if (this.runtimeDiscovery.catalog() !== null) {
      return 'ready';
    }
    return 'idle';
  });

  protected readonly hydratedDrawerLoading = signal<boolean>(false);
  protected readonly hydratedDrawerError = signal<string | null>(null);
  protected readonly hydratedDrawerSchema = signal<PraxisAnalyticalDrawerSchema | null>(null);
  protected readonly hydratedDrawerTabs = computed(
    () => this.hydratedDrawerSchema()?.tabs ?? [],
  );
  protected readonly hydratedDrawerCalcMemoryTitle = computed(() => {
    const calcMemory = this.hydratedDrawerSchema()?.calculationMemory;
    if (
      calcMemory &&
      !Array.isArray(calcMemory) &&
      typeof calcMemory === 'object' &&
      typeof calcMemory.title === 'string'
    ) {
      return calcMemory.title;
    }
    return null;
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.schemaAbortController?.abort();
      this.schemaAbortController = null;
    });
  }

  ngOnInit(): void {
    void this.runtimeDiscovery.ensureLoaded();
    void this.loadHydratedAnalyticalDrawerPreview();
  }

  protected refreshRuntimeDiscovery(): void {
    void this.runtimeDiscovery.load({ forceRefresh: true });
  }

  protected async loadHydratedAnalyticalDrawerPreview(): Promise<void> {
    this.schemaAbortController?.abort();
    const controller = new AbortController();
    this.schemaAbortController = controller;
    this.hydratedDrawerLoading.set(true);
    this.hydratedDrawerError.set(null);

    try {
      const baseUrl = this.apiUrl?.['default']?.baseUrl || PRAXIS_API_BASE_URL;
      const resolved = resolvePraxisSchemasFilteredUrl(baseUrl, this.resourcePath, {
        suffix: 'filter',
        operation: 'post',
        schemaType: 'response',
      });
      const entry = await this.schemaMetadataClient.getSchema({
        baseUrl: resolved.schemasBaseUrl,
        path: resolved.schemaPathParam,
        operation: 'post',
        schemaType: 'response',
        includeInternalSchemas: false,
        signal: controller.signal,
      });
      if (controller.signal.aborted) {
        return;
      }
      const hydrated = hydrateAnalyticalDrawerSchemaFromMetadata(
        (entry?.schema ?? null) as PraxisAnalyticalDrawerHydrationInput | null,
      );
      this.hydratedDrawerSchema.set(hydrated);
    } catch (error) {
      if ((error as { name?: string } | null)?.name === 'AbortError' || controller.signal.aborted) {
        return;
      }
      this.hydratedDrawerSchema.set(null);
      this.hydratedDrawerError.set(
        error instanceof Error && error.message
          ? error.message
          : 'Unable to hydrate analytical drawer schema from metadata.',
      );
    } finally {
      if (this.schemaAbortController === controller) {
        this.hydratedDrawerLoading.set(false);
      }
    }
  }

  protected describeDrawerTabContent(tab: PraxisAnalyticalDrawerTab): string {
    const content = tab.content;
    if (Array.isArray(content)) {
      return `${content.length} fields`;
    }
    if (
      content &&
      typeof content === 'object' &&
      'type' in content &&
      content.type === 'cardGrid' &&
      'cards' in content &&
      Array.isArray(content.cards)
    ) {
      return `${content.cards.length} summary cards`;
    }
    return tab.id;
  }

  protected onRelatedSurfaceRowAction(event: RelatedSurfaceRowActionEvent): void {
    const handler = event.action ? this.relatedSurfaceRowActionHandlers[event.action] : undefined;
    if (!handler || !event.row) {
      return;
    }

    handler(event.row);
  }

  private openHeroProfileSurface(row: Record<string, unknown>): void {
    void this.openCanonicalBackendSurface({
      row,
      resourcePath: QUICKSTART_RESOURCE_PATH,
      surfaceId: 'hero-profile',
      title: `Perfil 360 de ${row['nomeCompleto'] || 'funcionario'}`,
      subtitle: 'Backend READ_PROJECTION opened through the canonical Praxis surface bridge.',
      icon: 'person',
      size: { width: '760px', maxWidth: 'calc(100vw - 32px)', maxHeight: 'calc(100vh - 48px)' },
    });
  }

  private openPayrollHistorySurface(row: Record<string, unknown>): void {
    void this.openCanonicalBackendSurface({
      row,
      resourcePath: QUICKSTART_RESOURCE_PATH,
      surfaceId: 'payroll-history',
      title: `Folha de ${row['nomeCompleto'] || 'funcionario'}`,
      subtitle: 'Backend READ_PROJECTION rendered with a host-selected Praxis Chart.',
      icon: 'payments',
      payload: EMPLOYEE_PAYROLL_SURFACE_PAYLOAD,
    });
  }

  private openMissionParticipationsSurface(row: Record<string, unknown>): void {
    void this.openCanonicalBackendSurface({
      row,
      resourcePath: QUICKSTART_RESOURCE_PATH,
      surfaceId: 'mission-participations',
      title: `Missoes de ${row['nomeCompleto'] || 'funcionario'}`,
      subtitle: 'Backend READ_PROJECTION rendered as a related Praxis Table.',
      icon: 'flag',
      size: { width: '960px', maxWidth: 'calc(100vw - 32px)', maxHeight: 'calc(100vh - 48px)' },
      payload: EMPLOYEE_MISSIONS_SURFACE_PAYLOAD,
    });
  }

  private async openCanonicalBackendSurface(options: {
    row: Record<string, unknown>;
    resourcePath: string;
    surfaceId: string;
    title?: string;
    subtitle?: string;
    icon?: string;
    size?: SurfaceOpenPayload['size'];
    payload?: SurfaceOpenPayload;
  }): Promise<void> {
    const catalog = await firstValueFrom(this.discovery.getSurfaces((options.row as any)._links));
    const surface = catalog.surfaces.find(
      (candidate) => candidate.id === options.surfaceId,
    ) as ResourceSurfaceCatalogItem | undefined;
    if (!surface) {
      return;
    }

    const resourceId = catalog.resourceId ?? (options.row['id'] as string | number | null);
    const basePayload: SurfaceOpenPayload = options.payload
      ? (JSON.parse(JSON.stringify(options.payload)) as SurfaceOpenPayload)
      : this.surfaceAdapter.toPayload(surface, {
          resourcePath: options.resourcePath,
          resourceId,
          presentation: 'modal',
          title: options.title || surface.title,
          subtitle: options.subtitle || surface.description || undefined,
          icon: options.icon,
        });

    const payload: SurfaceOpenPayload = {
      ...basePayload,
      size: options.size ?? basePayload.size,
      context: {
        ...(basePayload.context || {}),
        resource: {
          resourceKey: surface.resourceKey,
          resourcePath: options.resourcePath,
          resourceId,
        },
        surface: {
          id: surface.id,
          kind: surface.kind,
          scope: surface.scope,
          intent: surface.intent ?? null,
          operationId: surface.operationId,
          path: surface.path,
          method: surface.method,
          schemaId: surface.schemaId,
          schemaUrl: surface.schemaUrl,
          responseCardinality: surface.responseCardinality ?? null,
          availability: surface.availability,
          tags: surface.tags,
        },
      },
    };

    await this.globalActions.execute('surface.open', payload, {
      payload: { row: options.row },
      runtime: { row: options.row },
      meta: { actionId: surface.id, surface },
    });
  }
}
