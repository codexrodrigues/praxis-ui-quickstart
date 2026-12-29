import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  buildGovernedPageTarget,
  type EnterpriseRuntimeContext,
  type PageAuthoringDocument,
  type PageCatalogEntry,
  type PageCatalogResponse,
  type PageCreationCommand,
  type PageCreationReceipt,
  providePraxisTestingDefaults,
  type PublishedPageReadResponse,
  type UiLayoutAssignmentCommand,
  type UiLayoutAssignmentCommandResult,
  type UiLayoutDraftWorkspaceReceipt,
  type UiLayoutFreezeReleaseCommand,
  type UiLayoutFreezeReleaseCommandResult,
  type UiLayoutHeadWriteCondition,
  type UiLayoutLifecycleHttpReceipt,
  type UiLayoutReasonCommand,
  type UiLayoutReleaseHeadReceipt,
  type UiLayoutReleaseReferenceCommand,
  type UiLayoutReleaseReviewReceipt,
  type UiLayoutRevisionCommand,
  type UiLayoutRevisionCommandResult,
  type UiLayoutTarget,
} from '@praxisui/core';
import {
  GOVERNED_PAGE_CAPABILITY_KEYS,
  type GovernedPagePersistenceAdapter,
  GovernedPagesFacade,
  type PageSaveAsAdapter,
  type PageSaveAsRequest,
  type PageSaveAsResult,
  providePraxisGovernedPages,
} from '@praxisui/page-builder';
import { appConfig } from './app.config';

const PAGE_A = '11111111-1111-4111-8111-111111111111';
const PAGE_B = '22222222-2222-4222-8222-222222222222';
const PAGE_COPY = '33333333-3333-4333-8333-333333333333';

const WIDGET_KEY_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const WIDGET_KEY_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function createAuthoringDocument(params: {
  widgetKey: string;
  title: string;
  icon: string;
  description: string;
  content: string;
}): PageAuthoringDocument {
  return {
    kind: 'praxis.dynamic-page.editor',
    version: 1,
    config: {
      definition: {
        widgets: [
          {
            key: params.widgetKey,
            definition: {
              id: 'widget:rich-text-block',
              inputs: {
                title: params.title,
                content: params.content,
                appearance: 'card',
                contentFormat: 'plain',
                variant: 'default',
              },
            },
          },
        ],
      },
      presentation: {
        title: params.title,
        icon: params.icon,
        description: params.description,
      },
      navigation: [],
    },
  };
}

function createReadyRuntimeContext(capabilities: string[]): EnterpriseRuntimeContext {
  return {
    schemaVersion: 'praxis.enterprise-runtime-context/v1',
    state: 'ready',
    selectionVersion: 'sel-v1',
    user: {
      userId: 'qa-author',
      displayName: 'QA Author',
      resolvedFromServerPrincipal: true,
    },
    effectiveContext: {
      contextVersion: 'ctx-v1',
      activeTenant: {
        tenantId: 'demo',
        label: 'Demo Tenant',
        active: true,
      },
      activeOrganizationId: null,
      environment: 'local',
      locale: 'en-US',
      timezone: 'UTC',
      activeProfileId: 'governed-author',
      activeModuleKey: 'workforce',
      capabilities,
      authorities: [],
      scopeKind: 'CONSOLIDATED',
      configWritable: true,
    },
    reasonCode: null,
    resolvedAt: '2026-12-29T22:00:00.000Z',
  };
}

interface StoredPublishedPage {
  readonly pageId: string;
  readonly route: string;
  document: PageAuthoringDocument;
  head: UiLayoutReleaseHeadReceipt;
  etag: string;
  releaseId: string;
  revisionId: string;
}

interface StoredDraftState {
  workspace: UiLayoutDraftWorkspaceReceipt;
  etag: string;
}

interface StoredReviewState {
  receipt: UiLayoutReleaseReviewReceipt;
  etag: string;
  draftId: string;
  pageId: string;
}

