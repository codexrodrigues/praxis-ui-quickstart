import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import {
  PRAXIS_RUNTIME_DISCOVERY_SCHEMA_VERSION,
  PraxisRuntimeDiscoveryService,
  SchemaMetadataClient,
  providePraxisTestingDefaults,
  type RuntimeDiscoveryResponse,
} from '@praxisui/core';
import { providePraxisCharts, providePraxisChartsI18n } from '@praxisui/charts';
import { providePraxisDynamicFormMetadata } from '@praxisui/dynamic-form';
import { providePraxisTableMetadata } from '@praxisui/table';
import { appConfig } from '../app.config';
import { TableExamplePageComponent } from './table-example-page.component';

function buildSampleDiscoveryPayload(): RuntimeDiscoveryResponse {
  return {
    schemaVersion: PRAXIS_RUNTIME_DISCOVERY_SCHEMA_VERSION,
    generatedAt: '2026-12-30T03:00:00Z',
    catalogDigest: 'digest-table-route',
    resources: [
      {
        resourceKey: 'human-resources.funcionarios',
        resourcePath: 'human-resources/funcionarios',
        title: 'Employees',
        description: 'Workforce directory resource',
        domainGroup: 'human-resources',
        icon: 'badge',
        capabilities: {
          canCreate: true,
          canUpdate: true,
          canDelete: true,
          canExport: true,
          canStats: true,
          canBulk: true,
        },
        surfaces: [
          {
            id: 'hero-profile',
            title: 'Employee 360',
            kind: 'READ_PROJECTION',
            scope: 'ITEM',
          },
          {
            id: 'payroll-history',
            title: 'Payroll History',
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
            description: 'Validates hiring eligibility',
            keywords: ['eligibility'],
          },
        ],
      },
    ],
    standaloneRuleSets: [
      {
        ruleSetKey: 'workforce.overtime-cap',
        resourceKey: null,
        title: 'Overtime Cap',
        description: 'Standalone overtime rule set',
        domainGroup: 'human-resources',
        operationKeys: ['evaluate'],
        keywords: ['overtime'],
      },
    ],
  };
}

function buildEmployeeFilteredSchema(): Record<string, unknown> {
  return {
    type: 'object',
    title: 'Employees Directory',
    'x-ui': {
      resource: {
        title: 'Employee Dossier',
        icon: 'badge',
        idField: 'id',
        identity: {
          keyField: 'codigo',
          titleField: 'nomeCompleto',
          subtitleField: 'cargoNome',
          metadataFields: ['departamentoNome'],
        },
      },
      calculationMemory: {
        type: 'calculationMemory',
        title: 'Monthly Payroll Summary',
        trails: [
          {
            id: 'net-pay',
            title: 'Net Compensation',
            baseLabel: 'Gross Salary',
            baseExpr: 'row.salario',
            resultLabel: 'Net Pay',
            resultExpr: 'row.salario',
          },
        ],
      },
    },
    properties: {
      codigo: {
        type: 'string',
        'x-ui': { label: 'Code', group: 'Employment' },
      },
      nomeCompleto: {
        type: 'string',
        'x-ui': { label: 'Full Name', group: 'Employment' },
      },
      cargoNome: {
        type: 'string',
        'x-ui': { label: 'Role', group: 'Employment' },
      },
      departamentoNome: {
        type: 'string',
        'x-ui': { label: 'Department', group: 'Employment' },
      },
      situacao: {
        type: 'string',
        'x-ui': {
          label: 'Status',
          quickViewVisible: true,
          quickViewOrder: 1,
          group: 'Employment',
          optionItems: [
            { value: 'ATIVO', label: 'Active', icon: 'verified', tone: 'success' },
          ],
        },
      },
      salario: {
        type: 'number',
        'x-ui': { label: 'Base Salary', format: 'currency', group: 'Compensation' },
      },
    },
  };
}

