import { OverlayContainer } from '@angular/cdk/overlay';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  extractAnalyticalDrawerValueMaps,
  hydrateAnalyticalDrawerSchemaFromMetadata,
  type PraxisAnalyticalDrawerCalculationMemoryContent,
  type PraxisAnalyticalDrawerPropertyItem,
  type PraxisAnalyticalDrawerSchema,
  providePraxisTestingDefaults,
  type TableDetailCardGridNode,
  type TableDrawerConfig,
} from '@praxisui/core';
import {
  AnalyticalDrawerRegistryService,
  PraxisAnalyticalDrawerComponent,
  providePraxisAnalyticalDrawerSchemas,
} from '@praxisui/table';
import { appConfig } from './app.config';

interface WorkforceCompensationRow {
  readonly id: number;
  readonly employeeCode: string;
  readonly fullName: string;
  readonly roleTitle: string;
  readonly departmentName: string;
  readonly hireDate: string;
  readonly employmentStatus: string;
  readonly contractRegime: string;
  readonly grossSalary: number;
  readonly withholdingDeduction: number;
  readonly netCompensation: number;
  readonly goalCompletionRate: number;
}

function buildWorkforceFilteredResponseSchema(): Record<string, unknown> {
  return {
    type: 'object',
    title: 'Workforce Compensation Record',
    'x-ui': {
      resource: {
        title: 'Workforce Compensation Dossier',
        icon: 'badge',
        idField: 'id',
        identity: {
          keyField: 'employeeCode',
          titleField: 'fullName',
          subtitleField: 'roleTitle',
          metadataFields: ['departmentName', 'hireDate'],
        },
      },
      calculationMemory: {
        type: 'calculationMemory',
        title: 'Monthly Net Compensation Trail',
        trails: [
          {
            id: 'net-compensation-trail',
            title: 'Net Payroll Calculation',
            baseLabel: 'Gross Base Salary',
            baseExpr: 'row.grossSalary',
            baseFormat: 'currency:USD',
            deductionLabel: 'Statutory Withholding',
            deductionExpr: 'row.withholdingDeduction',
            deductionFormat: 'currency:USD',
            resultLabel: 'Net Compensation',
            resultExpr: 'row.netCompensation',
            resultFormat: 'currency:USD',
            legalBasis: 'Workforce Compensation Policy § 4.2 · Statutory Withholding Schedule',
          },
        ],
      },
    },
    properties: {
      id: {
        type: 'integer',
        'x-ui': {
          label: 'ID',
          hidden: true,
        },
      },
      employeeCode: {
        type: 'string',
        'x-ui': {
          label: 'Employee Code',
          icon: 'fingerprint',
          group: 'Employment',
        },
      },
      fullName: {
        type: 'string',
        'x-ui': {
          label: 'Full Name',
          icon: 'person',
          group: 'Employment',
        },
      },
      roleTitle: {
        type: 'string',
        'x-ui': {
          label: 'Role Title',
          icon: 'work',
          group: 'Employment',
        },
      },
      departmentName: {
        type: 'string',
        'x-ui': {
          label: 'Department',
          icon: 'apartment',
          group: 'Employment',
        },
      },
      hireDate: {
        type: 'string',
        format: 'date',
        'x-ui': {
          label: 'Hire Date',
          controlType: 'date_picker',
          icon: 'event',
          group: 'Employment',
        },
      },
      employmentStatus: {
        type: 'string',
        'x-ui': {
          label: 'Employment Status',
          controlType: 'select',
          quickViewVisible: true,
          quickViewOrder: 1,
          group: 'Employment',
          optionItems: [
            {
              value: 'ACTIVE_PAYROLL',
              label: 'Active on Payroll',
              icon: 'verified_user',
              tone: 'success',
            },
            {
              value: 'PARENTAL_LEAVE',
              label: 'Parental Leave',
              icon: 'family_restroom',
              tone: 'info',
            },
            {
              value: 'SUSPENDED',
              label: 'Temporarily Suspended',
              icon: 'pause_circle',
              tone: 'warning',
            },
          ],
        },
      },
      contractRegime: {
        type: 'string',
        enum: ['FULL_TIME', 'PART_TIME_CONTRACT'],
        'x-ui': {
          label: 'Contract Regime',
          group: 'Compensation',
        },
      },
      grossSalary: {
        type: 'number',
        'x-ui': {
          label: 'Gross Salary',
          format: 'currency',
          group: 'Compensation',
        },
      },
      withholdingDeduction: {
        type: 'number',
        'x-ui': {
          label: 'Statutory Withholding',
          format: 'currency',
          group: 'Compensation',
        },
      },
      netCompensation: {
        type: 'number',
        'x-ui': {
          label: 'Net Compensation',
          format: 'currency',
          group: 'Compensation',
        },
      },
      goalCompletionRate: {
        type: 'number',
        'x-ui': {
          label: 'Goal Attainment',
          group: 'Performance',
          microVisualization: {
            kind: 'bullet',
            valueExpr: 'row.goalCompletionRate',
            targetExpr: '100',
            thresholds: [
              { max: 60, tone: 'warning', label: 'Below target' },
              { min: 60, tone: 'success', label: 'On track' },
            ],
          },
        },
      },
    },
  };
}