function createInMemoryGovernedPersistenceHarness(): {
  persistence: GovernedPagePersistenceAdapter;
  saveAsAdapter: PageSaveAsAdapter;
} {
  let draftSeq = 0;
  let revisionSeq = 0;
  let assignmentSeq = 0;
  let releaseSeq = 0;
  let reviewEtagSeq = 0;
  let headSeq = 0;

  const pageADoc = createAuthoringDocument({
    widgetKey: WIDGET_KEY_A,
    title: 'Workforce Overview',
    icon: 'dashboard',
    description: 'Governed workforce overview page.',
    content: 'Baseline workforce summary content.',
  });

  const pageBDoc = createAuthoringDocument({
    widgetKey: WIDGET_KEY_B,
    title: 'Workforce Directory',
    icon: 'groups',
    description: 'Published workforce directory page.',
    content: 'Read-only directory content.',
  });

  const publishedPages = new Map<string, StoredPublishedPage>([
    [
      PAGE_A,
      {
        pageId: PAGE_A,
        route: `/pages/${PAGE_A}`,
        document: structuredClone(pageADoc),
        head: {
          rootTarget: buildGovernedPageTarget(PAGE_A),
          activeReleaseRef: 'rel-initial-a',
          headEtag: '"head-a-1"',
          updatedAt: '2026-12-29T21:00:00.000Z',
        },
        etag: '"pub-a-1"',
        releaseId: 'rel-initial-a',
        revisionId: 'rev-initial-a',
      },
    ],
    [
      PAGE_B,
      {
        pageId: PAGE_B,
        route: `/pages/${PAGE_B}`,
        document: structuredClone(pageBDoc),
        head: {
          rootTarget: buildGovernedPageTarget(PAGE_B),
          activeReleaseRef: 'rel-initial-b',
          headEtag: '"head-b-1"',
          updatedAt: '2026-12-29T21:05:00.000Z',
        },
        etag: '"pub-b-1"',
        releaseId: 'rel-initial-b',
        revisionId: 'rev-initial-b',
      },
    ],
  ]);

  const drafts = new Map<string, StoredDraftState>();
  const reviews = new Map<string, StoredReviewState>();
  const createdByKey = new Map<string, PageCreationReceipt>();

  const buildWorkspace = (params: {
    draftRef: string;
    target: UiLayoutTarget;
    baselineDoc: PageAuthoringDocument;
    workingDoc: PageAuthoringDocument;
    draftEtag: string;
    frozenReleaseRef?: string | null;
  }): UiLayoutDraftWorkspaceReceipt => ({
    schemaVersion: 'praxis.ui-layout-draft-workspace/v1',
    draft: {
      draftRef: params.draftRef,
      rootTarget: params.target,
      state: params.frozenReleaseRef ? 'FROZEN' : 'EDITING',
      draftEtag: params.draftEtag,
      createdAt: '2026-12-29T22:00:00.000Z',
      updatedAt: '2026-12-29T22:00:00.000Z',
    },
    targets: [
      {
        target: params.target,
        authoringDocumentType: 'praxis.dynamic-page.editor',
        authoringSchemaRef: 'praxis.dynamic-page.editor/v1',
        authoringSchemaVersion: '1',
        patchSchemaRef: 'praxis.dynamic-page.patch/v1',
        patchSchemaVersion: '1',
        baseline: {
          sourceRef: null,
          contentHash: `hash-${params.draftEtag}`,
          document: structuredClone(params.baselineDoc) as unknown as Record<string, unknown>,
        },
        working: {
          sourceRef: null,
          contentHash: `hash-${params.draftEtag}`,
          document: structuredClone(params.workingDoc) as unknown as Record<string, unknown>,
        },
        selectedRevision: null,
        selectedAssignment: null,
      },
    ],
    frozenReleaseRef: params.frozenReleaseRef ?? null,
    freezeCommandRef: params.frozenReleaseRef ? 'cmd-freeze-1' : null,
  });

  const persistence: GovernedPagePersistenceAdapter = {
    mode: 'corporate',

    createPage: jasmine
      .createSpy('createPage')
      .and.callFake(
        async (
          command: PageCreationCommand,
        ): Promise<UiLayoutLifecycleHttpReceipt<PageCreationReceipt>> => {
          const existing = createdByKey.get(command.creationKey);
          if (existing) {
            return {
              body: existing,
              etag: existing.draftEtag,
              location: `/api/praxis/config/pages/${existing.pageId}`,
            };
          }

          const newPageId = PAGE_COPY;
          const target = buildGovernedPageTarget(newPageId);
          draftSeq += 1;
          const draftRef = `draft-${draftSeq}`;
          const draftEtag = `"draft-${draftSeq}"`;

          const sourceDoc =
            command.source.kind === 'published-page'
              ? publishedPages.get(command.source.pageId)?.document ?? pageBDoc
              : pageADoc;

          const copiedDoc: PageAuthoringDocument = {
            ...structuredClone(sourceDoc),
            config: {
              ...structuredClone(sourceDoc.config),
              presentation: {
                ...sourceDoc.config.presentation,
                title: command.title,
              },
            },
          };

          const workspace = buildWorkspace({
            draftRef,
            target,
            baselineDoc: copiedDoc,
            workingDoc: copiedDoc,
            draftEtag,
          });
          drafts.set(draftRef, { workspace, etag: draftEtag });

          const receipt: PageCreationReceipt = {
            creationKey: command.creationKey,
            pageId: newPageId,
            target,
            routePath: `/pages/${newPageId}`,
            draftId: draftRef,
            draftEtag,
            source: command.source,
          };
          createdByKey.set(command.creationKey, receipt);

          return {
            body: receipt,
            etag: draftEtag,
            location: `/api/praxis/config/pages/${newPageId}`,
          };
        },
      ),

    readPageByCreationKey: jasmine
      .createSpy('readPageByCreationKey')
      .and.callFake(
        async (creationKey: string): Promise<UiLayoutLifecycleHttpReceipt<PageCreationReceipt>> => {
          const receipt = createdByKey.get(creationKey);
          if (!receipt) {
            throw new Error(`Unknown creationKey: ${creationKey}`);
          }
          return {
            body: receipt,
            etag: receipt.draftEtag,
            location: `/api/praxis/config/pages/${receipt.pageId}`,
          };
        },
      ),

    readPageCatalog: jasmine
      .createSpy('readPageCatalog')
      .and.callFake(async (): Promise<PageCatalogResponse> => {
        const items: PageCatalogEntry[] = Array.from(publishedPages.values()).map((entry) => ({
          pageId: entry.pageId,
          rootTarget: entry.head.rootTarget,
          route: entry.route,
          title: entry.document.config.presentation.title,
          icon: entry.document.config.presentation.icon,
          head: entry.head,
        }));
        return {
          schemaVersion: 'praxis.page-catalog/v1',
          items,
          contextVersion: 'ctx-v1',
          receiptEtag: '"catalog-1"',
          nextCursor: null,
          resolvedAt: '2026-12-29T22:00:00.000Z',
        };
      }),

    readPublishedPage: jasmine
      .createSpy('readPublishedPage')
      .and.callFake(
        async (pageId: string): Promise<UiLayoutLifecycleHttpReceipt<PublishedPageReadResponse>> => {
          const record = publishedPages.get(pageId);
          if (!record) {
            throw new Error(`Published page not found: ${pageId}`);
          }
          return {
            body: {
              schemaVersion: 'praxis.published-page/v1',
              pageId: record.pageId,
              route: record.route,
              document: structuredClone(record.document) as unknown as Record<string, unknown>,
              contextVersion: 'ctx-v1',
              receiptEtag: record.etag,
              head: record.head,
              copySource: {
                kind: 'published-page',
                pageId: record.pageId,
                releaseId: record.releaseId,
                revisionId: record.revisionId,
              },
              resolvedAt: '2026-12-29T22:00:00.000Z',
            },
            etag: record.etag,
            location: null,
          };
        },
      ),

    readDraftByCreationKey: jasmine
      .createSpy('readDraftByCreationKey')
      .and.callFake(async (target: UiLayoutTarget) => {
        const firstDraft = Array.from(drafts.values()).find(
          (entry) => entry.workspace.draft.rootTarget.componentId === target.componentId,
        );
        if (!firstDraft) {
          throw new Error(`No draft found for ${target.componentId}`);
        }
        return {
          body: firstDraft.workspace.draft,
          etag: firstDraft.etag,
          location: null,
        };
      }),

    readDraft: jasmine
      .createSpy('readDraft')
      .and.callFake(
        async (
          _target: UiLayoutTarget,
          draftId: string,
        ): Promise<UiLayoutLifecycleHttpReceipt<UiLayoutDraftWorkspaceReceipt>> => {
          const entry = drafts.get(draftId);
          if (!entry) {
            throw new Error(`Draft not found: ${draftId}`);
          }
          return {
            body: structuredClone(entry.workspace),
            etag: entry.etag,
            location: null,
          };
        },
      ),

    readReview: jasmine
      .createSpy('readReview')
      .and.callFake(
        async (
          _target: UiLayoutTarget,
          releaseId: string,
        ): Promise<UiLayoutLifecycleHttpReceipt<UiLayoutReleaseReviewReceipt>> => {
          const entry = reviews.get(releaseId);
          if (!entry) {
            throw new Error(`Review not found: ${releaseId}`);
          }
          return {
            body: structuredClone(entry.receipt),
            etag: entry.etag,
            location: null,
          };
        },
      ),

    readHead: jasmine
      .createSpy('readHead')
      .and.callFake(
        async (
          target: UiLayoutTarget,
        ): Promise<UiLayoutLifecycleHttpReceipt<UiLayoutReleaseHeadReceipt>> => {
          const published = publishedPages.get(target.componentId);
          const head: UiLayoutReleaseHeadReceipt = published?.head ?? {
            rootTarget: target,
            activeReleaseRef: null,
            headEtag: '"head-empty"',
            updatedAt: '2026-12-29T22:00:00.000Z',
          };
          return {
            body: head,
            etag: head.headEtag,
            location: null,
          };
        },
      ),

    createDraft: jasmine
      .createSpy('createDraft')
      .and.callFake(
        async (
          target: UiLayoutTarget,
        ): Promise<UiLayoutLifecycleHttpReceipt<UiLayoutDraftWorkspaceReceipt>> => {
          draftSeq += 1;
          const draftRef = `draft-${draftSeq}`;
          const draftEtag = `"draft-${draftSeq}"`;
          const baseDoc =
            publishedPages.get(target.componentId)?.document ??
            createAuthoringDocument({
              widgetKey: WIDGET_KEY_A,
              title: 'New Governed Page',
              icon: 'dashboard',
              description: 'Draft page.',
              content: 'Draft body.',
            });
          const workspace = buildWorkspace({
            draftRef,
            target,
            baselineDoc: baseDoc,
            workingDoc: baseDoc,
            draftEtag,
          });
          drafts.set(draftRef, { workspace, etag: draftEtag });
          return {
            body: structuredClone(workspace),
            etag: draftEtag,
            location: null,
          };
        },
      ),

    createRevision: jasmine
      .createSpy('createRevision')
      .and.callFake(
        async (
          target: UiLayoutTarget,
          draftId: string,
          _draftEtag: string,
          command: UiLayoutRevisionCommand,
        ): Promise<UiLayoutLifecycleHttpReceipt<UiLayoutRevisionCommandResult>> => {
          const entry = drafts.get(draftId);
          if (!entry) {
            throw new Error(`Draft not found: ${draftId}`);
          }
          revisionSeq += 1;
          const nextEtag = `"draft-rev-${revisionSeq}"`;
          const nextDoc = structuredClone(command.authoringDocument) as unknown as PageAuthoringDocument;
          const prevTarget = entry.workspace.targets[0];
          const nextWorkspace: UiLayoutDraftWorkspaceReceipt = {
            ...entry.workspace,
            draft: {
              ...entry.workspace.draft,
              draftEtag: nextEtag,
              updatedAt: '2026-12-29T22:02:00.000Z',
            },
            targets: [
              {
                ...prevTarget,
                baseline: {
                  sourceRef: null,
                  contentHash: `hash-rev-${revisionSeq}`,
                  document: structuredClone(nextDoc) as unknown as Record<string, unknown>,
                },
                working: {
                  sourceRef: null,
                  contentHash: `hash-rev-${revisionSeq}`,
                  document: structuredClone(nextDoc) as unknown as Record<string, unknown>,
                },
                selectedRevision: {
                  revisionRef: `rev-${revisionSeq}`,
                  revisionNumber: revisionSeq,
                  contentHash: `hash-rev-${revisionSeq}`,
                  patchSchemaVersion: '1',
                  acceptedCommandRef: command.commandRef,
                },
              },
            ],
          };
          drafts.set(draftId, { workspace: nextWorkspace, etag: nextEtag });

          return {
            body: {
              revision: {
                revisionRef: `rev-${revisionSeq}`,
                target,
                contentHash: `hash-rev-${revisionSeq}`,
                schemaVersion: '1',
                revisionNumber: revisionSeq,
              },
              nextDraft: structuredClone(nextWorkspace),
            },
            etag: nextEtag,
            location: null,
          };
        },
      ),

    createAssignment: jasmine
      .createSpy('createAssignment')
      .and.callFake(
        async (
          target: UiLayoutTarget,
          draftId: string,
          _draftEtag: string,
          command: UiLayoutAssignmentCommand,
        ): Promise<UiLayoutLifecycleHttpReceipt<UiLayoutAssignmentCommandResult>> => {
          const entry = drafts.get(draftId);
          if (!entry) {
            throw new Error(`Draft not found: ${draftId}`);
          }
          assignmentSeq += 1;
          const nextEtag = `"draft-assign-${assignmentSeq}"`;
          const prevTarget = entry.workspace.targets[0];
          const nextWorkspace: UiLayoutDraftWorkspaceReceipt = {
            ...entry.workspace,
            draft: {
              ...entry.workspace.draft,
              draftEtag: nextEtag,
            },
            targets: [
              {
                ...prevTarget,
                selectedAssignment: {
                  assignmentRevisionRef: `assign-${assignmentSeq}`,
                  revisionRef: prevTarget.selectedRevision?.revisionRef ?? 'rev-1',
                  layerClass: command.layerClass,
                  selector: command.selector,
                  priority: command.priority,
                  contributionKey: command.contributionKey,
                  acceptedCommandRef: command.commandRef,
                },
              },
            ],
          };
          drafts.set(draftId, { workspace: nextWorkspace, etag: nextEtag });

          return {
            body: {
              assignment: {
                assignmentRevisionRef: `assign-${assignmentSeq}`,
                revisionRef: prevTarget.selectedRevision?.revisionRef ?? 'rev-1',
                target,
                contributionKey: command.contributionKey,
                layerClass: command.layerClass,
                priority: command.priority,
              },
              nextDraft: structuredClone(nextWorkspace),
            },
            etag: nextEtag,
            location: null,
          };
        },
      ),

    freezeRelease: jasmine
      .createSpy('freezeRelease')
      .and.callFake(
        async (
          target: UiLayoutTarget,
          draftId: string,
          _draftEtag: string,
          command: UiLayoutFreezeReleaseCommand,
        ): Promise<UiLayoutLifecycleHttpReceipt<UiLayoutFreezeReleaseCommandResult>> => {
          const entry = drafts.get(draftId);
          if (!entry) {
            throw new Error(`Draft not found: ${draftId}`);
          }
          releaseSeq += 1;
          reviewEtagSeq += 1;
          const releaseRef = `rel-${releaseSeq}`;
          const nextDraftEtag = `"draft-frozen-${releaseSeq}"`;
          const reviewEtag = `"review-${reviewEtagSeq}"`;
          const nextWorkspace: UiLayoutDraftWorkspaceReceipt = {
            ...entry.workspace,
            draft: {
              ...entry.workspace.draft,
              state: 'FROZEN',
              draftEtag: nextDraftEtag,
            },
            frozenReleaseRef: releaseRef,
            freezeCommandRef: command.commandRef,
          };
          drafts.set(draftId, { workspace: nextWorkspace, etag: nextDraftEtag });

          const reviewReceipt: UiLayoutReleaseReviewReceipt = {
            releaseRef,
            rootTarget: target,
            state: 'FROZEN',
            reviewEtag,
            submittedAt: null,
          };
          reviews.set(releaseRef, {
            receipt: reviewReceipt,
            etag: reviewEtag,
            draftId,
            pageId: target.componentId,
          });

          return {
            body: {
              release: {
                releaseRef,
                rootTarget: target,
                memberCount: 1,
              },
              nextDraft: structuredClone(nextWorkspace),
              review: structuredClone(reviewReceipt),
            },
            etag: nextDraftEtag,
            location: null,
          };
        },
      ),

    submit: jasmine
      .createSpy('submit')
      .and.callFake(
        async (
          _target: UiLayoutTarget,
          releaseId: string,
        ): Promise<UiLayoutLifecycleHttpReceipt<UiLayoutReleaseReviewReceipt>> => {
          const entry = reviews.get(releaseId);
          if (!entry) {
            throw new Error(`Review not found: ${releaseId}`);
          }
          reviewEtagSeq += 1;
          const nextEtag = `"review-${reviewEtagSeq}"`;
          const nextReceipt: UiLayoutReleaseReviewReceipt = {
            ...entry.receipt,
            state: 'SUBMITTED',
            reviewEtag: nextEtag,
            submittedAt: '2026-12-29T22:03:00.000Z',
          };
          reviews.set(releaseId, { ...entry, receipt: nextReceipt, etag: nextEtag });
          return {
            body: structuredClone(nextReceipt),
            etag: nextEtag,
            location: null,
          };
        },
      ),

    approve: jasmine
      .createSpy('approve')
      .and.callFake(
        async (
          _target: UiLayoutTarget,
          releaseId: string,
          _reviewEtag: string,
          _command: UiLayoutReasonCommand,
        ): Promise<UiLayoutLifecycleHttpReceipt<UiLayoutReleaseReviewReceipt>> => {
          const entry = reviews.get(releaseId);
          if (!entry) {
            throw new Error(`Review not found: ${releaseId}`);
          }
          reviewEtagSeq += 1;
          const nextEtag = `"review-${reviewEtagSeq}"`;
          const nextReceipt: UiLayoutReleaseReviewReceipt = {
            ...entry.receipt,
            state: 'APPROVED',
            reviewEtag: nextEtag,
          };
          reviews.set(releaseId, { ...entry, receipt: nextReceipt, etag: nextEtag });
          return {
            body: structuredClone(nextReceipt),
            etag: nextEtag,
            location: null,
          };
        },
      ),

    publish: jasmine
      .createSpy('publish')
      .and.callFake(
        async (
          target: UiLayoutTarget,
          _condition: UiLayoutHeadWriteCondition,
          command: UiLayoutReleaseReferenceCommand,
        ): Promise<UiLayoutLifecycleHttpReceipt<UiLayoutReleaseHeadReceipt>> => {
          const review = reviews.get(command.releaseId);
          const draft = review ? drafts.get(review.draftId) : undefined;
          const nextDoc =
            (draft?.workspace.targets[0]?.working.document as unknown as PageAuthoringDocument) ??
            publishedPages.get(target.componentId)?.document ??
            pageADoc;

          headSeq += 1;
          const nextHeadEtag = `"head-pub-${headSeq}"`;
          const headReceipt: UiLayoutReleaseHeadReceipt = {
            rootTarget: target,
            activeReleaseRef: command.releaseId,
            headEtag: nextHeadEtag,
            updatedAt: '2026-12-29T22:04:00.000Z',
          };

          const pageId = target.componentId;
          publishedPages.set(pageId, {
            pageId,
            route: `/pages/${pageId}`,
            document: structuredClone(nextDoc),
            head: headReceipt,
            etag: `"pub-${headSeq}"`,
            releaseId: command.releaseId,
            revisionId: draft?.workspace.targets[0]?.selectedRevision?.revisionRef ?? `rev-${headSeq}`,
          });

          if (draft) {
            draft.workspace = {
              ...draft.workspace,
              draft: {
                ...draft.workspace.draft,
                state: 'RELEASED',
              },
            };
          }

          return {
            body: headReceipt,
            etag: nextHeadEtag,
            location: null,
          };
        },
      ),
  };

  const saveAsAdapter: PageSaveAsAdapter = {
    save: jasmine
      .createSpy('save')
      .and.callFake(async (_request: PageSaveAsRequest): Promise<PageSaveAsResult> => ({
        pageId: 'local-workforce-copy',
        routePath: '/pages/local-workforce-copy',
      })),
  };

  return { persistence, saveAsAdapter };
}

