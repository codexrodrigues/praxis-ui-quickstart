import {
  AI_BACKEND_STORAGE_OPTIONS,
  PRAXIS_ASSISTANT_VOICE_INPUT_MODE,
} from '@praxisui/ai';
import {
  ApplicationConfig,
  InjectionToken,
  importProvidersFrom,
  inject,
  provideBrowserGlobalErrorListeners,
  provideEnvironmentInitializer,
  provideZoneChangeDetection,
} from '@angular/core';
import {
  CurrencyPipe,
  DatePipe,
  DecimalPipe,
  LowerCasePipe,
  PercentPipe,
  TitleCasePipe,
  UpperCasePipe,
} from '@angular/common';
import {
  HttpErrorResponse,
  HttpHeaders,
  HttpInterceptorFn,
  HttpResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { MatDialogModule } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { catchError, of, throwError } from 'rxjs';
import {
  providePraxisCharts,
  providePraxisChartsI18n,
} from '@praxisui/charts';
import {
  API_CONFIG_STORAGE_OPTIONS,
  type ApiConfigStorageOptions,
  API_URL,
  type ApiUrlConfig,
  ASYNC_CONFIG_STORAGE,
  ApiConfigStorage,
  DomainRuleService,
  EnterpriseRuntimeContextService,
  GenericCrudService,
  GlobalActionService,
  MemoryCacheAdapter,
  SCHEMA_METADATA_CLIENT_OPTIONS,
  SchemaMetadataClient,
  praxisAuthzObligationInterceptorFn,
  provideGlobalConfig,
  providePraxisDynamicPageMetadata,
  providePraxisFooterLinksMetadata,
  providePraxisHeroBannerMetadata,
  providePraxisHttpCollectionExportProvider,
  providePraxisIconDefaults,
  providePraxisLegalNoticeMetadata,
  providePraxisLoadingDefaults,
  providePraxisRelatedResourceOutletMetadata,
  providePraxisRichTextBlockMetadata,
  providePraxisRuntimeDiscovery,
  providePraxisUserContextSummaryMetadata,
  withPraxisHttpLoading,
} from '@praxisui/core';
import { CRUD_AI_CAPABILITIES, providePraxisCrudMetadata } from '@praxisui/crud';
import {
  providePraxisDialogGlobalActions,
  providePraxisDialogMetadata,
  providePraxisDialogObligationChallengeHandler,
  providePraxisQuickViewDialogPresenter,
  providePraxisSurfaceGlobalActions,
} from '@praxisui/dialog';
import { providePraxisDynamicFieldsCore } from '@praxisui/dynamic-fields';
import {
  FORM_AI_CAPABILITIES,
  PraxisDynamicForm,
  providePraxisDynamicFormMetadata,
  providePraxisFilterFormMetadata,
} from '@praxisui/dynamic-form';
import { providePraxisExpansionMetadata } from '@praxisui/expansion';
import { providePraxisFilesUploadMetadata } from '@praxisui/files-upload';
import {
  LIST_AI_CAPABILITIES,
  providePraxisListMetadata,
} from '@praxisui/list';
import { providePraxisMetadataEditorMetadata } from '@praxisui/metadata-editor';
import {
  PAGE_BUILDER_AGENTIC_AUTHORING_OPTIONS,
  PAGE_BUILDER_WIDGET_AI_CATALOGS,
  providePageBuilderWidgetAiCatalogs,
  providePraxisGovernedPages,
  providePraxisPageBuilderMetadata,
} from '@praxisui/page-builder';
import {
  providePraxisQuickViewRichContentRenderer,
  providePraxisRichContentMetadata,
} from '@praxisui/rich-content';
import {
  GLOBAL_CONFIG_DYNAMIC_FORM_COMPONENT,
  providePraxisSettingsPanelBridge,
  providePraxisSurfaceDrawerBridge,
} from '@praxisui/settings-panel';
import { providePraxisStepperMetadata } from '@praxisui/stepper';
import {
  TABLE_AI_CAPABILITIES,
  providePraxisTableMetadata,
} from '@praxisui/table';
import { providePraxisTabsMetadata } from '@praxisui/tabs';
import { routes } from './app.routes';
import { praxisApiCredentialsInterceptor } from './praxis-api-credentials.interceptor';
import { GLOBAL_CONFIG_SEED, PRAXIS_API_BASE_URL } from './quickstart-platform-config';
import {
  QuickstartTenantContextService,
  praxisFetchHeadersInterceptor,
} from './quickstart-tenant-context.service';
import { SiteAnalyticsService } from './site-analytics.service';

const API_URL_VALUE: ApiUrlConfig = {
  default: { baseUrl: PRAXIS_API_BASE_URL },
};

export const QUICKSTART_DEMO_CONFIG_FALLBACK_ENABLED = new InjectionToken<boolean>(
  'QUICKSTART_DEMO_CONFIG_FALLBACK_ENABLED',
  { factory: () => false },
);

export function buildQuickstartTenantHeaders(): Record<string, string> {
  const tenant =
    typeof localStorage !== 'undefined'
      ? localStorage.getItem('pax.api.tenant') || 'demo'
      : 'demo';
  return {
    'X-Tenant-ID': tenant,
    'X-Tenant': tenant,
    'X-Env': 'local',
  };
}

const GOVERNED_CONFIG_SUBPATHS = new Set([
  'effective-layout',
  'page-apply',
  'published-pages',
  'layouts',
  'templates',
  'catalog',
  'ai',
]);

interface QuickstartFallbackConfigTarget {
  pathKey: string | null;
  searchParams: URLSearchParams;
}

function parseQuickstartConfigFallbackTarget(
  urlWithParams: string,
): QuickstartFallbackConfigTarget | null {
  try {
    const parsedUrl = new URL(urlWithParams, 'http://localhost');
    const normalizedPath = parsedUrl.pathname.replace(/\/+$/, '');
    const marker = '/praxis/config/ui';
    const markerIndex = normalizedPath.indexOf(marker);
    if (markerIndex < 0) {
      return null;
    }
    const afterMarker = normalizedPath.slice(markerIndex + marker.length);
    if (afterMarker === '') {
      return { pathKey: null, searchParams: parsedUrl.searchParams };
    }
    if (!afterMarker.startsWith('/')) {
      return null;
    }
    const remainder = afterMarker.slice(1);
    if (!remainder || remainder.includes('/') || GOVERNED_CONFIG_SUBPATHS.has(remainder.toLowerCase())) {
      return null;
    }
    return {
      pathKey: decodeURIComponent(remainder),
      searchParams: parsedUrl.searchParams,
    };
  } catch {
    return null;
  }
}

function safeLocalStorageGet(key: string): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalStorageSet(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
  } catch {
    /* ignore storage quota or privacy mode errors */
  }
}

