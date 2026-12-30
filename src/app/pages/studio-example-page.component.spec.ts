import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import {
  buildGovernedPageTarget,
  type EnterpriseRuntimeContext,
  type PageCatalogEntry,
  providePraxisTestingDefaults,
} from '@praxisui/core';
import {
  GOVERNED_PAGE_CAPABILITY_KEYS,
  GovernedPagesFacade,
  type GovernedPagePersistenceAdapter,
  providePraxisGovernedPages,
} from '@praxisui/page-builder';
import { BehaviorSubject } from 'rxjs';
import { appConfig } from '../app.config';
import { StudioExamplePageComponent } from './studio-example-page.component';

function createCorporateReadyContext(capabilities: readonly string[]): EnterpriseRuntimeContext {
  return {
    schemaVersion: 'praxis.enterprise-runtime-context/v1',
    state: 'ready',
    selectionVersion: 'sel-studio-1',
    user: {
      userId: 'studio-author-1',
      displayName: 'Studio Author',
      resolvedFromServerPrincipal: true,
    },
    effectiveContext: {
      contextVersion: 'ctx-studio-1',
      activeTenant: {
        tenantId: 'enterprise-hr',
        label: 'Enterprise HR',
        active: true,
      },
      activeOrganizationId: 'org-hr',
      environment: 'prod',
      locale: 'en-US',
      timezone: 'UTC',
      activeProfileId: 'profile-studio',
      activeModuleKey: 'workforce',
      capabilities: [...capabilities],
      authorities: ['ROLE_PAGE_AUTHOR'],
    },
    reasonCode: null,
    resolvedAt: '2026-12-30T03:00:00Z',
  };
}

