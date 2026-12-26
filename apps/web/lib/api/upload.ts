import { type Scope, toApiError } from './client';

type UploadOptions = { scope: Scope; signal: AbortSignal; onProgress: (fraction: number) => void };

/** Sends one file. Unlike fetch, XMLHttpRequest reports how much has been sent. */
export function uploadDocument(file: File, { scope, signal, onProgress }: UploadOptions): Promise<void> {
  const body = new FormData();
  // The fields come first, so that the server knows them before the file arrives.
  body.set('scope', scope);
  body.set('file', file);
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const cancel = () => request.abort();
    request.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    });
    request.addEventListener('load', () => {
      if (request.status >= 200 && request.status < 300) resolve();
      else void toApiError(new Response(request.responseText, { status: request.status })).then(reject);
    });
    request.addEventListener('error', () => reject(new Error('network')));
    request.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')));
    request.addEventListener('loadend', () => signal.removeEventListener('abort', cancel));
    signal.addEventListener('abort', cancel);
    request.open('POST', '/api/v1/documents');
    request.send(body);
  });
}