function safeLocalStorageRemove(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
    }
  } catch {
    /* ignore storage access errors */
  }
}

function normalizeStrongEtag(etag: unknown, version: unknown): string {
  if (typeof etag === 'string' && etag.trim()) {
    const trimmed = etag.trim();
    if (trimmed.startsWith('W/')) {
      const inner = trimmed.slice(2).trim();
      if (inner.startsWith('"') && inner.endsWith('"')) {
        return inner;
      }
      return `"${inner.replace(/^"|"$/g, '')}"`;
    }
    if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
      return trimmed;
    }
    return `"${trimmed}"`;
  }
  const numericVersion =
    typeof version === 'number' && Number.isFinite(version) ? version : 1;
  return `"${numericVersion}"`;
}

function matchesIfNoneMatch(headerValue: string | null, strongEtag: string): boolean {
  if (!headerValue) {
    return false;
  }
  const trimmed = headerValue.trim();
  if (trimmed === '*') {
    return true;
  }
  const normalizeTag = (token: string): string => {
    const candidate = token.trim();
    return candidate.startsWith('W/') ? candidate.slice(2).trim() : candidate;
  };
  return trimmed
    .split(',')
    .some((candidate) => normalizeTag(candidate) === normalizeTag(strongEtag));
}

/**
 * Resilient local fallback for exact `/praxis/config/ui` and single-key UI preference
 * endpoints when the public Quickstart backend returns 0/401/403/404/502/503/504 for
 * anonymous visitors, preserving strong ETag, 304, and tenant/user scope semantics.
 */