function isCardGridNode(content: unknown): content is TableDetailCardGridNode {
  return (
    content !== null &&
    typeof content === 'object' &&
    !Array.isArray(content) &&
    (content as { type?: unknown }).type === 'cardGrid' &&
    Array.isArray((content as { cards?: unknown }).cards)
  );
}

function isCalculationMemoryContent(
  value: unknown,
): value is PraxisAnalyticalDrawerCalculationMemoryContent {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (value as { type?: unknown }).type === 'calculationMemory'
  );
}

describe('PraxisAnalyticalDrawerComponent · Metadata-Driven Hydration Integration (Slice 1)', () => {
  let fixture: ComponentFixture<PraxisAnalyticalDrawerComponent> | null = null;
  let overlayContainer: OverlayContainer | null = null;
  let httpTesting: HttpTestingController | null = null;

  const sampleEmployee: WorkforceCompensationRow = {
    id: 401,
    employeeCode: 'WF-2041',
    fullName: 'Elena Vance',
    roleTitle: 'Principal Compensation Analyst',
    departmentName: 'People Operations',
    hireDate: '2022-03-14',
    employmentStatus: 'ACTIVE_PAYROLL',
    contractRegime: 'FULL_TIME',
    grossSalary: 9500,
    withholdingDeduction: 2150,
    netCompensation: 7350,
    goalCompletionRate: 88,
  };

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    fixture?.destroy();
    fixture = null;
    if (overlayContainer) {
      const containerEl = overlayContainer.getContainerElement();
      expect(containerEl.querySelector('[data-testid="analytical-drawer-panel"]')).toBeNull();
      overlayContainer = null;
    }
    httpTesting?.verify();
    httpTesting = null;
  });

  it('hydrates analytical drawer schema and option/enum value maps purely from /schemas/filtered metadata', () => {
    const filteredSchema = buildWorkforceFilteredResponseSchema();

    const extractedMaps = extractAnalyticalDrawerValueMaps(filteredSchema);
    expect(extractedMaps.valueMapsByField['employmentStatus']).toEqual({
      ACTIVE_PAYROLL: 'Active on Payroll',
      PARENTAL_LEAVE: 'Parental Leave',
      SUSPENDED: 'Temporarily Suspended',
    });
    expect(extractedMaps.optionBadgesByField['employmentStatus']?.['ACTIVE_PAYROLL']).toEqual({
      value: 'ACTIVE_PAYROLL',
      label: 'Active on Payroll',
      icon: 'verified_user',
      tone: 'success',
    });
    expect(extractedMaps.valueMapsByField['contractRegime']).toEqual({
      FULL_TIME: 'Full Time',
      PART_TIME_CONTRACT: 'Part Time Contract',
    });

    const hydratedSchema: PraxisAnalyticalDrawerSchema =
      hydrateAnalyticalDrawerSchemaFromMetadata(filteredSchema);

    expect(hydratedSchema.kind).toBe('praxis.analytical-drawer.schema');
    expect(hydratedSchema.titleExpr).toBe('row.fullName');
    expect(hydratedSchema.subtitleExpr).toBe('row.roleTitle');
    expect(hydratedSchema.icon).toBe('badge');
    expect(hydratedSchema.classificationPill).toBe('Workforce Compensation Dossier');

    expect(isCalculationMemoryContent(hydratedSchema.calculationMemory)).toBeTrue();
    if (isCalculationMemoryContent(hydratedSchema.calculationMemory)) {
      expect(hydratedSchema.calculationMemory.title).toBe('Monthly Net Compensation Trail');
      expect(hydratedSchema.calculationMemory.trails?.length).toBe(1);
      const trail = hydratedSchema.calculationMemory.trails?.[0];
      expect(trail?.id).toBe('net-compensation-trail');
      expect(trail?.title).toBe('Net Payroll Calculation');
      expect(trail?.baseExpr).toBe('row.grossSalary');
      expect(trail?.deductionExpr).toBe('row.withholdingDeduction');
      expect(trail?.resultExpr).toBe('row.netCompensation');
      expect(trail?.legalBasis).toBe(
        'Workforce Compensation Policy § 4.2 · Statutory Withholding Schedule',
      );
    }

    const executiveTab = hydratedSchema.tabs?.find((tab) => tab.id === 'resumo-executivo');
    expect(executiveTab).toBeDefined();
    expect(isCardGridNode(executiveTab?.content)).toBeTrue();
    if (executiveTab && isCardGridNode(executiveTab.content)) {
      const summaryCard = executiveTab.content.cards[0];
      expect(summaryCard).toBeDefined();
      const metricItems = summaryCard.content as unknown as PraxisAnalyticalDrawerPropertyItem[];
      expect(metricItems[0]?.field).toBe('employmentStatus');
      expect(metricItems[0]?.valueMap).toEqual({
        ACTIVE_PAYROLL: 'Active on Payroll',
        PARENTAL_LEAVE: 'Parental Leave',
        SUSPENDED: 'Temporarily Suspended',
      });
      expect(metricItems[0]?.optionBadges?.['ACTIVE_PAYROLL']).toEqual({
        value: 'ACTIVE_PAYROLL',
        label: 'Active on Payroll',
        icon: 'verified_user',
        tone: 'success',
      });
      expect(metricItems.map((item) => item.field)).toContain('departmentName');
      expect(metricItems.map((item) => item.field)).toContain('hireDate');
    }

    const compensationTab = hydratedSchema.tabs?.find((tab) => tab.id === 'group-compensation');
    expect(compensationTab).toBeDefined();
    expect(Array.isArray(compensationTab?.content)).toBeTrue();
    if (compensationTab && Array.isArray(compensationTab.content)) {
      const regimeItem = (compensationTab.content as PraxisAnalyticalDrawerPropertyItem[]).find(
        (item) => item.field === 'contractRegime',
      );
      expect(regimeItem?.valueMap).toEqual({
        FULL_TIME: 'Full Time',
        PART_TIME_CONTRACT: 'Part Time Contract',
      });
    }
  });

  it('renders @ResourceIdentity title, x-ui.optionItems badge with tone/icon/label, and calculation memory in OverlayContainer via [drawerConfig]', async () => {
    const filteredSchema = buildWorkforceFilteredResponseSchema();
    const hydratedSchema = hydrateAnalyticalDrawerSchemaFromMetadata(filteredSchema);
    const drawerConfig: TableDrawerConfig = {
      enabled: true,
      schema: hydratedSchema,
    };

    await TestBed.configureTestingModule({
      imports: [PraxisAnalyticalDrawerComponent],
      providers: [
        ...(appConfig.providers ?? []),
        provideNoopAnimations(),
        provideHttpClientTesting(),
        ...providePraxisTestingDefaults(),
      ],
    }).compileComponents();

    overlayContainer = TestBed.inject(OverlayContainer);
    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PraxisAnalyticalDrawerComponent);

    fixture.componentRef.setInput('drawerConfig', drawerConfig);
    fixture.componentRef.setInput('row', sampleEmployee);
    fixture.componentRef.setInput('isOpen', true);
    fixture.detectChanges();
    TestBed.flushEffects();
    fixture.detectChanges();

    const containerEl = overlayContainer.getContainerElement();

    const titleEl = containerEl.querySelector('[data-testid="analytical-drawer-title"]');
    expect(titleEl?.textContent?.trim()).toBe('Elena Vance');

    const subtitleEl = containerEl.querySelector('[data-testid="analytical-drawer-subtitle"]');
    expect(subtitleEl?.textContent?.trim()).toBe('Principal Compensation Analyst');

    const badgeEl = containerEl.querySelector('[data-testid="analytical-drawer-option-badge"]');
    expect(badgeEl).not.toBeNull();
    expect(badgeEl?.getAttribute('data-tone')).toBe('success');
    expect(badgeEl?.querySelector('.material-symbols-outlined')?.textContent?.trim()).toBe(
      'verified_user',
    );
    expect(badgeEl?.textContent).toContain('Active on Payroll');
    expect(badgeEl?.textContent).not.toContain('ACTIVE_PAYROLL');

    const calcMemoryEl = containerEl.querySelector(
      '[data-testid="analytical-drawer-calculation-memory"]',
    );
    expect(calcMemoryEl).not.toBeNull();
    expect(
      calcMemoryEl?.querySelector('[data-testid="calculation-memory-section-title"]')?.textContent?.trim(),
    ).toBe('Monthly Net Compensation Trail');
    expect(
      calcMemoryEl?.querySelector('[data-testid="calculation-memory-title"]')?.textContent?.trim(),
    ).toBe('Net Payroll Calculation');
    expect(
      calcMemoryEl?.querySelector('[data-testid="calculation-memory-legal-basis"]')?.textContent,
    ).toContain('Workforce Compensation Policy § 4.2 · Statutory Withholding Schedule');

    const stepValuesText = Array.from(
      calcMemoryEl?.querySelectorAll('[data-testid="calculation-step-value"]') ?? [],
    )
      .map((el) => el.textContent?.trim() ?? '')
      .join(' | ');
    expect(stepValuesText).toMatch(/9[.,]500/);
    expect(stepValuesText).toMatch(/2[.,]150/);
    expect(stepValuesText).toMatch(/7[.,]350/);

    // Verify dynamic row switching re-evaluates option badge tone/icon/label from metadata maps
    fixture.componentRef.setInput('row', {
      ...sampleEmployee,
      id: 402,
      employeeCode: 'WF-2042',
      fullName: 'Marcus Chen',
      employmentStatus: 'PARENTAL_LEAVE',
    });
    fixture.detectChanges();
    TestBed.flushEffects();
    fixture.detectChanges();

    expect(
      containerEl.querySelector('[data-testid="analytical-drawer-title"]')?.textContent?.trim(),
    ).toBe('Marcus Chen');
    const updatedBadgeEl = containerEl.querySelector(
      '[data-testid="analytical-drawer-option-badge"]',
    );
    expect(updatedBadgeEl?.getAttribute('data-tone')).toBe('info');
    expect(updatedBadgeEl?.querySelector('.material-symbols-outlined')?.textContent?.trim()).toBe(
      'family_restroom',
    );
    expect(updatedBadgeEl?.textContent).toContain('Parental Leave');
    expect(updatedBadgeEl?.textContent).not.toContain('PARENTAL_LEAVE');
  });

  it('resolves hydrated schema registered via providePraxisAnalyticalDrawerSchemas and AnalyticalDrawerRegistryService', async () => {
    const filteredSchema = buildWorkforceFilteredResponseSchema();
    const hydratedSchema = hydrateAnalyticalDrawerSchemaFromMetadata(filteredSchema);

    await TestBed.configureTestingModule({
      imports: [PraxisAnalyticalDrawerComponent],
      providers: [
        ...(appConfig.providers ?? []),
        provideNoopAnimations(),
        provideHttpClientTesting(),
        ...providePraxisTestingDefaults(),
        providePraxisAnalyticalDrawerSchemas({
          'workforce/employees': hydratedSchema,
        }),
      ],
    }).compileComponents();

    const registry = TestBed.inject(AnalyticalDrawerRegistryService);
    expect(registry.getByResource('workforce/employees')).toEqual(hydratedSchema);

    overlayContainer = TestBed.inject(OverlayContainer);
    httpTesting = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PraxisAnalyticalDrawerComponent);

    fixture.componentRef.setInput('resourcePath', 'workforce/employees');
    fixture.componentRef.setInput('row', sampleEmployee);
    fixture.componentRef.setInput('isOpen', true);
    fixture.detectChanges();
    TestBed.flushEffects();
    fixture.detectChanges();

    const containerEl = overlayContainer.getContainerElement();
    expect(
      containerEl.querySelector('[data-testid="analytical-drawer-title"]')?.textContent?.trim(),
    ).toBe('Elena Vance');

    const badgeEl = containerEl.querySelector('[data-testid="analytical-drawer-option-badge"]');
    expect(badgeEl?.getAttribute('data-tone')).toBe('success');
    expect(badgeEl?.querySelector('.material-symbols-outlined')?.textContent?.trim()).toBe(
      'verified_user',
    );
    expect(badgeEl?.textContent).toContain('Active on Payroll');

    const calcMemoryEl = containerEl.querySelector(
      '[data-testid="analytical-drawer-calculation-memory"]',
    );
    expect(
      calcMemoryEl?.querySelector('[data-testid="calculation-memory-title"]')?.textContent?.trim(),
    ).toBe('Net Payroll Calculation');
  });
});
