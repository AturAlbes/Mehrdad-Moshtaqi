/*
 * Mehrdad Moshtaqi Website
 * API Client
 * Version: 1.0.1
 *
 * Centralized HTTP API client.
 *
 * Features:
 * - GET, POST, PUT, PATCH and DELETE requests.
 * - JSON request and response handling.
 * - Request timeout.
 * - AbortController support.
 * - Request cancellation.
 * - Query parameter serialization.
 * - Configurable headers.
 * - Structured API errors.
 * - Safe response parsing.
 * - Optional credentials.
 * - Request lifecycle hooks.
 */

const DEFAULT_TIMEOUT = 15000;

const DEFAULT_HEADERS = Object.freeze({
  Accept: "application/json",
});

const HTTP_METHODS = new Set([
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
]);

const isPlainObject = (value) => {
  if (
    value === null ||
    typeof value !== "object"
  ) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);

  return (
    prototype === Object.prototype ||
    prototype === null
  );
};

const isValidUrl = (value) => {
  return (
    typeof value === "string" &&
    value.trim().length > 0
  );
};

const normalizeMethod = (method) => {
  if (typeof method !== "string") {
    return null;
  }

  const normalized = method.toUpperCase();

  return HTTP_METHODS.has(normalized)
    ? normalized
    : null;
};

const normalizeBaseUrl = (baseUrl) => {
  if (
    typeof baseUrl !== "string" ||
    !baseUrl.trim()
  ) {
    return "";
  }

  return baseUrl.trim().replace(/\/+$/, "");
};

const joinUrl = (baseUrl, endpoint) => {
  if (!isValidUrl(endpoint)) {
    throw new TypeError(
      "API endpoint must be a non-empty string."
    );
  }

  const normalizedEndpoint = endpoint.trim();

  if (
    /^https?:\/\//i.test(normalizedEndpoint)
  ) {
    return normalizedEndpoint;
  }

  const normalizedBaseUrl =
    normalizeBaseUrl(baseUrl);

  if (!normalizedBaseUrl) {
    return normalizedEndpoint;
  }

  return (
    normalizedBaseUrl +
    "/" +
    normalizedEndpoint.replace(/^\/+/, "")
  );
};

const serializeQuery = (params) => {
  if (!isPlainObject(params)) {
    return "";
  }

  const searchParams = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (
      value === undefined ||
      value === null
    ) {
      continue;
    }

    if (Array.isArray(value)) {
      for (const item of value) {
        if (
          item !== undefined &&
          item !== null
        ) {
          if (
            typeof item === "object" &&
            !(item instanceof Date)
          ) {
            searchParams.append(
              key,
              JSON.stringify(item)
            );
          } else if (item instanceof Date) {
            if (!Number.isNaN(item.getTime())) {
              searchParams.append(
                key,
                item.toISOString()
              );
            }
          } else {
            searchParams.append(
              key,
              String(item)
            );
          }
        }
      }

      continue;
    }

    if (value instanceof Date) {
      if (!Number.isNaN(value.getTime())) {
        searchParams.set(
          key,
          value.toISOString()
        );
      }

      continue;
    }

    if (
      typeof value === "object" &&
      value !== null
    ) {
      searchParams.set(
        key,
        JSON.stringify(value)
      );

      continue;
    }

    searchParams.set(key, String(value));
  }

  return searchParams.toString();
};

const appendQuery = (url, params) => {
  const query = serializeQuery(params);

  if (!query) {
    return url;
  }

  const separator = url.includes("?")
    ? "&"
    : "?";

  return `${url}${separator}${query}`;
};

const createHeaders = (headers = {}) => {
  const result = new Headers(DEFAULT_HEADERS);

  if (headers instanceof Headers) {
    headers.forEach((value, key) => {
      result.set(key, value);
    });

    return result;
  }

  if (
    headers &&
    typeof headers === "object"
  ) {
    for (const [key, value] of Object.entries(headers)) {
      if (
        typeof key === "string" &&
        value !== undefined &&
        value !== null
      ) {
        result.set(key, String(value));
      }
    }
  }

  return result;
};

const createAbortError = (message = "Request aborted.") => {
  const error = new Error(message);

  error.name = "AbortError";

  return error;
};

const createTimeoutError = (timeout) => {
  const error = new Error(
    `Request timed out after ${timeout}ms.`
  );

  error.name = "TimeoutError";
  error.timeout = timeout;

  return error;
};

const createApiError = ({
  message,
  status = 0,
  statusText = "",
  url = "",
  method = "",
  data = null,
  cause = null,
}) => {
  const error = new Error(
    message || "API request failed."
  );

  error.name = "ApiError";
  error.status = status;
  error.statusText = statusText;
  error.url = url;
  error.method = method;
  error.data = data;

  if (cause) {
    error.cause = cause;
  }

  return error;
};

