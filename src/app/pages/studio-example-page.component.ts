import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  type OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  ASYNC_CONFIG_STORAGE,
  GlobalConfigService,
  type AsyncConfigStorage,
  type PageIdentity,
  type WidgetPageDefinition,
} from '@praxisui/core';
import {
  DynamicPageBuilderComponent,
  GovernedPagesFacade,
  PraxisPageSaveAsComponent,
  createLocalPageSaveAsAdapter,
  type PageSaveAsAdapter,
  type PageSaveAsRequest,
  type PageSaveAsResult,
} from '@praxisui/page-builder';
import { firstValueFrom } from 'rxjs';
import { map } from 'rxjs/operators';
import { CustomizationModeService } from '../customization-mode.service';
import { QUICKSTART_RESOURCE_PATH } from '../quickstart-content';
import { QuickstartTenantContextService } from '../quickstart-tenant-context.service';

const LOCAL_PAGES_STORAGE_PREFIX = 'praxis-ui-quickstart:saved-pages:v1:';

export const DEFAULT_STUDIO_PAGE: WidgetPageDefinition = {
  layout: {
    orientation: 'columns',
    columns: 12,
    gap: '16px',
  },
  canvas: {
    mode: 'grid',
    columns: 12,
    gap: '16px',
    collisionPolicy: 'push-down',
    items: {
      'quickstart-studio-employees': {
        widgetKey: 'quickstart-studio-employees',
        col: 1,
        row: 1,
        colSpan: 12,
        rowSpan: 8,
      },
    },
  },
  widgets: [
    {
      key: 'quickstart-studio-employees',
      shell: {
        kind: 'dashboard-card',
        title: 'Workforce Directory (Studio Canvas)',
        subtitle: `Published resource: ${QUICKSTART_RESOURCE_PATH}`,
        icon: 'badge',
        showHeader: true,
      },
      definition: {
        id: 'praxis-table',
        inputs: {
          tableId: 'quickstart-studio-employees-table',
          resourcePath: QUICKSTART_RESOURCE_PATH,
          enableCustomization: false,
        },
      },
    },
  ],
  composition: {
    links: [],
  },
};

