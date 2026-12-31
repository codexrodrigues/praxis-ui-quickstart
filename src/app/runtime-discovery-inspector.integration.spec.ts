import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  type EnterpriseRuntimeContext,
  EnterpriseRuntimeContextService,
  PRAXIS_RUNTIME_DISCOVERY_CONFIG,
  PRAXIS_RUNTIME_DISCOVERY_SCHEMA_VERSION,
  PraxisDecisionInspectorService,
  type PraxisRuntimeDiscoveryConfig,
  PraxisRuntimeDiscoveryService,
  providePraxisRuntimeDiscovery,
  providePraxisTestingDefaults,
  type RuntimeDiscoveryResponse,
} from '@praxisui/core';
import { appConfig } from './app.config';

const DISCOVERY_ENDPOINT = '/api/praxis/runtime/discovery';

function createSampleDiscoveryResponse(
  overrides: Partial<RuntimeDiscoveryResponse> = {},
): RuntimeDiscoveryResponse {
  return {
    schemaVersion: PRAXIS_RUNTIME_DISCOVERY_SCHEMA_VERSION,
    generatedAt: '2026-12-29T22:00:00Z',
    catalogDigest: 'digest-1',
    resources: [
      {
        resourceKey: 'workforce.employees',
        resourcePath: 'workforce/employees',
        title: 'Employees',
        description: 'Employee directory and governed employment contracts',
        domainGroup: 'workforce',
        icon: 'badge',
        capabilities: {
          canCreate: true,
          canUpdate: true,
          canDelete: false,
          canExport: true,
          canStats: true,
          canBulk: true,
        },
        surfaces: [
          {
            id: 'detail',
            title: 'Employee 360',
            kind: 'READ_PROJECTION',
            scope: 'ITEM',
          },
        ],
        actions: [
          {
            id: 'promote',
            title: 'Promote Employee',
            scope: 'ITEM',
            availabilityRequiresSelection: true,
          },
        ],
        ruleSetBindings: [
          {
            ruleSetKey: 'workforce.employee-eligibility',
            operationKey: 'create',
            description: 'Validates hiring eligibility and salary band limits',
            keywords: ['eligibility', 'salary-band'],
          },
        ],
      },
      {
        resourceKey: 'organization.departments',
        resourcePath: 'organization/departments',
        title: 'Departments',
        description: 'Organizational units and cost center allocations',
        domainGroup: 'organization',
        icon: 'account_tree',
        capabilities: {
          canCreate: true,
          canUpdate: true,
          canDelete: true,
          canExport: true,
          canStats: false,
          canBulk: false,
        },
        surfaces: [],
        actions: [],
        ruleSetBindings: [
          {
            ruleSetKey: 'organization.headcount-cap',
            operationKey: 'update',
            description: 'Enforces departmental headcount ceilings',
            keywords: ['headcount', 'budget'],
          },
        ],
      },
    ],
    standaloneRuleSets: [
      {
        ruleSetKey: 'workforce.overtime-cap',
        resourceKey: null,
        title: 'Overtime Monthly Cap',
        description: 'Standalone compliance policy for monthly overtime thresholds',
        domainGroup: 'workforce',
        operationKeys: ['evaluate', 'simulate'],
        keywords: ['overtime', 'compliance'],
      },
    ],
    ...overrides,
  };
}