export const quickstartConfigLocalFallbackInterceptor: HttpInterceptorFn = (req, next) => {
  const demoFallbackEnabled =
    inject(QUICKSTART_DEMO_CONFIG_FALLBACK_ENABLED, { optional: true }) === true;
  const runtimeContext = inject(EnterpriseRuntimeContextService, { optional: true });
  const hasServerPrincipal =
    runtimeContext?.snapshot?.user?.resolvedFromServerPrincipal === true;
  const lifecycle = runtimeContext?.lifecycleState?.();
  const isUncertainOrFailedContext =
    lifecycle === 'loading' || lifecycle === 'switching' || lifecycle === 'error';
  const hasCorporateRequestHeaders =
    req.headers.has('Authorization') || req.headers.has('X-Praxis-Context-Version');

  if (
    !demoFallbackEnabled ||
    hasServerPrincipal ||
    isUncertainOrFailedContext ||
    hasCorporateRequestHeaders
  ) {
    return next(req);
  }

  const target = parseQuickstartConfigFallbackTarget(req.urlWithParams);
  if (!target) {
    return next(req);
  }

  return next(req).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse)) {
        return throwError(() => error);
      }
      const fallbackStatuses = new Set([0, 401, 403, 404, 502, 503, 504]);
      if (!fallbackStatuses.has(error.status) || typeof localStorage === 'undefined') {
        return throwError(() => error);
      }

      const tenant =
        req.headers.get('X-Tenant-ID')?.trim() ||
        req.headers.get('X-Tenant')?.trim() ||
        safeLocalStorageGet('pax.api.tenant')?.trim() ||
        'default';
      const env = req.headers.get('X-Env')?.trim() || 'local';
      const componentType =
        target.searchParams.get('componentType')?.trim() || 'default';
      const componentId =
        target.searchParams.get('componentId')?.trim() ||
        target.searchParams.get('key')?.trim() ||
        target.pathKey ||
        'default';
      const explicitScope = target.searchParams.get('scope')?.trim() || '';
      const allowEmpty = target.searchParams.get('allowEmpty') === 'true';
      const buildStorageKey = (resolvedScope: string): string =>
        `praxis:quickstart-ui-config:${tenant}:${env}:${resolvedScope}:${componentType}:${componentId}`;

      if (req.method === 'GET') {
        const scopesToTry = explicitScope ? [explicitScope] : ['user', 'tenant'];
        for (const candidateScope of scopesToTry) {
          const storageKey = buildStorageKey(candidateScope);
          const raw = safeLocalStorageGet(storageKey);
          if (!raw) {
            continue;
          }
          try {
            const parsed = JSON.parse(raw) as {
              payload: unknown;
              scope?: string;
              version?: number;
              etag?: string;
              componentType?: string;
              componentId?: string;
              environment?: string;
            };
            const version =
              typeof parsed.version === 'number' && Number.isFinite(parsed.version)
                ? parsed.version
                : 1;
            const etag = normalizeStrongEtag(parsed.etag, version);
            if (matchesIfNoneMatch(req.headers.get('If-None-Match'), etag)) {
              return throwError(
                () =>
                  new HttpErrorResponse({
                    status: 304,
                    statusText: 'Not Modified',
                    url: req.urlWithParams,
                    headers: new HttpHeaders({ ETag: etag }),
                  }),
              );
            }
            const record = {
              ...parsed,
              componentType: parsed.componentType || componentType,
              componentId: parsed.componentId || componentId,
              environment: parsed.environment || env,
              scope: parsed.scope || candidateScope,
              version,
              etag,
            };
            return of(
              new HttpResponse({
                status: 200,
                url: req.urlWithParams,
                headers: new HttpHeaders({ ETag: etag }),
                body: record,
              }),
            );
          } catch {
            safeLocalStorageRemove(storageKey);
          }
        }
        if (allowEmpty) {
          return of(new HttpResponse({ status: 204, url: req.urlWithParams }));
        }
        return throwError(() => error);
      }

      if (req.method === 'PUT' || req.method === 'POST') {
        let incomingBody: Record<string, unknown> = {};
        if (typeof req.body === 'string') {
          try {
            const parsedBody = JSON.parse(req.body);
            if (parsedBody && typeof parsedBody === 'object' && !Array.isArray(parsedBody)) {
              incomingBody = parsedBody as Record<string, unknown>;
            }
          } catch {
            incomingBody = {};
          }
        } else if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
          incomingBody = req.body as Record<string, unknown>;
        }
        const incomingScope =
          typeof incomingBody['scope'] === 'string' && incomingBody['scope'].trim()
            ? incomingBody['scope'].trim()
            : '';
        const scope = explicitScope || incomingScope || 'user';
        const storageKey = buildStorageKey(scope);
        const payload =
          'payload' in incomingBody ? incomingBody['payload'] : incomingBody;
        let nextVersion = 1;
        const existingRaw = safeLocalStorageGet(storageKey);
        if (existingRaw) {
          try {
            const existing = JSON.parse(existingRaw) as { version?: number };
            if (typeof existing.version === 'number' && Number.isFinite(existing.version)) {
              nextVersion = existing.version + 1;
            }
          } catch {
            safeLocalStorageRemove(storageKey);
            nextVersion = 1;
          }
        }
        const etag = `"${nextVersion}"`;
        const record = {
          componentType,
          componentId,
          environment: env,
          payload,
          scope,
          version: nextVersion,
          etag,
        };
        safeLocalStorageSet(storageKey, JSON.stringify(record));
        return of(
          new HttpResponse({
            status: 200,
            url: req.urlWithParams,
            headers: new HttpHeaders({ ETag: etag }),
            body: record,
          }),
        );
      }

      if (req.method === 'DELETE') {
        safeLocalStorageRemove(buildStorageKey(explicitScope || 'user'));
        return of(new HttpResponse({ status: 204, url: req.urlWithParams }));
      }

      return throwError(() => error);
    }),
  );
};