describe('TableExamplePageComponent · Live Runtime Discovery & Drawer Hydration', () => {
  let fixture: ComponentFixture<TableExamplePageComponent> | null = null;

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    fixture?.destroy();
    fixture = null;
    localStorage.clear();
  });

  it('loads PraxisRuntimeDiscoveryService and hydrates PraxisAnalyticalDrawerSchema via SchemaMetadataClient', async () => {
    spyOn(window, 'fetch').and.rejectWith(
      new Error('Unexpected network fetch in TestBed'),
    );
    const getSchemaSpy = jasmine.createSpy('getSchema').and.resolveTo({
      schema: buildEmployeeFilteredSchema(),
      schemaHash: 'hash-funcionarios-v1',
    });

    await TestBed.configureTestingModule({
      imports: [TableExamplePageComponent],
      providers: [
        ...(appConfig.providers ?? []),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        ...providePraxisTestingDefaults(),
        providePraxisDynamicFormMetadata(),
        providePraxisTableMetadata(),
        ...providePraxisCharts(),
        ...providePraxisChartsI18n({ locale: 'en-US', fallbackLocale: 'en-US' }),
        {
          provide: SchemaMetadataClient,
          useValue: { getSchema: getSchemaSpy },
        },
      ],
    }).compileComponents();

    const httpTesting = TestBed.inject(HttpTestingController);
    const runtimeDiscovery = TestBed.inject(PraxisRuntimeDiscoveryService);
    fixture = TestBed.createComponent(TableExamplePageComponent);
    fixture.detectChanges();

    const discoveryReqs = httpTesting.match((req) =>
      req.url.endsWith('/praxis/runtime/discovery'),
    );
    expect(discoveryReqs.length).toBe(1);
    discoveryReqs[0].flush(buildSampleDiscoveryPayload(), {
      status: 200,
      statusText: 'OK',
      headers: { ETag: '"digest-table-route"' },
    });

    await new Promise((resolve) => setTimeout(resolve, 20));
    fixture.detectChanges();

    expect(getSchemaSpy).toHaveBeenCalledTimes(1);
    const callArgs = getSchemaSpy.calls.mostRecent().args[0];
    expect(callArgs.baseUrl).toContain('/schemas/filtered');
    expect(callArgs.path).toBe('/api/human-resources/funcionarios/filter');
    expect(callArgs.operation).toBe('post');
    expect(callArgs.schemaType).toBe('response');

    expect(runtimeDiscovery.catalogDigest()).toBe('digest-table-route');

    const root = fixture.nativeElement as HTMLElement;
    expect(
      root.querySelector('[data-testid="discovery-resources-count"]')?.textContent?.trim(),
    ).toBe('1');
    expect(
      root.querySelector('[data-testid="discovery-rulesets-count"]')?.textContent?.trim(),
    ).toBe('1');
    expect(
      root.querySelector('[data-testid="discovery-targets-count"]')?.textContent?.trim(),
    ).toBe('2');
    expect(
      root.querySelector('[data-testid="discovery-digest"]')?.textContent?.trim(),
    ).toBe('digest-table-route');
    expect(
      root.querySelector('[data-testid="discovery-matched-resource"]')?.textContent,
    ).toContain('human-resources.funcionarios');

    const drawerSummary = root.querySelector('[data-testid="hydrated-drawer-summary"]');
    expect(drawerSummary).not.toBeNull();
    expect(drawerSummary?.textContent).toContain('Employee Dossier');
    expect(drawerSummary?.textContent).toContain('row.nomeCompleto');
    expect(
      root.querySelector('[data-testid="hydrated-drawer-calc-memory"]')?.textContent,
    ).toContain('Monthly Payroll Summary');

    const tabLabels = Array.from(
      root.querySelectorAll('[data-testid="hydrated-drawer-tab"] .drawer-tab-chip__label'),
    ).map((el) => el.textContent?.trim());
    expect(tabLabels.length).toBeGreaterThanOrEqual(2);
    expect(tabLabels).toContain('Executive Summary');
    expect(tabLabels).toContain('Compensation');
  });

  it('degrades cleanly when SchemaMetadataClient fails and when runtime discovery returns 403', async () => {
    spyOn(window, 'fetch').and.rejectWith(
      new Error('Unexpected network fetch in TestBed'),
    );
    const getSchemaSpy = jasmine
      .createSpy('getSchema')
      .and.rejectWith(new Error('Schema endpoint offline'));

    await TestBed.configureTestingModule({
      imports: [TableExamplePageComponent],
      providers: [
        ...(appConfig.providers ?? []),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        ...providePraxisTestingDefaults(),
        providePraxisDynamicFormMetadata(),
        providePraxisTableMetadata(),
        ...providePraxisCharts(),
        ...providePraxisChartsI18n({ locale: 'en-US', fallbackLocale: 'en-US' }),
        {
          provide: SchemaMetadataClient,
          useValue: { getSchema: getSchemaSpy },
        },
      ],
    }).compileComponents();

    const httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TableExamplePageComponent);
    fixture.detectChanges();

    const discoveryReqs = httpTesting.match((req) =>
      req.url.endsWith('/praxis/runtime/discovery'),
    );
    expect(discoveryReqs.length).toBe(1);
    discoveryReqs[0].flush(
      { code: 'DISCOVERY_ACCESS_DENIED' },
      { status: 403, statusText: 'Forbidden' },
    );

    await new Promise((resolve) => setTimeout(resolve, 20));
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(
      root.querySelector('[data-testid="discovery-error"]')?.textContent,
    ).toContain('DISCOVERY_ACCESS_DENIED');
    expect(
      root.querySelector('[data-testid="hydrated-drawer-error"]')?.textContent,
    ).toContain('Schema endpoint offline');
  });

  it('handles empty/null schema, empty discovery catalog, 503 degradation, and refresh clicks without uncaught rejections', async () => {
    spyOn(window, 'fetch').and.rejectWith(
      new Error('Unexpected network fetch in TestBed'),
    );
    const getSchemaSpy = jasmine
      .createSpy('getSchema')
      .and.returnValues(
        Promise.resolve({ schema: null, schemaHash: 'empty-v1' }),
        Promise.resolve({ schema: buildEmployeeFilteredSchema(), schemaHash: 'full-v2' }),
      );

    await TestBed.configureTestingModule({
      imports: [TableExamplePageComponent],
      providers: [
        ...(appConfig.providers ?? []),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        ...providePraxisTestingDefaults(),
        providePraxisDynamicFormMetadata(),
        providePraxisTableMetadata(),
        ...providePraxisCharts(),
        ...providePraxisChartsI18n({ locale: 'en-US', fallbackLocale: 'en-US' }),
        {
          provide: SchemaMetadataClient,
          useValue: { getSchema: getSchemaSpy },
        },
      ],
    }).compileComponents();

    const httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TableExamplePageComponent);
    fixture.detectChanges();

    const initialDiscovery = httpTesting.expectOne((req) =>
      req.url.endsWith('/praxis/runtime/discovery'),
    );
    initialDiscovery.flush({
      schemaVersion: PRAXIS_RUNTIME_DISCOVERY_SCHEMA_VERSION,
      generatedAt: '2026-12-30T03:00:00Z',
      catalogDigest: 'empty-digest',
      resources: [],
      standaloneRuleSets: [],
    });

    await new Promise((resolve) => setTimeout(resolve, 20));
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(
      root.querySelector('[data-testid="discovery-resources-count"]')?.textContent?.trim(),
    ).toBe('0');
    expect(
      root.querySelector('[data-testid="discovery-matched-resource"]'),
    ).toBeNull();
    expect(
      root.querySelector('[data-testid="hydrated-drawer-summary"]'),
    ).not.toBeNull();
    expect(
      root.querySelectorAll('[data-testid="hydrated-drawer-tab"]').length,
    ).toBe(0);

    // Trigger explicit refresh buttons: discovery fails 503 while schema hydrates v2 cleanly
    (root.querySelector('[data-testid="refresh-runtime-discovery-btn"]') as HTMLButtonElement)?.click();
    (root.querySelector('[data-testid="refresh-drawer-hydration-btn"]') as HTMLButtonElement)?.click();

    const refreshDiscovery = httpTesting.expectOne((req) =>
      req.url.endsWith('/praxis/runtime/discovery'),
    );
    refreshDiscovery.flush(
      { message: 'Unavailable' },
      { status: 503, statusText: 'Service Unavailable' },
    );

    await new Promise((resolve) => setTimeout(resolve, 20));
    fixture.detectChanges();

    expect(
      root.querySelector('[data-testid="discovery-error"]')?.textContent,
    ).toContain('DISCOVERY_UNAVAILABLE');
    expect(
      root.querySelectorAll('[data-testid="hydrated-drawer-tab"]').length,
    ).toBeGreaterThanOrEqual(2);
  });
});