function createStaticSupplement(): Partial<RuntimeDiscoveryResponse> {
  return {
    schemaVersion: PRAXIS_RUNTIME_DISCOVERY_SCHEMA_VERSION,
    catalogDigest: 'supplement-digest',
    resources: [
      {
        resourceKey: 'workforce.employees',
        resourcePath: 'workforce/employees',
        title: 'Employees (Fallback)',
        description: 'Fallback supplement metadata for employees',
        domainGroup: 'workforce',
        icon: 'badge',
        capabilities: {
          canCreate: false,
          canUpdate: false,
          canDelete: false,
          canExport: false,
          canStats: false,
          canBulk: false,
        },
        surfaces: [],
        actions: [],
        ruleSetBindings: [
          {
            ruleSetKey: 'workforce.employee-eligibility-fallback',
            operationKey: 'create',
            description: 'Supplement fallback binding',
            keywords: ['fallback'],
          },
        ],
      },
      {
        resourceKey: 'payroll.cost-centers',
        resourcePath: 'payroll/cost-centers',
        title: 'Cost Centers (Supplement)',
        description: 'Supplement-only cost center resource',
        domainGroup: 'payroll',
        icon: 'account_balance',
        capabilities: {
          canCreate: false,
          canUpdate: false,
          canDelete: false,
          canExport: true,
          canStats: false,
          canBulk: false,
        },
        surfaces: [],
        actions: [],
        ruleSetBindings: [],
      },
    ],
    standaloneRuleSets: [
      {
        ruleSetKey: 'payroll.supplement-policy',
        resourceKey: 'payroll.cost-centers',
        title: 'Supplement Cost Center Policy',
        description: 'Static supplement standalone rule set',
        domainGroup: 'payroll',
        operationKeys: ['validate'],
        keywords: ['cost-center', 'supplement'],
      },
    ],
  };
}

function createReadyContext(
  tenantId: string,
  contextVersion: string,
  environment = 'prod',
): EnterpriseRuntimeContext {
  return {
    schemaVersion: 'praxis-enterprise-runtime-context.v1',
    state: 'ready',
    selectionVersion: `sel-${contextVersion}`,
    user: {
      userId: `user-${tenantId}`,
      displayName: `User ${tenantId}`,
      resolvedFromServerPrincipal: true,
    },
    effectiveContext: {
      contextVersion,
      activeTenant: {
        tenantId,
        label: `Tenant ${tenantId}`,
        active: true,
      },
      activeOrganizationId: `org-${tenantId}`,
      environment,
      locale: 'en-US',
      timezone: 'UTC',
      activeProfileId: `profile-${tenantId}`,
      activeModuleKey: 'workforce',
      capabilities: ['runtime.discovery.read'],
      authorities: ['ROLE_USER'],
    },
    reasonCode: null,
    resolvedAt: '2026-12-29T22:00:00Z',
  };
}