export const appConfig: ApplicationConfig = {
  providers: [
    { provide: PRAXIS_ASSISTANT_VOICE_INPUT_MODE, useValue: 'governed-transcription' },
    { provide: QUICKSTART_DEMO_CONFIG_FALLBACK_ENABLED, useValue: true },
    provideBrowserGlobalErrorListeners(),
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes),
    provideHttpClient(
      withPraxisHttpLoading(),
      withInterceptors([
        praxisFetchHeadersInterceptor,
        praxisApiCredentialsInterceptor,
        quickstartConfigLocalFallbackInterceptor,
        praxisAuthzObligationInterceptorFn,
      ]),
    ),
    ...providePraxisDynamicFieldsCore(),
    ...providePraxisIconDefaults(),
    ...providePraxisLoadingDefaults(),
    ...providePraxisHttpCollectionExportProvider(),

    // Pilar 3 — Catálogo Completo de 23 Providers de Metadados de Widgets
    providePraxisCrudMetadata(),
    providePraxisTableMetadata(),
    providePraxisDynamicFormMetadata(),
    providePraxisFilterFormMetadata(),
    providePraxisListMetadata(),
    providePraxisRichContentMetadata(),
    providePraxisTabsMetadata(),
    providePraxisExpansionMetadata(),
    providePraxisStepperMetadata(),
    providePraxisHeroBannerMetadata(),
    providePraxisUserContextSummaryMetadata(),
    providePraxisRelatedResourceOutletMetadata(),
    providePraxisRichTextBlockMetadata(),
    providePraxisFooterLinksMetadata(),
    providePraxisLegalNoticeMetadata(),
    providePraxisDynamicPageMetadata(),
    providePraxisFilesUploadMetadata(),
    providePraxisMetadataEditorMetadata(),
    providePraxisDialogMetadata(),
    providePraxisPageBuilderMetadata(),

    // Pilar 2 — Bridges Globais 360°, Drawers e Settings Panel (Zero Custom Surface Openers)
    providePraxisDialogGlobalActions(),
    providePraxisDialogObligationChallengeHandler(),
    providePraxisQuickViewDialogPresenter(),
    providePraxisQuickViewRichContentRenderer(),
    providePraxisSurfaceGlobalActions(),
    ...providePraxisSurfaceDrawerBridge(),
    ...providePraxisSettingsPanelBridge(),
    {
      provide: GLOBAL_CONFIG_DYNAMIC_FORM_COMPONENT,
      useValue: PraxisDynamicForm,
    },

    // Pilar 11 — Analytics & Charts Runtime
    ...providePraxisCharts(),
    ...providePraxisChartsI18n({ locale: 'en-US', fallbackLocale: 'en-US' }),

    importProvidersFrom(MatDialogModule),
    { provide: API_URL, useValue: API_URL_VALUE },
    {
      provide: SchemaMetadataClient,
      useFactory: () =>
        new SchemaMetadataClient(
          new MemoryCacheAdapter(),
          inject(SCHEMA_METADATA_CLIENT_OPTIONS, { optional: true }) ?? undefined,
        ),
    },
    GenericCrudService,
    GlobalActionService,
    providePraxisRuntimeDiscovery(),
    providePraxisGovernedPages(),

    // Pilar 4 — Configurações Globais e Persistência Remota (ApiConfigStorage)
    provideGlobalConfig(GLOBAL_CONFIG_SEED),
    {
      provide: ASYNC_CONFIG_STORAGE,
      useExisting: ApiConfigStorage,
    },
    {
      provide: API_CONFIG_STORAGE_OPTIONS,
      useValue: {
        baseUrl: `${PRAXIS_API_BASE_URL}/praxis/config/ui`,
        errorPolicy: 'fail',
        headersFactory: buildQuickstartTenantHeaders,
      } satisfies ApiConfigStorageOptions,
    },

    // Pilar 12 — Assistente de IA In-App (@praxisui/ai) e Catálogo de Capacidades IA do Page Builder
    {
      provide: PAGE_BUILDER_WIDGET_AI_CATALOGS,
      useValue: {
        'praxis-table': TABLE_AI_CAPABILITIES,
        'praxis-crud': CRUD_AI_CAPABILITIES,
        'praxis-dynamic-form': FORM_AI_CAPABILITIES,
        'praxis-list': LIST_AI_CAPABILITIES,
      },
    },
    providePageBuilderWidgetAiCatalogs(),
    {
      provide: AI_BACKEND_STORAGE_OPTIONS,
      useValue: {
        headersFactory: buildQuickstartTenantHeaders,
      },
    },
    {
      provide: PAGE_BUILDER_AGENTIC_AUTHORING_OPTIONS,
      useFactory: () => {
        const domainRules = inject(DomainRuleService, { optional: true });
        return {
          baseUrl: `${PRAXIS_API_BASE_URL}/praxis/config/ai/authoring`,
          ...(domainRules
            ? {
                sharedRuleIntake: (request: any, options?: { headers?: Record<string, string> }) =>
                  domainRules.intake(request, options),
              }
            : {}),
          headersFactory: buildQuickstartTenantHeaders,
        };
      },
    },

    DatePipe,
    DecimalPipe,
    CurrencyPipe,
    PercentPipe,
    UpperCasePipe,
    LowerCasePipe,
    TitleCasePipe,
    provideEnvironmentInitializer(() => {
      inject(QuickstartTenantContextService).syncGlobalFetchHeaders();
      inject(SiteAnalyticsService).initialize();
    }),
  ],
};