const parseResponse = async (response) => {
  if (response.status === 204 || response.status === 205) {
    return null;
  }

  const contentType =
    response.headers.get("content-type") || "";

  if (
    contentType.includes("application/json") ||
    contentType.includes("+json")
  ) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }

  try {
    return await response.text();
  } catch {
    return null;
  }
};

const createRequestSignal = (
  externalSignal,
  timeout
) => {
  const controller = new AbortController();

  let timeoutId = null;
  let externalAbortHandler = null;

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalAbortHandler = () => {
        controller.abort(externalSignal.reason);
      };

      externalSignal.addEventListener(
        "abort",
        externalAbortHandler,
        { once: true }
      );
    }
  }

  if (
    Number.isFinite(timeout) &&
    timeout > 0
  ) {
    timeoutId = setTimeout(() => {
      controller.abort(
        createTimeoutError(timeout)
      );
    }, timeout);
  }

  return {
    controller,
    signal: controller.signal,

    cleanup() {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }

      if (
        externalSignal &&
        externalAbortHandler
      ) {
        externalSignal.removeEventListener(
          "abort",
          externalAbortHandler
        );

        externalAbortHandler = null;
      }
    },
  };
};

export class ApiClient {
  #baseUrl;
  #defaultHeaders;
  #timeout;
  #credentials;
  #fetch;
  #onRequest;
  #onResponse;
  #onError;
  #destroyed;
  #activeRequests;

  constructor(options = {}) {
    if (!isPlainObject(options)) {
      throw new TypeError(
        "API client options must be a plain object."
      );
    }

    const {
      baseUrl = "",
      headers = {},
      timeout = DEFAULT_TIMEOUT,
      credentials = "same-origin",
      fetch: fetchImplementation,
      onRequest = null,
      onResponse = null,
      onError = null,
    } = options;

    if (
      !Number.isFinite(timeout) ||
      timeout < 0
    ) {
      throw new TypeError(
        "API timeout must be a non-negative number."
      );
    }

    if (
      ![
        "omit",
        "same-origin",
        "include",
      ].includes(credentials)
    ) {
      throw new TypeError(
        "Invalid credentials mode."
      );
    }

    const fetchFunction =
      fetchImplementation ||
      globalThis.fetch;

    if (typeof fetchFunction !== "function") {
      throw new Error(
        "Fetch API is not available."
      );
    }

    this.#baseUrl = normalizeBaseUrl(baseUrl);
    this.#defaultHeaders = createHeaders(headers);
    this.#timeout = timeout;
    this.#credentials = credentials;
    this.#fetch = fetchFunction;

    this.#onRequest =
      typeof onRequest === "function"
        ? onRequest
        : null;

    this.#onResponse =
      typeof onResponse === "function"
        ? onResponse
        : null;

    this.#onError =
      typeof onError === "function"
        ? onError
        : null;

    this.#destroyed = false;
    this.#activeRequests = new Set();
  }

  get baseUrl() {
    return this.#baseUrl;
  }

  get activeRequestCount() {
    return this.#activeRequests.size;
  }

  get destroyed() {
    return this.#destroyed;
  }

