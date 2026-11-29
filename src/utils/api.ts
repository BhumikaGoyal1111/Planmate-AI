export interface ApiJsonPayload {
  ok?: boolean;
  error?: string;
  [key: string]: unknown;
}

export class ApiResponseError extends Error {
  readonly status: number;
  readonly retryable: boolean;
  readonly isNonJson: boolean;

  constructor(
    message: string,
    options: { status: number; retryable?: boolean; isNonJson?: boolean }
  ) {
    super(message);
    this.name = 'ApiResponseError';
    this.status = options.status;
    this.retryable = Boolean(options.retryable);
    this.isNonJson = Boolean(options.isNonJson);
  }
}

function isHtmlPayload(rawBody: string, contentType: string): boolean {
  if (contentType.includes('text/html') || contentType.includes('application/xhtml+xml')) {
    return true;
  }
  const trimmed = rawBody.trimStart().toLowerCase();
  return (
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<head') ||
    trimmed.startsWith('<body')
  );
}

function describeNonJsonResponse(
  res: Response,
  rawBody: string,
  contentType: string
): { message: string; retryable: boolean } {
  const lowerBody = rawBody.toLowerCase();
  const isWarmup =
    res.status === 502 ||
    res.status === 503 ||
    res.status === 504 ||
    lowerBody.includes('starting server...') ||
    lowerBody.includes('/warmup.html');

  if (isWarmup) {
    return {
      message:
        'The server is temporarily warming up or timed out. Please try again in a moment.',
      retryable: true,
    };
  }

  const isAuthOrCookieRedirect =
    res.redirected ||
    lowerBody.includes('cookie check') ||
    lowerBody.includes('applet-auth-bridge') ||
    lowerBody.includes('__aistudio_auth');

  if (isAuthOrCookieRedirect && isHtmlPayload(rawBody, contentType)) {
    return {
      message:
        'Your preview session needs to be refreshed before contacting the server. Please reload the page and try again.',
      retryable: false,
    };
  }

  if (isHtmlPayload(rawBody, contentType)) {
    return {
      message: `Server returned an HTML page instead of JSON (HTTP ${res.status}). Please reload the page and try again.`,
      retryable: false,
    };
  }

  return {
    message: `Server returned a non-JSON response (${contentType || 'unknown type'}, HTTP ${res.status}). Please try again.`,
    retryable: false,
  };
}

export async function parseJsonApiResponse<T extends ApiJsonPayload>(
  res: Response
): Promise<T> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawBody = await res.text();

  const declaresJson =
    contentType.includes('application/json') || contentType.includes('+json');

  // Never attempt to parse HTML or plain text as JSON
  if (!declaresJson || isHtmlPayload(rawBody, contentType)) {
    const { message, retryable } = describeNonJsonResponse(
      res,
      rawBody,
      contentType
    );
    throw new ApiResponseError(message, {
      status: res.status,
      retryable,
      isNonJson: true,
    });
  }

  if (!rawBody.trim()) {
    throw new ApiResponseError(
      `Server returned an empty JSON response (HTTP ${res.status}). Please try again.`,
      { status: res.status, retryable: res.status >= 500 }
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    throw new ApiResponseError(
      `Server returned malformed JSON (HTTP ${res.status}). Please try again.`,
      { status: res.status }
    );
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ApiResponseError(
      `Server returned an unexpected JSON shape (HTTP ${res.status}).`,
      { status: res.status }
    );
  }

  const data = parsed as T;

  if (!res.ok || data.ok === false) {
    const apiError =
      typeof data.error === 'string' && data.error.trim()
        ? data.error.trim()
        : `Request failed with HTTP ${res.status}. Please try again.`;
    throw new ApiResponseError(apiError, {
      status: res.status,
      retryable: res.status >= 500 && res.status !== 501,
    });
  }

  return data;
}

export async function fetchJsonApi<T extends ApiJsonPayload>(
  input: string,
  init: RequestInit = {},
  options: { retryOnWarmup?: boolean } = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }

  const performFetch = async (): Promise<T> => {
    const res = await fetch(input, {
      credentials: 'same-origin',
      ...init,
      headers,
    });
    return parseJsonApiResponse<T>(res);
  };

  try {
    return await performFetch();
  } catch (err) {
    if (
      options.retryOnWarmup &&
      err instanceof ApiResponseError &&
      err.isNonJson &&
      err.retryable
    ) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return await performFetch();
    }
    throw err;
  }
}