describe('PraxisRuntimeDiscoveryService & PraxisDecisionInspectorService Integration (Slice 2)', () => {
  let httpTesting: HttpTestingController | null = null;

  beforeEach(() => {
    localStorage.clear();
    httpTesting = null;
  });

  afterEach(() => {
    httpTesting?.verify();
    localStorage.clear();
  });

  function setupTestBed(options?: {
    discoveryConfigOverride?: PraxisRuntimeDiscoveryConfig;
    enterpriseRuntimeContext?: EnterpriseRuntimeContext | null;
  }): {
    discovery: PraxisRuntimeDiscoveryService;
    inspector: PraxisDecisionInspectorService;
    httpTesting: HttpTestingController;
    runtimeContext: EnterpriseRuntimeContextService;
  } {
    TestBed.configureTestingModule({
      providers: [
        ...(appConfig.providers ?? []),
        provideHttpClientTesting(),
        ...providePraxisTestingDefaults({
          enterpriseRuntimeContext: options?.enterpriseRuntimeContext ?? null,
        }),
        ...(options?.discoveryConfigOverride
          ? [providePraxisRuntimeDiscovery(options.discoveryConfigOverride)]
          : []),
      ],
    });

    const testingController = TestBed.inject(HttpTestingController);
    httpTesting = testingController;

    return {
      discovery: TestBed.inject(PraxisRuntimeDiscoveryService),
      inspector: TestBed.inject(PraxisDecisionInspectorService),
      httpTesting: testingController,
      runtimeContext: TestBed.inject(EnterpriseRuntimeContextService),
    };
  }

  it('injects PraxisRuntimeDiscoveryService and PraxisDecisionInspectorService cleanly from real appConfig.providers with idle defaults', () => {
    const { discovery, inspector, httpTesting: http } = setupTestBed();
    const config = TestBed.inject(PRAXIS_RUNTIME_DISCOVERY_CONFIG);

    expect(discovery).toBeTruthy();
    expect(inspector).toBeTruthy();
    expect(config.autoLoadOnContextReady).toBeFalsy();
    expect(config.staticSupplement).toBeUndefined();

    expect(discovery.catalog()).toBeNull();
    expect(discovery.resources()).toEqual([]);
    expect(discovery.standaloneRuleSets()).toEqual([]);
    expect(discovery.decisionInspectorTargets()).toEqual([]);
    expect(discovery.etag()).toBeNull();
    expect(discovery.degraded()).toBeFalse();
    expect(inspector.getDiscoveredTargets()).toEqual([]);

    http.expectNone(DISCOVERY_ENDPOINT);
  });

  it('loads canonical praxis.runtime-discovery/v1 with strong ETag, revalidates 304 Not Modified, and feeds DecisionInspector without duplicate HTTP calls', async () => {
    const { discovery, inspector, httpTesting: http } = setupTestBed();
    const payload = createSampleDiscoveryResponse();

    const loadPromise = discovery.load();
    const initialReq = http.expectOne(DISCOVERY_ENDPOINT);
    expect(initialReq.request.method).toBe('GET');
    expect(initialReq.request.headers.has('If-None-Match')).toBeFalse();

    initialReq.flush(payload, {
      status: 200,
      statusText: 'OK',
      headers: {
        ETag: '"digest-1"',
        'Cache-Control': 'private, no-cache',
      },
    });

    const loaded = await loadPromise;
    expect(loaded).not.toBeNull();
    expect(loaded?.schemaVersion).toBe(PRAXIS_RUNTIME_DISCOVERY_SCHEMA_VERSION);
    expect(discovery.catalog()?.generatedAt).toBe('2026-12-29T22:00:00Z');
    expect(discovery.catalogDigest()).toBe('digest-1');
    expect(discovery.etag()).toBe('"digest-1"');
    expect(discovery.degraded()).toBeFalse();
    expect(discovery.lastError()).toBeNull();

    expect(discovery.resources().length).toBe(2);
    expect(discovery.resourcesByDomainGroup().map((group) => group.domainGroup)).toEqual([
      'organization',
      'workforce',
    ]);
    expect(discovery.standaloneRuleSets().length).toBe(1);
    expect(discovery.standaloneRuleSets()[0].ruleSetKey).toBe('workforce.overtime-cap');
    expect(discovery.findResourceByKey('workforce.employees')?.title).toBe('Employees');
    expect(discovery.findResourceByPath('/workforce/employees')?.resourceKey).toBe(
      'workforce.employees',
    );

    const targets = discovery.decisionInspectorTargets();
    expect(targets.length).toBe(4);
    expect(targets.filter((target) => target.source === 'resource').map((t) => t.ruleSetKey)).toEqual([
      'workforce.employee-eligibility',
      'organization.headcount-cap',
    ]);
    const standaloneTargets = targets.filter((target) => target.source === 'standalone');
    expect(standaloneTargets.map((t) => t.ruleSetKey)).toEqual([
      'workforce.overtime-cap',
      'workforce.overtime-cap',
    ]);
    expect(standaloneTargets.map((t) => t.operationKey)).toEqual([
      'evaluate',
      'simulate',
    ]);

    expect(inspector.getDiscoveredTargets()).toEqual(targets);

    const inspectorTargets = await inspector.loadDiscoveredTargets();
    expect(inspectorTargets).toEqual(targets);
    http.expectNone(DISCOVERY_ENDPOINT);

    const resolvedKey = await inspector.resolveResourceKey({
      resourcePath: 'workforce/employees',
    });
    expect(resolvedKey).toBe('workforce.employees');
    http.expectNone('/api/workforce/employees/capabilities');

    const revalidatePromise = discovery.load();
    const revalidateReq = http.expectOne(DISCOVERY_ENDPOINT);
    expect(revalidateReq.request.method).toBe('GET');
    expect(revalidateReq.request.headers.get('If-None-Match')).toBe('"digest-1"');
    revalidateReq.flush(null, {
      status: 304,
      statusText: 'Not Modified',
      headers: {
        ETag: '"digest-1"',
      },
    });

    const revalidated = await revalidatePromise;
    expect(revalidated?.catalogDigest).toBe('digest-1');
    expect(discovery.resources().length).toBe(2);
    expect(discovery.standaloneRuleSets().length).toBe(1);
    expect(discovery.etag()).toBe('"digest-1"');
    expect(discovery.degraded()).toBeFalse();
  });

  it('loads discovery lazily via PraxisDecisionInspectorService.loadDiscoveredTargets() once without duplicating network requests', async () => {
    const { inspector, httpTesting: http } = setupTestBed();
    const payload = createSampleDiscoveryResponse();

    const firstTargetsPromise = inspector.loadDiscoveredTargets();
    const req = http.expectOne(DISCOVERY_ENDPOINT);
    req.flush(payload, {
      status: 200,
      statusText: 'OK',
      headers: { ETag: '"digest-1"' },
    });

    const firstTargets = await firstTargetsPromise;
    expect(firstTargets.length).toBe(4);

    const secondTargets = await inspector.loadDiscoveredTargets();
    expect(secondTargets).toEqual(firstTargets);
    http.expectNone(DISCOVERY_ENDPOINT);
  });

  it('fails closed on 401 and 403 with bare appConfig defaults, clearing cached catalog and ETag', async () => {
    const { discovery, inspector, httpTesting: http } = setupTestBed();
    const payload = createSampleDiscoveryResponse();

    // Seed cached catalog + ETag first
    const warmPromise = discovery.load();
    http.expectOne(DISCOVERY_ENDPOINT).flush(payload, {
      status: 200,
      statusText: 'OK',
      headers: { ETag: '"digest-1"' },
    });
    await warmPromise;
    expect(discovery.resources().length).toBe(2);

    // 401 Unauthorized -> fail closed
    const unauthorizedPromise = discovery.load();
    const req401 = http.expectOne(DISCOVERY_ENDPOINT);
    expect(req401.request.headers.get('If-None-Match')).toBe('"digest-1"');
    req401.flush(
      { code: 'SESSION_REQUIRED' },
      { status: 401, statusText: 'Unauthorized' },
    );

    expect(await unauthorizedPromise).toBeNull();
    expect(discovery.catalog()).toBeNull();
    expect(discovery.etag()).toBeNull();
    expect(discovery.resources()).toEqual([]);
    expect(discovery.standaloneRuleSets()).toEqual([]);
    expect(discovery.decisionInspectorTargets()).toEqual([]);
    expect(inspector.getDiscoveredTargets()).toEqual([]);
    expect(discovery.degraded()).toBeTrue();
    expect(discovery.lastError()).toBe('SESSION_REQUIRED');

    // Re-warm and verify 403 Forbidden -> fail closed
    const rewarmPromise = discovery.load();
    const rewarmReq = http.expectOne(DISCOVERY_ENDPOINT);
    expect(rewarmReq.request.headers.has('If-None-Match')).toBeFalse();
    rewarmReq.flush(payload, {
      status: 200,
      statusText: 'OK',
      headers: { ETag: '"digest-1"' },
    });
    await rewarmPromise;

    const forbiddenPromise = discovery.load();
    http.expectOne(DISCOVERY_ENDPOINT).flush(
      { code: 'DISCOVERY_ACCESS_DENIED' },
      { status: 403, statusText: 'Forbidden' },
    );

    expect(await forbiddenPromise).toBeNull();
    expect(discovery.catalog()).toBeNull();
    expect(discovery.etag()).toBeNull();
    expect(discovery.resources()).toEqual([]);
    expect(discovery.decisionInspectorTargets()).toEqual([]);
    expect(inspector.getDiscoveredTargets()).toEqual([]);
    expect(discovery.degraded()).toBeTrue();
    expect(discovery.lastError()).toBe('DISCOVERY_ACCESS_DENIED');
  });

  it('fails closed on 401 and 403 even when staticSupplement is configured, never leaking supplement data', async () => {
    const supplement = createStaticSupplement();
    const { discovery, inspector, httpTesting: http } = setupTestBed({
      discoveryConfigOverride: {
        staticSupplement: supplement,
        staticSupplementStrategy: 'merge',
      },
    });

    // Prior to load(), catalog remains null while state is idle even when merge is configured
    expect(discovery.state()).toBe('idle');
    expect(discovery.source()).toBe('none');
    expect(discovery.catalog()).toBeNull();
    expect(discovery.resources()).toEqual([]);

    // Exercise fallback load first so supplement is visibly active, then verify 401 suppresses it
    const fallback503 = discovery.load();
    http.expectOne(DISCOVERY_ENDPOINT).flush(
      { message: 'Unavailable' },
      { status: 503, statusText: 'Service Unavailable' },
    );
    await fallback503;
    expect(discovery.state()).toBe('degraded');
    expect(discovery.source()).toBe('supplement');
    expect(discovery.resources().length).toBe(2);
    expect(discovery.resources().map((r) => r.resourceKey)).toContain('payroll.cost-centers');

    const load401 = discovery.load();
    http.expectOne(DISCOVERY_ENDPOINT).flush(
      { message: 'Session required' },
      { status: 401, statusText: 'Unauthorized' },
    );

    expect(await load401).toBeNull();
    expect(discovery.state()).toBe('denied');
    expect(discovery.source()).toBe('none');
    expect(discovery.catalog()).toBeNull();
    expect(discovery.etag()).toBeNull();
    expect(discovery.resources()).toEqual([]);
    expect(discovery.standaloneRuleSets()).toEqual([]);
    expect(discovery.decisionInspectorTargets()).toEqual([]);
    expect(inspector.getDiscoveredTargets()).toEqual([]);
    expect(discovery.degraded()).toBeTrue();
    expect(discovery.lastError()).toBe('SESSION_REQUIRED');

    // Warm via 200 (merged remote + supplement), then deny with 403 -> still zero supplement leak
    const warm200 = discovery.load();
    http.expectOne(DISCOVERY_ENDPOINT).flush(createSampleDiscoveryResponse(), {
      status: 200,
      statusText: 'OK',
      headers: { ETag: '"digest-1"' },
    });
    await warm200;
    expect(discovery.state()).toBe('ready');
    expect(discovery.source()).toBe('remote');
    expect(discovery.resources().map((r) => r.resourceKey)).toContain('payroll.cost-centers');

    const load403 = discovery.load();
    http.expectOne(DISCOVERY_ENDPOINT).flush(
      { message: 'Access denied' },
      { status: 403, statusText: 'Forbidden' },
    );

    expect(await load403).toBeNull();
    expect(discovery.state()).toBe('denied');
    expect(discovery.source()).toBe('none');
    expect(discovery.catalog()).toBeNull();
    expect(discovery.etag()).toBeNull();
    expect(discovery.resources()).toEqual([]);
    expect(discovery.standaloneRuleSets()).toEqual([]);
    expect(discovery.decisionInspectorTargets()).toEqual([]);
    expect(inspector.getDiscoveredTargets()).toEqual([]);
    expect(discovery.degraded()).toBeTrue();
    expect(discovery.lastError()).toBe('DISCOVERY_ACCESS_DENIED');
  });

  it('defaults staticSupplementStrategy to fallback-only (idle -> [], 200 -> remote-only, 404/503 -> supplement, 401/403 -> suppressed)', async () => {
    const supplement = createStaticSupplement();
    const { discovery, inspector, httpTesting: http } = setupTestBed({
      discoveryConfigOverride: { staticSupplement: supplement },
    });

    expect(discovery.state()).toBe('idle');
    expect(discovery.source()).toBe('none');
    expect(discovery.catalog()).toBeNull();
    expect(discovery.resources()).toEqual([]);

    // 200 OK -> remote-only (supplement entries are NOT merged)
    const load200 = discovery.load();
    http.expectOne(DISCOVERY_ENDPOINT).flush(createSampleDiscoveryResponse(), {
      status: 200,
      statusText: 'OK',
      headers: { ETag: '"digest-1"' },
    });
    await load200;
    expect(discovery.state()).toBe('ready');
    expect(discovery.source()).toBe('remote');
    expect(discovery.degraded()).toBeFalse();
    expect(discovery.resources().map((r) => r.resourceKey)).toEqual([
      'workforce.employees',
      'organization.departments',
    ]);
    expect(discovery.resources().map((r) => r.resourceKey)).not.toContain('payroll.cost-centers');
    expect(discovery.standaloneRuleSets().map((rs) => rs.ruleSetKey)).toEqual([
      'workforce.overtime-cap',
    ]);

    // 404 Not Found -> degrades onto supplement
    const load404 = discovery.load();
    http.expectOne(DISCOVERY_ENDPOINT).flush(
      { message: 'Not found' },
      { status: 404, statusText: 'Not Found' },
    );
    expect(await load404).not.toBeNull();
    expect(discovery.state()).toBe('degraded');
    expect(discovery.source()).toBe('supplement');
    expect(discovery.degraded()).toBeTrue();
    expect(discovery.lastError()).toBe('DISCOVERY_NOT_FOUND');
    expect(discovery.resources().map((r) => r.resourceKey)).toEqual([
      'payroll.cost-centers',
      'workforce.employees',
    ]);

    // 503 Service Unavailable -> degrades onto supplement
    const load503 = discovery.load();
    http.expectOne(DISCOVERY_ENDPOINT).flush(
      { message: 'Unavailable' },
      { status: 503, statusText: 'Service Unavailable' },
    );
    expect(await load503).not.toBeNull();
    expect(discovery.state()).toBe('degraded');
    expect(discovery.source()).toBe('supplement');
    expect(discovery.degraded()).toBeTrue();
    expect(discovery.lastError()).toBe('DISCOVERY_UNAVAILABLE');
    expect(discovery.resources().map((r) => r.resourceKey)).toEqual([
      'payroll.cost-centers',
      'workforce.employees',
    ]);

    // 401 Unauthorized -> suppressed fail-closed
    const load401 = discovery.load();
    http.expectOne(DISCOVERY_ENDPOINT).flush(
      { message: 'Session required' },
      { status: 401, statusText: 'Unauthorized' },
    );
    expect(await load401).toBeNull();
    expect(discovery.state()).toBe('denied');
    expect(discovery.source()).toBe('none');
    expect(discovery.catalog()).toBeNull();
    expect(discovery.resources()).toEqual([]);
    expect(inspector.getDiscoveredTargets()).toEqual([]);
    expect(discovery.degraded()).toBeTrue();
    expect(discovery.lastError()).toBe('SESSION_REQUIRED');

    // Re-warm with 200 OK, then 403 Forbidden -> suppressed fail-closed
    const rewarm200 = discovery.load();
    http.expectOne(DISCOVERY_ENDPOINT).flush(createSampleDiscoveryResponse(), {
      status: 200,
      statusText: 'OK',
      headers: { ETag: '"digest-1"' },
    });
    await rewarm200;
    expect(discovery.state()).toBe('ready');
    expect(discovery.source()).toBe('remote');

    const load403 = discovery.load();
    http.expectOne(DISCOVERY_ENDPOINT).flush(
      { message: 'Access denied' },
      { status: 403, statusText: 'Forbidden' },
    );
    expect(await load403).toBeNull();
    expect(discovery.state()).toBe('denied');
    expect(discovery.source()).toBe('none');
    expect(discovery.catalog()).toBeNull();
    expect(discovery.resources()).toEqual([]);
    expect(inspector.getDiscoveredTargets()).toEqual([]);
    expect(discovery.degraded()).toBeTrue();
    expect(discovery.lastError()).toBe('DISCOVERY_ACCESS_DENIED');
  });

  it('degrades gracefully on 404 and 503 under bare appConfig defaults (no uncaught rejection, degraded = true)', async () => {
    const { discovery, httpTesting: http } = setupTestBed();

    const load404 = discovery.load();
    http.expectOne(DISCOVERY_ENDPOINT).flush(
      { message: 'Not found' },
      { status: 404, statusText: 'Not Found' },
    );

    expect(await load404).toBeNull();
    expect(discovery.catalog()).toBeNull();
    expect(discovery.etag()).toBeNull();
    expect(discovery.resources()).toEqual([]);
    expect(discovery.degraded()).toBeTrue();
    expect(discovery.lastError()).toBe('DISCOVERY_NOT_FOUND');

    const load503 = discovery.load();
    http.expectOne(DISCOVERY_ENDPOINT).flush(
      { message: 'Service unavailable' },
      { status: 503, statusText: 'Service Unavailable' },
    );

    expect(await load503).toBeNull();
    expect(discovery.catalog()).toBeNull();
    expect(discovery.etag()).toBeNull();
    expect(discovery.resources()).toEqual([]);
    expect(discovery.degraded()).toBeTrue();
    expect(discovery.lastError()).toBe('DISCOVERY_UNAVAILABLE');
  });

  it('degrades cleanly to staticSupplement on 404 and 503 while marking degraded = true', async () => {
    const supplement = createStaticSupplement();
    const { discovery, inspector, httpTesting: http } = setupTestBed({
      discoveryConfigOverride: { staticSupplement: supplement },
    });

    // Warm with remote 200 first so remote entries initially override colliding supplement keys
    const warmPromise = discovery.load();
    http.expectOne(DISCOVERY_ENDPOINT).flush(createSampleDiscoveryResponse(), {
      status: 200,
      statusText: 'OK',
      headers: { ETag: '"digest-1"' },
    });
    await warmPromise;
    expect(discovery.findResourceByKey('workforce.employees')?.title).toBe('Employees');
    expect(discovery.degraded()).toBeFalse();

    // 404 clears remote catalog & ETag and surfaces staticSupplement cleanly
    const load404 = discovery.load();
    http.expectOne(DISCOVERY_ENDPOINT).flush(
      { message: 'Endpoint not enabled' },
      { status: 404, statusText: 'Not Found' },
    );

    const degraded404 = await load404;
    expect(degraded404).not.toBeNull();
    expect(discovery.degraded()).toBeTrue();
    expect(discovery.lastError()).toBe('DISCOVERY_NOT_FOUND');
    expect(discovery.etag()).toBeNull();
    expect(discovery.findResourceByKey('workforce.employees')?.title).toBe(
      'Employees (Fallback)',
    );
    expect(discovery.findResourceByKey('organization.departments')).toBeUndefined();
    expect(discovery.resources().map((r) => r.resourceKey)).toEqual([
      'payroll.cost-centers',
      'workforce.employees',
    ]);
    expect(discovery.standaloneRuleSets().map((rs) => rs.ruleSetKey)).toEqual([
      'payroll.supplement-policy',
    ]);
    expect(inspector.getDiscoveredTargets().map((t) => t.ruleSetKey)).toEqual([
      'workforce.employee-eligibility-fallback',
      'payroll.supplement-policy',
    ]);

    // 503 preserves graceful staticSupplement degradation
    const load503 = discovery.load();
    http.expectOne(DISCOVERY_ENDPOINT).flush(
      { message: 'Upstream down' },
      { status: 503, statusText: 'Service Unavailable' },
    );

    const degraded503 = await load503;
    expect(degraded503).not.toBeNull();
    expect(discovery.degraded()).toBeTrue();
    expect(discovery.lastError()).toBe('DISCOVERY_UNAVAILABLE');
    expect(discovery.etag()).toBeNull();
    expect(discovery.resources().map((r) => r.resourceKey)).toEqual([
      'payroll.cost-centers',
      'workforce.employees',
    ]);
  });

  it('invalidates cached discovery on tenant/context switch and discards late in-flight responses across A -> B -> A', async () => {
    const contextA = createReadyContext('tenant-a', 'ctx-a-1');
    const contextB = createReadyContext('tenant-b', 'ctx-b-1');

    const { discovery, runtimeContext, httpTesting: http } = setupTestBed({
      enterpriseRuntimeContext: contextA,
    });

    // 1. Load under Tenant A
    const loadA = discovery.load();
    const reqA = http.expectOne(DISCOVERY_ENDPOINT);
    expect(reqA.request.headers.get('X-Tenant-ID')).toBe('tenant-a');
    expect(reqA.request.headers.get('X-Praxis-Context-Version')).toBe('ctx-a-1');
    reqA.flush(createSampleDiscoveryResponse({ catalogDigest: 'digest-a' }), {
      status: 200,
      statusText: 'OK',
      headers: { ETag: '"etag-a"' },
    });
    await loadA;
    expect(discovery.catalogDigest()).toBe('digest-a');
    expect(discovery.etag()).toBe('"etag-a"');

    // 2. Switch to Tenant B -> invalidates cached catalog and ETag immediately
    runtimeContext.adoptConfirmedContext(contextB);
    expect(discovery.catalog()).toBeNull();
    expect(discovery.etag()).toBeNull();
    expect(discovery.resources()).toEqual([]);

    // 3. Switch back to Tenant A, start an in-flight request, then switch A -> B -> A
    runtimeContext.adoptConfirmedContext(contextA);
    const staleInFlightPromise = discovery.load();
    const staleReqA1 = http.expectOne(DISCOVERY_ENDPOINT);
    expect(staleReqA1.request.headers.get('X-Tenant-ID')).toBe('tenant-a');
    expect(staleReqA1.request.headers.has('If-None-Match')).toBeFalse();

    // Rapid context transitions A -> B -> A while staleReqA1 is still pending
    runtimeContext.adoptConfirmedContext(contextB);
    runtimeContext.adoptConfirmedContext(contextA);

    // Late response arrives for staleReqA1 -> must be discarded even though active scope is A again
    staleReqA1.flush(
      createSampleDiscoveryResponse({ catalogDigest: 'stale-digest-a' }),
      {
        status: 200,
        statusText: 'OK',
        headers: { ETag: '"stale-etag-a"' },
      },
    );

    expect(await staleInFlightPromise).toBeNull();
    expect(discovery.catalog()).toBeNull();
    expect(discovery.etag()).toBeNull();
    expect(discovery.resources()).toEqual([]);

    // Fresh load in scope A succeeds cleanly
    const freshLoadPromise = discovery.load();
    const freshReqA2 = http.expectOne(DISCOVERY_ENDPOINT);
    expect(freshReqA2.request.headers.get('X-Tenant-ID')).toBe('tenant-a');
    expect(freshReqA2.request.headers.has('If-None-Match')).toBeFalse();
    freshReqA2.flush(
      createSampleDiscoveryResponse({ catalogDigest: 'fresh-digest-a' }),
      {
        status: 200,
        statusText: 'OK',
        headers: { ETag: '"fresh-etag-a"' },
      },
    );

    const freshCatalog = await freshLoadPromise;
    expect(freshCatalog?.catalogDigest).toBe('fresh-digest-a');
    expect(discovery.catalogDigest()).toBe('fresh-digest-a');
    expect(discovery.etag()).toBe('"fresh-etag-a"');
  });
});