  #assertActive() {
    if (this.#destroyed) {
      throw new Error(
        "API client has been destroyed."
      );
    }
  }

  #notify(handler, payload) {
    if (!handler) {
      return;
    }

    try {
      const result = handler(payload);

      if (
        result &&
        typeof result.then === "function"
      ) {
        Promise.resolve(result).catch(() => {});
      }
    } catch {
      // Lifecycle hooks must not break requests.
    }
  }

  async request(endpoint, options = {}) {
    this.#assertActive();

    if (!isPlainObject(options)) {
      throw new TypeError(
        "Request options must be a plain object."
      );
    }

    const {
      method = "GET",
      params = null,
      body,
      headers = {},
      timeout = this.#timeout,
      signal: externalSignal = null,
      credentials = this.#credentials,
      cache = "default",
      mode,
      redirect,
      referrerPolicy,
    } = options;

    const normalizedMethod = normalizeMethod(method);

    if (!normalizedMethod) {
      throw new TypeError(
        "Unsupported HTTP method."
      );
    }

    if (
      !Number.isFinite(timeout) ||
      timeout < 0
    ) {
      throw new TypeError(
        "Request timeout must be non-negative."
      );
    }

    if (
      externalSignal !== null &&
      (
        typeof externalSignal !== "object" ||
        typeof externalSignal.aborted !== "boolean"
      )
    ) {
      throw new TypeError(
        "Invalid AbortSignal."
      );
    }

    if (
      ![
        "omit",
        "same-origin",
        "include",
      ].includes(credentials)
    ) {
      throw new TypeError(
        "Invalid credentials mode."
      );
    }

    let url = joinUrl(
      this.#baseUrl,
      endpoint
    );

    url = appendQuery(url, params);

    const requestHeaders = createHeaders(
      this.#defaultHeaders
    );

    const additionalHeaders = createHeaders(headers);

    additionalHeaders.forEach((value, key) => {
      requestHeaders.set(key, value);
    });

    let requestBody;

    if (body !== undefined) {
      if (
        body instanceof FormData ||
        body instanceof Blob ||
        body instanceof ArrayBuffer ||
        ArrayBuffer.isView(body) ||
        typeof body === "string" ||
        body instanceof URLSearchParams
      ) {
        requestBody = body;
      } else {
        try {
          requestBody = JSON.stringify(body);

          if (!requestHeaders.has("Content-Type")) {
            requestHeaders.set(
              "Content-Type",
              "application/json"
            );
          }
        } catch (cause) {
          throw createApiError({
            message: "Request body cannot be serialized.",
            url,
            method: normalizedMethod,
            cause,
          });
        }
      }
    }

    if (
      normalizedMethod === "GET" &&
      requestBody !== undefined
    ) {
      throw new TypeError(
        "GET requests cannot have a body."
      );
    }

    const requestController = createRequestSignal(
      externalSignal,
      timeout
    );

    const requestInfo = Object.freeze({
      url,
      method: normalizedMethod,
      headers: new Headers(requestHeaders),
    });

    this.#activeRequests.add(requestController);

    this.#notify(this.#onRequest, requestInfo);

    try {
      const fetchOptions = {
        method: normalizedMethod,
        headers: requestHeaders,
        body: requestBody,
        signal: requestController.signal,
        credentials,
        cache,
      };

      if (mode !== undefined) {
        fetchOptions.mode = mode;
      }

      if (redirect !== undefined) {
        fetchOptions.redirect = redirect;
      }

      if (referrerPolicy !== undefined) {
        fetchOptions.referrerPolicy = referrerPolicy;
      }

      let response;

      try {
        response = await this.#fetch(
          url,
          fetchOptions
        );
      } catch (cause) {
        if (requestController.signal.aborted) {
          const reason =
            requestController.signal.reason;

          if (
            reason &&
            reason.name === "TimeoutError"
          ) {
            throw createTimeoutError(timeout);
          }

          throw createAbortError();
        }

        throw createApiError({
          message: "Network request failed.",
          url,
          method: normalizedMethod,
          cause,
        });
      }

      const data = await parseResponse(response);

      const responseInfo = Object.freeze({
        url,
        method: normalizedMethod,
        status: response.status,
        ok: response.ok,
        data,
      });

      this.#notify(
        this.#onResponse,
        responseInfo
      );

      if (!response.ok) {
        throw createApiError({
          message:
            data?.message ||
            data?.error ||
            response.statusText ||
            "API request failed.",
          status: response.status,
          statusText: response.statusText,
          url,
          method: normalizedMethod,
          data,
        });
      }

      return data;
    } catch (error) {
      this.#notify(this.#onError, {
        error,
        url,
        method: normalizedMethod,
      });

      throw error;
    } finally {
      requestController.cleanup();

      this.#activeRequests.delete(
        requestController
      );
    }
  }

  get(endpoint, options = {}) {
    return this.request(endpoint, {
      ...options,
      method: "GET",
    });
  }

  post(endpoint, body, options = {}) {
    return this.request(endpoint, {
      ...options,
      method: "POST",
      body,
    });
  }

  put(endpoint, body, options = {}) {
    return this.request(endpoint, {
      ...options,
      method: "PUT",
      body,
    });
  }

  patch(endpoint, body, options = {}) {
    return this.request(endpoint, {
      ...options,
      method: "PATCH",
      body,
    });
  }

  delete(endpoint, options = {}) {
    return this.request(endpoint, {
      ...options,
      method: "DELETE",
    });
  }

  abortAll(reason = "All requests cancelled.") {
    let count = 0;

    for (const request of this.#activeRequests) {
      try {
        if (
          request.controller &&
          !request.controller.signal.aborted
        ) {
          request.controller.abort(
            createAbortError(reason)
          );
          count += 1;
        }
      } catch {
        // Ignore already-aborted requests.
      }
    }

    return count;
  }

  destroy() {
    if (this.#destroyed) {
      return;
    }

    this.abortAll("API client destroyed.");

    this.#destroyed = true;

    this.#activeRequests.clear();

    this.#onRequest = null;
    this.#onResponse = null;
    this.#onError = null;
  }
}

export const createApiClient = (options = {}) => {
  return new ApiClient(options);
};

export default createApiClient;