describe('StudioExamplePageComponent · GovernedPagesFacade Wiring', () => {
  let fixture: ComponentFixture<StudioExamplePageComponent> | null = null;

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    fixture?.destroy();
    fixture = null;
    localStorage.clear();
  });

  it('injects GovernedPagesFacade, loads governed catalog, and visibly surfaces capabilities and workflow status', async () => {
    const fetchSpy = spyOn(window, 'fetch').and.rejectWith(
      new Error('Unexpected network fetch in TestBed'),
    );
    const paramMap$ = new BehaviorSubject(convertToParamMap({ studioKey: 'workspace' }));

    const pageId = '11111111-1111-4111-8111-111111111111';
    const target = buildGovernedPageTarget(pageId);
    const head = {
      rootTarget: target,
      activeReleaseRef: 'rel-1',
      headEtag: '"head-1"',
      updatedAt: '2026-12-30T03:00:00Z',
    };
    const sampleCatalog: PageCatalogEntry[] = [
      {
        pageId,
        rootTarget: target,
        route: `/pages/${pageId}`,
        title: 'Workforce Overview',
        icon: 'dashboard',
        head,
      },
    ];

    const persistenceMock: GovernedPagePersistenceAdapter = {
      mode: 'corporate',
      readPageCatalog: jasmine.createSpy('readPageCatalog').and.resolveTo({
        schemaVersion: 'praxis.page-catalog/v1',
        items: sampleCatalog,
        contextVersion: 'ctx-studio-1',
        receiptEtag: '"catalog-v1"',
        nextCursor: null,
        resolvedAt: '2026-12-30T03:00:00Z',
      }),
      readPublishedPage: jasmine.createSpy('readPublishedPage').and.resolveTo({
        body: {
          schemaVersion: 'praxis.published-page/v1',
          pageId,
          route: `/pages/${pageId}`,
          document: {
            kind: 'praxis.dynamic-page.editor',
            version: 1,
            config: {
              definition: { widgets: [] },
              presentation: {
                title: 'Workforce Overview',
                icon: 'dashboard',
              },
              navigation: [],
            },
          },
          contextVersion: 'ctx-studio-1',
          receiptEtag: '"pub-1"',
          head,
          copySource: {
            kind: 'published-page',
            pageId,
            releaseId: 'rel-1',
            revisionId: 'rev-1',
          },
          resolvedAt: '2026-12-30T03:00:00Z',
        },
        etag: '"pub-1"',
        location: null,
      }),
      readPageByCreationKey: jasmine.createSpy('readPageByCreationKey'),
      readDraftByCreationKey: jasmine.createSpy('readDraftByCreationKey'),
      readDraft: jasmine.createSpy('readDraft'),
      readReview: jasmine.createSpy('readReview'),
      readHead: jasmine.createSpy('readHead'),
      createPage: jasmine.createSpy('createPage'),
      createDraft: jasmine.createSpy('createDraft'),
      createRevision: jasmine.createSpy('createRevision'),
      createAssignment: jasmine.createSpy('createAssignment'),
      freezeRelease: jasmine.createSpy('freezeRelease'),
      submit: jasmine.createSpy('submit'),
      approve: jasmine.createSpy('approve'),
      publish: jasmine.createSpy('publish'),
    };

    const readyContext = createCorporateReadyContext([
      GOVERNED_PAGE_CAPABILITY_KEYS.authorPages,
      GOVERNED_PAGE_CAPABILITY_KEYS.submitForReview,
      GOVERNED_PAGE_CAPABILITY_KEYS.manageNavigationGroups,
    ]);

    await TestBed.configureTestingModule({
      imports: [StudioExamplePageComponent],
      providers: [
        ...(appConfig.providers ?? []),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        ...providePraxisTestingDefaults({ enterpriseRuntimeContext: readyContext }),
        providePraxisGovernedPages({ persistence: persistenceMock }),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: paramMap$.asObservable(),
          },
        },
      ],
    }).compileComponents();

    const facade = TestBed.inject(GovernedPagesFacade);
    fixture = TestBed.createComponent(StudioExamplePageComponent);
    fixture.detectChanges();

    await new Promise((resolve) => setTimeout(resolve, 20));
    fixture.detectChanges();

    expect(persistenceMock.readPageCatalog).toHaveBeenCalledTimes(1);
    expect(persistenceMock.readPublishedPage).toHaveBeenCalledWith(pageId);
    expect(facade.catalogEntries().length).toBe(1);

    const root = fixture.nativeElement as HTMLElement;
    const panel = root.querySelector('[data-testid="studio-governed-pages-panel"]');
    expect(panel).not.toBeNull();
    expect(
      root.querySelector('[data-testid="studio-governed-context-key"]')?.textContent?.trim(),
    ).toBe(facade.contextKey());
    expect(
      root.querySelector('[data-testid="studio-governed-workflow-mode"]')?.textContent?.trim(),
    ).toBe('idle');
    expect(
      root.querySelector('[data-testid="studio-governed-catalog-count"]')?.textContent?.trim(),
    ).toBe('1');
    expect(
      root.querySelector('[data-testid="studio-governed-status"]')?.textContent?.trim(),
    ).toBe('ready');

    const authorChip = root.querySelector('[data-capability="author"]');
    const approveChip = root.querySelector('[data-capability="approve"]');
    const navChip = root.querySelector('[data-capability="nav"]');
    expect(authorChip?.getAttribute('data-enabled')).toBe('true');
    expect(authorChip?.textContent).toContain('enabled');
    expect(approveChip?.getAttribute('data-enabled')).toBe('false');
    expect(approveChip?.textContent).toContain('read-only');
    expect(navChip?.getAttribute('data-enabled')).toBe('true');

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('degrades gracefully when governed catalog is empty or readPageCatalog rejects without uncaught rejections', async () => {
    spyOn(window, 'fetch').and.rejectWith(
      new Error('Unexpected network fetch in TestBed'),
    );
    const paramMap$ = new BehaviorSubject(convertToParamMap({ studioKey: 'workspace' }));
    const readPageCatalogSpy = jasmine
      .createSpy('readPageCatalog')
      .and.returnValues(
        Promise.resolve({
          schemaVersion: 'praxis.page-catalog/v1',
          items: [],
          contextVersion: 'ctx-empty',
          receiptEtag: '"catalog-empty"',
          nextCursor: null,
          resolvedAt: '2026-12-30T03:00:00Z',
        }),
        Promise.reject(new Error('GOVERNED_CATALOG_FORBIDDEN')),
      );

    const persistenceMock: GovernedPagePersistenceAdapter = {
      mode: 'corporate',
      readPageCatalog: readPageCatalogSpy,
      readPublishedPage: jasmine.createSpy('readPublishedPage'),
      readPageByCreationKey: jasmine.createSpy('readPageByCreationKey'),
      readDraftByCreationKey: jasmine.createSpy('readDraftByCreationKey'),
      readDraft: jasmine.createSpy('readDraft'),
      readReview: jasmine.createSpy('readReview'),
      readHead: jasmine.createSpy('readHead'),
      createPage: jasmine.createSpy('createPage'),
      createDraft: jasmine.createSpy('createDraft'),
      createRevision: jasmine.createSpy('createRevision'),
      createAssignment: jasmine.createSpy('createAssignment'),
      freezeRelease: jasmine.createSpy('freezeRelease'),
      submit: jasmine.createSpy('submit'),
      approve: jasmine.createSpy('approve'),
      publish: jasmine.createSpy('publish'),
    };

    await TestBed.configureTestingModule({
      imports: [StudioExamplePageComponent],
      providers: [
        ...(appConfig.providers ?? []),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        ...providePraxisTestingDefaults({
          enterpriseRuntimeContext: createCorporateReadyContext([]),
        }),
        providePraxisGovernedPages({ persistence: persistenceMock }),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: paramMap$.asObservable(),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(StudioExamplePageComponent);
    fixture.detectChanges();

    await new Promise((resolve) => setTimeout(resolve, 20));
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(
      root.querySelector('[data-testid="studio-governed-catalog-count"]')?.textContent?.trim(),
    ).toBe('0');
    expect(
      root.querySelector('[data-testid="studio-governed-status"]')?.textContent?.trim(),
    ).toBe('ready');
    expect(
      root.querySelector('[data-capability="author"]')?.getAttribute('data-enabled'),
    ).toBe('false');

    (root.querySelector('[data-testid="studio-refresh-governed-catalog-btn"]') as HTMLButtonElement)?.click();
    await new Promise((resolve) => setTimeout(resolve, 20));
    fixture.detectChanges();

    expect(readPageCatalogSpy).toHaveBeenCalledTimes(2);
    expect(
      root.querySelector('[data-testid="studio-governed-status"]')?.textContent?.trim(),
    ).toBe('TRANSPORT_ERROR');
  });

  it('catches loadCatalog() rejections cleanly when GovernedPagesFacade has no persistence adapter configured', async () => {
    spyOn(window, 'fetch').and.rejectWith(
      new Error('Unexpected network fetch in TestBed'),
    );
    const paramMap$ = new BehaviorSubject(convertToParamMap({ studioKey: 'workspace' }));

    await TestBed.configureTestingModule({
      imports: [StudioExamplePageComponent],
      providers: [
        ...(appConfig.providers ?? []),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        ...providePraxisTestingDefaults(),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: paramMap$.asObservable(),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(StudioExamplePageComponent);
    fixture.detectChanges();

    await new Promise((resolve) => setTimeout(resolve, 20));
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const statusText =
      root.querySelector('[data-testid="studio-governed-status"]')?.textContent?.trim() ?? '';
    expect(statusText.length).toBeGreaterThan(0);
    expect(statusText).not.toBe('ready');
    expect(
      root.querySelector('[data-testid="studio-governed-catalog-count"]')?.textContent?.trim(),
    ).toBe('0');
  });
});
