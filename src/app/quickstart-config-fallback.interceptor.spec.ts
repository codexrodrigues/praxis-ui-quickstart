import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { quickstartConfigLocalFallbackInterceptor } from './app.config';

describe('quickstartConfigLocalFallbackInterceptor', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([quickstartConfigLocalFallbackInterceptor])),
        provideHttpClientTesting(),
      ],
    });
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('isolates fallback records by componentType, componentId, and scope without cross-key collisions', () => {
    const http = TestBed.inject(HttpClient);
    const controller = TestBed.inject(HttpTestingController);
    const formConfigUrl =
      'https://praxis-api-quickstart.onrender.com/api/praxis/config/ui?componentType=praxis-dynamic-form&componentId=praxis-form-config-quickstart-funcionarios:view&scope=user';
    const connConfigUrl =
      'https://praxis-api-quickstart.onrender.com/api/praxis/config/ui?componentType=praxis-dynamic-form&componentId=conn:form:quickstart-funcionarios&scope=user';
    const schemaIndexUrl =
      'https://praxis-api-quickstart.onrender.com/api/praxis/config/ui?componentType=praxis-dynamic-form&componentId=form-schema-meta:quickstart-funcionarios:index&scope=user';

    http.put(formConfigUrl, { payload: { sections: [{ id: 'identificacao', rows: [] }] } }).subscribe();
    controller.expectOne(formConfigUrl).flush('Config origin not allowed', { status: 403, statusText: 'Forbidden' });

    http.put(connConfigUrl, { payload: { resourcePath: 'human-resources/funcionarios', version: 1 } }).subscribe();
    controller.expectOne(connConfigUrl).flush('Config origin not allowed', { status: 403, statusText: 'Forbidden' });

    http.put(schemaIndexUrl, { payload: ['/api/human-resources/funcionarios/all'] }).subscribe();
    controller.expectOne(schemaIndexUrl).flush('Config origin not allowed', { status: 403, statusText: 'Forbidden' });

    let loadedForm: any = null;
    http.get(formConfigUrl).subscribe((res) => (loadedForm = res));
    controller.expectOne(formConfigUrl).flush('Config origin not allowed', { status: 403, statusText: 'Forbidden' });

    expect(loadedForm?.payload).toEqual({ sections: [{ id: 'identificacao', rows: [] }] });
    expect(loadedForm?.componentId).toBe('praxis-form-config-quickstart-funcionarios:view');

    let loadedConn: any = null;
    http.get(connConfigUrl).subscribe((res) => (loadedConn = res));
    controller.expectOne(connConfigUrl).flush('Config origin not allowed', { status: 403, statusText: 'Forbidden' });

    expect(loadedConn?.payload).toEqual({ resourcePath: 'human-resources/funcionarios', version: 1 });
    expect(loadedConn?.componentId).toBe('conn:form:quickstart-funcionarios');

    controller.verify();
  });

  it('returns 204 No Content on GET cache miss when allowEmpty=true', () => {
    const http = TestBed.inject(HttpClient);
    const controller = TestBed.inject(HttpTestingController);
    const missingUrl =
      'https://praxis-api-quickstart.onrender.com/api/praxis/config/ui?componentType=praxis-dynamic-form&componentId=conn:form:human-resources.funcionarios.detail&scope=user&allowEmpty=true';

    const observed: { status: number | null } = { status: null };
    http.get(missingUrl, { observe: 'response' }).subscribe((res) => {
      observed.status = res.status;
    });
    controller.expectOne(missingUrl).flush('Config origin not allowed', { status: 403, statusText: 'Forbidden' });

    expect(observed.status).toBe(204);
    controller.verify();
  });

  it('bypasses governed config subpaths instead of synthesizing local fallback records', () => {
    const http = TestBed.inject(HttpClient);
    const controller = TestBed.inject(HttpTestingController);
    const governedUrls = [
      'https://praxis-api-quickstart.onrender.com/api/praxis/config/ui/effective-layout?componentId=f1',
      'https://praxis-api-quickstart.onrender.com/api/praxis/config/ui/page-apply',
      'https://praxis-api-quickstart.onrender.com/api/praxis/config/ui/published-pages/slug',
      'https://praxis-api-quickstart.onrender.com/api/praxis/config/ui/layouts/main',
      'https://praxis-api-quickstart.onrender.com/api/praxis/config/ui/templates/base',
      'https://praxis-api-quickstart.onrender.com/api/praxis/config/ui/catalog',
      'https://praxis-api-quickstart.onrender.com/api/praxis/config/ui/ai/sessions',
    ];

    for (const url of governedUrls) {
      const observed: { status: number | null } = { status: null };
      http.get(url).subscribe({
        error: (err) => {
          observed.status = err.status;
        },
      });
      controller.expectOne(url).flush('Forbidden', { status: 403, statusText: 'Forbidden' });
      expect(observed.status).toBe(403);
    }
    controller.verify();
  });

  it('emits strong ETags, returns 304 on matching If-None-Match, and cascades user to tenant scopes', () => {
    const http = TestBed.inject(HttpClient);
    const controller = TestBed.inject(HttpTestingController);
    const tenantPutUrl = 'https://praxis-api-quickstart.onrender.com/api/praxis/config/ui';

    const putResult: { etag: string | null } = { etag: null };
    http
      .put(
        tenantPutUrl,
        { scope: 'tenant', payload: { density: 'compact' } },
        {
          headers: { 'X-Tenant': 'acme-org' },
          observe: 'response',
        },
      )
      .subscribe((res) => {
        putResult.etag = res.headers.get('ETag');
      });
    controller.expectOne(tenantPutUrl).flush('Forbidden', { status: 403, statusText: 'Forbidden' });
    expect(putResult.etag).toBe('"1"');

    const getUrl = 'https://praxis-api-quickstart.onrender.com/api/praxis/config/ui';
    const cascaded: { body: any; etag: string | null } = { body: null, etag: null };
    http
      .get(getUrl, {
        headers: { 'X-Tenant-ID': 'acme-org' },
        observe: 'response',
      })
      .subscribe((res) => {
        cascaded.body = res.body;
        cascaded.etag = res.headers.get('ETag');
      });
    controller.expectOne(getUrl).flush('Forbidden', { status: 403, statusText: 'Forbidden' });
    expect(cascaded.etag).toBe('"1"');
    expect(cascaded.body?.scope).toBe('tenant');
    expect(cascaded.body?.payload).toEqual({ density: 'compact' });

    const notModified: { status: number | null } = { status: null };
    http
      .get(getUrl, {
        headers: { 'X-Tenant-ID': 'acme-org', 'If-None-Match': '"1"' },
        observe: 'response',
      })
      .subscribe({
        error: (err) => {
          notModified.status = err.status;
        },
      });
    controller.expectOne(getUrl).flush('Forbidden', { status: 403, statusText: 'Forbidden' });
    expect(notModified.status).toBe(304);

    controller.verify();
  });

  it('evicts corrupted localStorage records safely and falls back to 204 when allowEmpty=true', () => {
    const http = TestBed.inject(HttpClient);
    const controller = TestBed.inject(HttpTestingController);
    const corruptKey = 'praxis:quickstart-ui-config:default:local:user:praxis-dynamic-form:broken';
    localStorage.setItem(corruptKey, '{corrupted-json');

    const url =
      'https://praxis-api-quickstart.onrender.com/api/praxis/config/ui?componentType=praxis-dynamic-form&componentId=broken&scope=user&allowEmpty=true';
    const observed: { status: number | null } = { status: null };
    http.get(url, { observe: 'response' }).subscribe((res) => {
      observed.status = res.status;
    });
    controller.expectOne(url).flush('Forbidden', { status: 403, statusText: 'Forbidden' });

    expect(observed.status).toBe(204);
    expect(localStorage.getItem(corruptKey)).toBeNull();
    controller.verify();
  });
});
