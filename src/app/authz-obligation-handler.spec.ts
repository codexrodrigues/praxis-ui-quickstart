import {
  HttpClient,
  HttpErrorResponse,
  HttpHeaders,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';
import {
  PRAXIS_OBLIGATION_CHALLENGE_HANDLER,
  praxisAuthzObligationInterceptorFn,
} from '@praxisui/core';
import {
  PraxisDialog,
  providePraxisDialogObligationChallengeHandler,
} from '@praxisui/dialog';
import { appConfig } from './app.config';

describe('praxisAuthzObligationInterceptorFn + providePraxisDialogObligationChallengeHandler (MC-3)', () => {
  it('registers PRAXIS_OBLIGATION_CHALLENGE_HANDLER in appConfig', () => {
    TestBed.configureTestingModule({
      providers: [...(appConfig.providers ?? [])],
    });
    const handler = TestBed.inject(PRAXIS_OBLIGATION_CHALLENGE_HANDLER, null);
    expect(handler).toBeTruthy();
  });

  it('challenges via PraxisDialog on 403 AUTHZ_OBLIGATION_REQUIRED, retries with X-Praxis-Justification, and preserves X-Praxis-Watermark', async () => {
    const dialogSpy = jasmine.createSpyObj<PraxisDialog>('PraxisDialog', ['open']);
    dialogSpy.open.and.returnValue({
      afterClosed: () =>
        of({
          proceed: true,
          justification: 'Consulta operacional autorizada para validacao funcional.',
        }),
    } as any);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([praxisAuthzObligationInterceptorFn])),
        provideHttpClientTesting(),
        { provide: PraxisDialog, useValue: dialogSpy },
        providePraxisDialogObligationChallengeHandler(),
      ],
    });

    const http = TestBed.inject(HttpClient);
    const httpMock = TestBed.inject(HttpTestingController);

    const responsePromise = firstValueFrom(
      http.get('/api/human-resources/funcionarios/101', { observe: 'response' }),
    );

    const initialReq = httpMock.expectOne('/api/human-resources/funcionarios/101');
    initialReq.flush(
      {
        status: 'failure',
        message: 'Obrigação adicional requerida para concluir a operação.',
        errors: [
          {
            status: 403,
            category: 'SECURITY',
            code: 'AUTHZ_OBLIGATION_REQUIRED',
            decisionPointKey: 'resource-operation/human-resources.funcionarios/detail',
            barrier: 'BEFORE_EXECUTION',
            requiredObligations: [{ type: 'REQUIRE_JUSTIFICATION', parameters: { minLength: 20 } }],
            message: 'Informe justificativa (mín. 20 caracteres).',
          },
        ],
      },
      { status: 403, statusText: 'Forbidden' },
    );

    await new Promise((resolve) => setTimeout(resolve, 0));

    const retryReq = httpMock.expectOne('/api/human-resources/funcionarios/101');
    expect(retryReq.request.headers.get('X-Praxis-Justification')).toBe(
      'Consulta operacional autorizada para validacao funcional.',
    );
    retryReq.flush(
      { status: 'success', data: { id: 101, nome: 'Helena Costa' } },
      {
        status: 200,
        statusText: 'OK',
        headers: new HttpHeaders({
          'X-Praxis-Watermark': 'operator.demo | 2026-12-11T10:00:00Z',
        }),
      },
    );

    const response = await responsePromise;
    expect(response.status).toBe(200);
    expect((response.body as any)?.data?.id).toBe(101);
    expect(response.headers.get('X-Praxis-Watermark')).toBe('operator.demo | 2026-12-11T10:00:00Z');
    expect(dialogSpy.open.calls.count()).toBe(1);
    httpMock.verify();
  });

  it('fails closed with 403 and performs no retry when the operator cancels the PraxisDialog challenge', async () => {
    const dialogSpy = jasmine.createSpyObj<PraxisDialog>('PraxisDialog', ['open']);
    dialogSpy.open.and.returnValue({
      afterClosed: () => of({ proceed: false }),
    } as any);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([praxisAuthzObligationInterceptorFn])),
        provideHttpClientTesting(),
        { provide: PraxisDialog, useValue: dialogSpy },
        providePraxisDialogObligationChallengeHandler(),
      ],
    });

    const http = TestBed.inject(HttpClient);
    const httpMock = TestBed.inject(HttpTestingController);

    const responsePromise = firstValueFrom(http.get('/api/human-resources/funcionarios/102')).catch(
      (err) => err,
    );

    const initialReq = httpMock.expectOne('/api/human-resources/funcionarios/102');
    initialReq.flush(
      {
        status: 'failure',
        errors: [
          {
            status: 403,
            category: 'SECURITY',
            code: 'AUTHZ_OBLIGATION_REQUIRED',
            decisionPointKey: 'resource-operation/human-resources.funcionarios/detail',
            barrier: 'BEFORE_EXECUTION',
            requiredObligations: [{ type: 'REQUIRE_JUSTIFICATION', parameters: { minLength: 20 } }],
          },
        ],
      },
      { status: 403, statusText: 'Forbidden' },
    );

    await new Promise((resolve) => setTimeout(resolve, 0));

    const error = (await responsePromise) as HttpErrorResponse;
    expect(error).toBeInstanceOf(HttpErrorResponse);
    expect(error.status).toBe(403);
    expect(dialogSpy.open.calls.count()).toBe(1);
    httpMock.verify();
  });
});