describe('GovernedPagesFacade Integration Proof (Wave 3D.2 · Slice 3)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('resolves GovernedPagesFacade directly from bare appConfig.providers without network calls', () => {
    const fetchSpy = spyOn(window, 'fetch').and.rejectWith(
      new Error('Unexpected network fetch in TestBed'),
    );

    TestBed.configureTestingModule({
      providers: [
        ...(appConfig.providers ?? []),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        ...providePraxisTestingDefaults(),
      ],
    });

    const facade = TestBed.inject(GovernedPagesFacade);
    const httpTesting = TestBed.inject(HttpTestingController);

    expect(facade).toBeTruthy();
    expect(facade.catalogEntries()).toEqual([]);
    expect(facade.activePage()).toBeNull();
    expect(facade.dirty()).toBeFalse();
    expect(fetchSpy).not.toHaveBeenCalled();
    httpTesting.verify();
  });

  it('covers loadCatalog, editable openPage, resetToBaseline, saveDraft, submitForReview, publishRelease, read-only openPage without shadowing, and saveAs', async () => {
    const fetchSpy = spyOn(window, 'fetch').and.rejectWith(
      new Error('Unexpected network fetch in TestBed'),
    );
    const { persistence, saveAsAdapter } = createInMemoryGovernedPersistenceHarness();
    const readyAuthoringContext = createReadyRuntimeContext([
      GOVERNED_PAGE_CAPABILITY_KEYS.authorPages,
      GOVERNED_PAGE_CAPABILITY_KEYS.submitForReview,
      GOVERNED_PAGE_CAPABILITY_KEYS.approveReleases,
      GOVERNED_PAGE_CAPABILITY_KEYS.publishReleases,
      GOVERNED_PAGE_CAPABILITY_KEYS.manageNavigationGroups,
    ]);

    TestBed.configureTestingModule({
      providers: [
        ...(appConfig.providers ?? []),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        ...providePraxisTestingDefaults({
          enterpriseRuntimeContext: readyAuthoringContext,
        }),
        providePraxisGovernedPages({
          persistence,
          saveAsAdapter,
        }),
      ],
    });

    const facade = TestBed.inject(GovernedPagesFacade);
    const httpTesting = TestBed.inject(HttpTestingController);

    // 1. loadCatalog() populates catalogEntries() and returns PageCatalogEntry[]
    const catalog = await facade.loadCatalog();
    expect(catalog.length).toBe(2);
    expect(facade.catalogEntries().map((entry) => entry.pageId)).toEqual([PAGE_A, PAGE_B]);
    expect(persistence.readPageCatalog).toHaveBeenCalledTimes(1);

    // 2. Editable openPage(pageA) loads workspace, clears dirty(), and materializes previewDefinition()
    await facade.openPage(PAGE_A);
    expect(persistence.createDraft).toHaveBeenCalledWith(
      buildGovernedPageTarget(PAGE_A),
      jasmine.any(String),
    );
    expect(facade.activePageId()).toBe(PAGE_A);
    expect(facade.dirty()).toBeFalse();
    expect(facade.previewDefinition()).toBeTruthy();
    expect(facade.activePage()?.config.presentation.title).toBe('Workforce Overview');

    // 3. updateWorkingDocument() sets dirty() -> resetToBaseline() restores baselineDocument and clears dirty()
    const currentDoc = facade.activePage()!;
    facade.updateWorkingDocument({
      ...currentDoc,
      config: {
        ...currentDoc.config,
        presentation: {
          ...currentDoc.config.presentation,
          title: 'Workforce Overview (Unsaved Edit)',
        },
      },
    });
    expect(facade.dirty()).toBeTrue();
    expect(facade.activePage()?.config.presentation.title).toBe('Workforce Overview (Unsaved Edit)');

    const restored = facade.resetToBaseline();
    expect(restored?.config.presentation.title).toBe('Workforce Overview');
    expect(facade.dirty()).toBeFalse();
    expect(facade.activePage()?.config.presentation.title).toBe('Workforce Overview');

    // 4. updateWorkingDocument() -> saveDraft() persists revision, updates ETag/snapshot, and clears dirty()
    const v2Doc: PageAuthoringDocument = {
      ...currentDoc,
      config: {
        ...currentDoc.config,
        presentation: {
          ...currentDoc.config.presentation,
          title: 'Workforce Overview v2',
        },
      },
    };
    facade.updateWorkingDocument(v2Doc);
    expect(facade.dirty()).toBeTrue();

    const savedSnapshot = await facade.saveDraft('Update workforce overview title to v2');
    expect(persistence.createRevision).toHaveBeenCalledTimes(1);
    expect(savedSnapshot.draftEtag).toBe('"draft-rev-1"');
    expect(savedSnapshot.baselineDocument?.config.presentation.title).toBe('Workforce Overview v2');
    expect(facade.workflowState().draftEtag).toBe('"draft-rev-1"');
    expect(facade.dirty()).toBeFalse();

    // 5. submitForReview() -> publishRelease() freezes, submits, approves, publishes, and refreshes catalog
    const submitted = await facade.submitForReview({
      reason: 'Submit workforce overview v2 for publication',
      assignment: {
        layerClass: 'TENANT',
        selector: { tenant: 'demo' },
      },
    });
    expect(persistence.createAssignment).toHaveBeenCalledTimes(1);
    expect(persistence.freezeRelease).toHaveBeenCalledTimes(1);
    expect(persistence.submit).toHaveBeenCalledTimes(1);
    expect(submitted.reviewReceipt?.state).toBe('SUBMITTED');

    const catalogCallsBeforePublish = (persistence.readPageCatalog as jasmine.Spy).calls.count();
    const published = await facade.publishRelease({
      reason: 'Approve and publish workforce overview v2',
    });
    expect(persistence.approve).toHaveBeenCalledTimes(1);
    expect(persistence.publish).toHaveBeenCalledTimes(1);
    expect(published.headReceipt?.activeReleaseRef).toBeTruthy();
    expect((persistence.readPageCatalog as jasmine.Spy).calls.count()).toBe(
      catalogCallsBeforePublish + 1,
    );
    expect(facade.catalogEntries().find((entry) => entry.pageId === PAGE_A)?.title).toBe(
      'Workforce Overview v2',
    );

    // 6. Read-only openPage(pageB, { createDraftIfMissing: false }) after dirtying pageA must NOT shadow pageB
    await facade.openPage(PAGE_A);
    const reopenedDoc = facade.activePage()!;
    facade.updateWorkingDocument({
      ...reopenedDoc,
      config: {
        ...reopenedDoc.config,
        presentation: {
          ...reopenedDoc.config.presentation,
          title: 'Dirty Page A Draft Should Not Shadow Page B',
        },
      },
    });
    expect(facade.dirty()).toBeTrue();

    const createDraftCallsBeforeReadOnly = (persistence.createDraft as jasmine.Spy).calls.count();
    await facade.openPage(PAGE_B, { createDraftIfMissing: false });
    expect((persistence.createDraft as jasmine.Spy).calls.count()).toBe(
      createDraftCallsBeforeReadOnly,
    );
    expect(persistence.readPublishedPage).toHaveBeenCalledWith(PAGE_B);
    expect(facade.activePageId()).toBe(PAGE_B);
    expect(facade.activePage()?.config.presentation.title).toBe('Workforce Directory');
    expect(facade.dirty()).toBeFalse();
    expect(facade.previewDefinition()).toBeTruthy();

    // 7. saveAs() supports both mode: 'corporate-copy' and mode: 'local'
    const corporateCopy = await facade.saveAs({
      mode: 'corporate-copy',
      sourcePageId: PAGE_B,
      title: 'Workforce Directory Copy',
    });
    expect(persistence.createPage).toHaveBeenCalledTimes(1);
    expect('target' in corporateCopy).toBeTrue();
    if ('target' in corporateCopy) {
      expect(corporateCopy.target).toEqual(buildGovernedPageTarget(PAGE_COPY));
      expect(corporateCopy.source.kind).toBe('published-page');
    }
    expect(corporateCopy.pageId).toBe(PAGE_COPY);
    expect(corporateCopy.routePath).toBe(`/pages/${PAGE_COPY}`);
    expect(facade.workflowState().pageId).toBe(PAGE_COPY);

    // saveAs() from read-only mode leaves activeModeSignal in 'readonly' until the copy draft is opened
    await facade.openPage(PAGE_COPY, {
      draftId: 'draftId' in corporateCopy ? corporateCopy.draftId : undefined,
    });
    expect(facade.activePageId()).toBe(PAGE_COPY);
    expect(facade.activePage()?.config.presentation.title).toBe('Workforce Directory Copy');
    expect(facade.dirty()).toBeFalse();

    const localCopyRequest: PageSaveAsRequest = {
      creationKey: 'local-copy-workforce',
      definition: structuredClone(v2Doc.config.definition),
      presentation: {
        title: 'Personal Workforce Sandbox',
        icon: 'bookmark',
      },
      menuLabel: 'Personal Workforce Sandbox',
    };
    const localCopy = await facade.saveAs({
      mode: 'local',
      request: localCopyRequest,
    });
    expect(saveAsAdapter.save).toHaveBeenCalledWith(localCopyRequest);
    expect(localCopy).toEqual({
      pageId: 'local-workforce-copy',
      routePath: '/pages/local-workforce-copy',
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    httpTesting.verify();
  });

  it('opens pages in read-only mode without creating drafts when authoring capabilities are absent', async () => {
    const fetchSpy = spyOn(window, 'fetch').and.rejectWith(
      new Error('Unexpected network fetch in TestBed'),
    );
    const { persistence, saveAsAdapter } = createInMemoryGovernedPersistenceHarness();
    const readOnlyContext = createReadyRuntimeContext([]);

    TestBed.configureTestingModule({
      providers: [
        ...(appConfig.providers ?? []),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        ...providePraxisTestingDefaults({
          enterpriseRuntimeContext: readOnlyContext,
        }),
        providePraxisGovernedPages({
          persistence,
          saveAsAdapter,
        }),
      ],
    });

    const facade = TestBed.inject(GovernedPagesFacade);
    const httpTesting = TestBed.inject(HttpTestingController);

    expect(facade.capabilities().canAuthorPages).toBeFalse();

    await facade.openPage(PAGE_B);

    expect(persistence.createDraft).not.toHaveBeenCalled();
    expect(persistence.readPublishedPage).toHaveBeenCalledWith(PAGE_B);
    expect(facade.activePageId()).toBe(PAGE_B);
    expect(facade.activePage()?.config.presentation.title).toBe('Workforce Directory');
    expect(facade.dirty()).toBeFalse();
    expect(facade.previewDefinition()).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();
    httpTesting.verify();
  });
});