@Component({
  selector: 'app-studio-example-page',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    DynamicPageBuilderComponent,
    PraxisPageSaveAsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="studio-example-page" data-testid="quickstart-studio-page">
      <a class="back-link" routerLink="/">Back to home</a>

      <header class="studio-header">
        <div>
          <p class="eyebrow">Pillar 12 · Page Builder Studio & Save-As Route</p>
          <h1 data-testid="quickstart-studio-title">{{ pageTitle() }}</h1>
          <p class="subtitle">
            Build from a blank or starter canvas with 24 registered widget metadata contracts and save directly to
            <code>/pages/:pageId</code>.
          </p>
        </div>

        <div class="studio-save-as">
          <praxis-page-save-as
            #saveJourney
            [contextKey]="activePageKey()"
            [adapter]="saveAsAdapter"
            [initialTitle]="pageTitle()"
            [initialMenuLabel]="menuLabel()"
            [initialIcon]="pageIcon()"
            (saveRequested)="onSaveRequested(saveJourney)"
            (saved)="onPageSaved($event)"
          />
        </div>
      </header>

      <div class="studio-governed-panel" data-testid="studio-governed-pages-panel">
        <div class="studio-governed-panel__header">
          <div>
            <p class="studio-governed-panel__eyebrow">Governed Pages Facade</p>
            <h2>Corporate lifecycle &amp; capabilities</h2>
          </div>
          <button
            type="button"
            class="studio-governed-btn"
            data-testid="studio-refresh-governed-catalog-btn"
            (click)="refreshGovernedCatalog()"
          >
            Refresh governed catalog
          </button>
        </div>

        <dl class="studio-governed-meta">
          <div>
            <dt>Context key</dt>
            <dd data-testid="studio-governed-context-key">{{ governedContextKey() }}</dd>
          </div>
          <div>
            <dt>Workflow mode</dt>
            <dd data-testid="studio-governed-workflow-mode">{{ governedWorkflowMode() }}</dd>
          </div>
          <div>
            <dt>Catalog entries</dt>
            <dd data-testid="studio-governed-catalog-count">{{ governedCatalogCount() }}</dd>
          </div>
          <div>
            <dt>Nav groups</dt>
            <dd data-testid="studio-governed-nav-count">{{ governedNavGroupsCount() }}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd data-testid="studio-governed-status">{{ governedStatusLabel() }}</dd>
          </div>
        </dl>

        <ul class="studio-capabilities-list" data-testid="studio-governed-capabilities">
          @for (cap of governedCapabilityChips(); track cap.key) {
            <li
              class="studio-capability-chip"
              [attr.data-capability]="cap.key"
              [attr.data-enabled]="cap.enabled"
            >
              {{ cap.label }}: {{ cap.enabled ? 'enabled' : 'read-only' }}
            </li>
          }
        </ul>
      </div>

      <div class="studio-builder-host">
        <praxis-dynamic-page-builder
          data-testid="quickstart-studio-builder"
          [page]="pageDefinition()"
          [pageIdentity]="pageIdentity()"
          [autoPersist]="true"
          [enableCustomization]="customization.customizationEnabled()"
          [enableAgenticAuthoring]="true"
          [agenticAuthoringEnableStreaming]="true"
          (pageSaveRequested)="saveJourney.save($event)"
          (pageChange)="onPageChange($event)"
        />
      </div>
    </section>
  `,
  styles: [
    `
      .studio-example-page {
        display: grid;
        gap: 20px;
        min-width: 0;
      }
      .back-link {
        color: var(--qs-example-link);
        text-decoration: underline;
        width: max-content;
      }
      .studio-header {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: flex-start;
        gap: 16px;
      }
      .eyebrow {
        margin: 0 0 6px;
        color: var(--qs-example-eyebrow);
        text-transform: uppercase;
        letter-spacing: 0.08em;
        font-size: 0.82rem;
      }
      h1 {
        margin: 0 0 6px;
        color: var(--qs-example-title);
      }
      .subtitle {
        margin: 0;
        color: var(--qs-example-muted);
      }
      .studio-governed-panel {
        border: 1px solid var(--qs-example-panel-border);
        background: var(--qs-example-panel-bg);
        padding: 16px;
        border-radius: 8px;
        display: grid;
        gap: 12px;
      }
      .studio-governed-panel__header {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
      }
      .studio-governed-panel__eyebrow {
        margin: 0 0 4px;
        color: var(--qs-example-eyebrow);
        text-transform: uppercase;
        letter-spacing: 0.08em;
        font-size: 0.75rem;
        font-weight: 700;
      }
      .studio-governed-panel h2 {
        margin: 0;
        font-size: 1.05rem;
        color: var(--qs-example-title);
      }
      .studio-governed-btn {
        border: 1px solid var(--qs-example-panel-border);
        background: transparent;
        color: var(--qs-example-title);
        padding: 6px 12px;
        border-radius: 6px;
        cursor: pointer;
        font-size: 0.82rem;
        font-weight: 600;
      }
      .studio-governed-meta {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
        gap: 10px;
        margin: 0;
      }
      .studio-governed-meta dt {
        font-size: 0.75rem;
        color: var(--qs-example-muted);
      }
      .studio-governed-meta dd {
        margin: 2px 0 0;
        font-weight: 700;
        color: var(--qs-example-title);
      }
      .studio-capabilities-list {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .studio-capability-chip {
        border: 1px solid var(--qs-example-panel-border);
        border-radius: 999px;
        padding: 4px 10px;
        font-size: 0.78rem;
        color: var(--qs-example-muted);
      }
      .studio-capability-chip[data-enabled='true'] {
        color: var(--qs-example-title);
        font-weight: 600;
      }
      .studio-builder-host {
        min-height: 520px;
      }
    `,
  ],
})
export class StudioExamplePageComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly tenantContext = inject(QuickstartTenantContextService);
  private readonly globalConfig = inject(GlobalConfigService, { optional: true });
  private readonly storage = inject<AsyncConfigStorage>(ASYNC_CONFIG_STORAGE, { optional: true });
  protected readonly governedPages = inject(GovernedPagesFacade, { optional: true });
  protected readonly customization = inject(CustomizationModeService);
  protected readonly builder = viewChild(DynamicPageBuilderComponent);

  private readonly routePageId = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('pageId'))),
    { initialValue: null },
  );

  private readonly routeStudioKey = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('studioKey'))),
    { initialValue: null },
  );

  protected readonly activePageKey = computed(
    () => this.routePageId() ?? this.routeStudioKey() ?? 'workspace',
  );

  protected readonly pageTitle = signal<string>('Workforce Custom Page');
  protected readonly menuLabel = signal<string>('Custom Pages');
  protected readonly pageIcon = signal<string>('dashboard_customize');
  protected readonly pageDefinition = signal<WidgetPageDefinition>(this.buildInitialPage());
  protected readonly governedCatalogError = signal<string | null>(null);

  protected readonly governedContextKey = computed(
    () => this.governedPages?.contextKey() ?? 'unavailable',
  );
  protected readonly governedWorkflowMode = computed(() => {
    const workflow = this.governedPages?.workflowState();
    if (workflow?.draftWorkspace) {
      return 'draft';
    }
    if (workflow?.publishedSnapshot) {
      return 'published';
    }
    if (this.governedPages?.activePageId()) {
      return 'active';
    }
    return 'idle';
  });
  protected readonly governedCatalogCount = computed(
    () => this.governedPages?.catalogEntries().length ?? 0,
  );
  protected readonly governedNavGroupsCount = computed(
    () => this.governedPages?.navigationGroups().length ?? 0,
  );
  protected readonly governedStatusLabel = computed(() => {
    if (!this.governedPages) {
      return 'facade-unavailable';
    }
    if (this.governedPages.loading()) {
      return 'loading';
    }
    const facadeError = this.governedPages.error();
    if (facadeError) {
      return facadeError.code || 'degraded';
    }
    const navError = this.governedPages.navigationState().lastError;
    if (navError) {
      return navError;
    }
    if (this.governedCatalogError()) {
      return this.governedCatalogError()!;
    }
    return this.governedPages.activePageId()
      ? `active:${this.governedPages.activePageId()}`
      : 'ready';
  });
  protected readonly governedCapabilityChips = computed(() => {
    const caps = this.governedPages?.capabilities();
    return [
      { key: 'author', label: 'Author pages', enabled: caps?.canAuthorPages ?? false },
      { key: 'submit', label: 'Submit review', enabled: caps?.canSubmitForReview ?? false },
      { key: 'approve', label: 'Approve releases', enabled: caps?.canApproveReleases ?? false },
      { key: 'publish', label: 'Publish releases', enabled: caps?.canPublishReleases ?? false },
      { key: 'nav', label: 'Manage nav', enabled: caps?.canManageNavigationGroups ?? false },
    ] as const;
  });

  protected readonly pageIdentity = computed<PageIdentity>(() => ({
    appId: 'praxis-ui-quickstart',
    routePath: this.routePageId()
      ? `/pages/${this.routePageId()}`
      : `/studio/${this.activePageKey()}`,
    tenantId: this.tenantContext.currentTenant().id,
  }));

  protected readonly saveAsAdapter: PageSaveAsAdapter = createLocalPageSaveAsAdapter(
    async (request: PageSaveAsRequest): Promise<PageSaveAsResult> => {
      return this.persistPageAsNewRoute(request);
    },
  );

  constructor() {
    effect(() => {
      const pageId = this.routePageId();
      untracked(() => {
        if (pageId) {
          void this.restoreSavedPage(pageId);
        } else {
          this.pageDefinition.set(this.buildInitialPage());
        }
      });
    });
  }

  ngOnInit(): void {
    void this.refreshGovernedCatalog();
  }

  protected async refreshGovernedCatalog(): Promise<void> {
    if (!this.governedPages) {
      return;
    }
    this.governedCatalogError.set(null);
    try {
      await this.governedPages.loadCatalog();
    } catch (error) {
      this.governedCatalogError.set(
        error instanceof Error && error.message ? error.message : 'catalog-unavailable',
      );
    }
  }

  async persistPageAsNewRoute(request: PageSaveAsRequest): Promise<PageSaveAsResult> {
    const rawTitle = request.presentation?.title?.trim() || 'Workforce Custom Page';
    const rawMenu = request.menuLabel?.trim() || 'Custom Pages';
    const rawIcon = request.presentation?.icon?.trim() || 'dashboard_customize';
    const slug = rawTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
    const pageId = `${slug || 'page'}-${Date.now().toString(36)}`;
    const routePath = `/pages/${pageId}`;
    const record = {
      title: rawTitle,
      menuLabel: rawMenu,
      icon: rawIcon,
      routePath,
      definition: request.definition,
    };

    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(`${LOCAL_PAGES_STORAGE_PREFIX}${pageId}`, JSON.stringify(record));
      } catch {
        /* ignore quota errors */
      }
    }

    if (this.storage) {
      try {
        await firstValueFrom(
          this.storage.saveConfig(`praxis-dynamic-page:quickstart:${pageId}`, record),
        );
      } catch {
        /* local storage fallback handles offline mode */
      }
    }

    this.pageTitle.set(rawTitle);
    this.menuLabel.set(rawMenu);
    this.pageIcon.set(rawIcon);
    return { pageId, routePath };
  }

  protected onSaveRequested(journey: PraxisPageSaveAsComponent): void {
    const currentDef = this.builder()?.currentPage() ?? this.pageDefinition();
    journey.save(currentDef);
  }

  protected onPageChange(next: WidgetPageDefinition): void {
    this.pageDefinition.set(next);
  }

  protected onPageSaved(result: PageSaveAsResult): void {
    if (result?.routePath) {
      void this.router.navigateByUrl(result.routePath);
    }
  }

  private async restoreSavedPage(pageId: string): Promise<void> {
    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(`${LOCAL_PAGES_STORAGE_PREFIX}${pageId}`);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            title?: string;
            menuLabel?: string;
            icon?: string;
            definition?: WidgetPageDefinition;
          };
          if (parsed.definition) {
            this.pageTitle.set(parsed.title || 'Workforce Custom Page');
            this.menuLabel.set(parsed.menuLabel || 'Custom Pages');
            this.pageIcon.set(parsed.icon || 'dashboard_customize');
            this.pageDefinition.set(parsed.definition);
            return;
          }
        }
      } catch {
        /* ignore parse errors */
      }
    }

    if (this.storage) {
      try {
        const remote = await firstValueFrom(
          this.storage.loadConfig<{
            title?: string;
            menuLabel?: string;
            icon?: string;
            definition?: WidgetPageDefinition;
          }>(`praxis-dynamic-page:quickstart:${pageId}`),
        );
        if (remote?.definition) {
          this.pageTitle.set(remote.title || 'Workforce Custom Page');
          this.menuLabel.set(remote.menuLabel || 'Custom Pages');
          this.pageIcon.set(remote.icon || 'dashboard_customize');
          this.pageDefinition.set(remote.definition);
        }
      } catch {
        /* keep default page if not found */
      }
    }
  }

  private buildInitialPage(): WidgetPageDefinition {
    const cloned = JSON.parse(JSON.stringify(DEFAULT_STUDIO_PAGE)) as WidgetPageDefinition;
    const defaults = this.globalConfig?.getPages()?.defaults;
    if (defaults) {
      cloned.layout = {
        ...cloned.layout,
        columns: defaults.columns ?? 12,
        gap: defaults.gap ?? '16px',
      };
      if (cloned.canvas) {
        cloned.canvas = {
          ...cloned.canvas,
          columns: defaults.columns ?? 12,
          gap: defaults.gap ?? '16px',
        };
      }
    }
    return cloned;
  }
}
