import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { InteractionRequiredAuthError, InteractionStatus } from '@azure/msal-browser'
import type { AccountInfo } from '@azure/msal-browser'
import { useIsAuthenticated, useMsal } from '@azure/msal-react'
import './App.css'
import { apiScopes, apiTokenRequest, entraIsConfigured, loginRequest } from './authConfig'

type HttpMethod =
  | 'GET'
  | 'POST'
  | 'PUT'
  | 'PATCH'
  | 'DELETE'
  | 'OPTIONS'
  | 'HEAD'

type Schema = {
  $ref?: string
  type?: string
  title?: string
  format?: string
  enum?: string[]
  default?: unknown
  properties?: Record<string, Schema>
  required?: string[]
  items?: Schema
  allOf?: Schema[]
  anyOf?: Schema[]
  oneOf?: Schema[]
}

type ApiParameter = {
  name: string
  in: 'path' | 'query' | 'header' | 'cookie'
  required?: boolean
  schema?: Schema
}

type Operation = {
  tags?: string[]
  summary?: string
  operationId?: string
  parameters?: ApiParameter[]
  requestBody?: {
    required?: boolean
    content?: Record<string, { schema?: Schema }>
  }
}

type OpenApiDoc = {
  info?: {
    title?: string
    version?: string
  }
  paths: Record<string, Partial<Record<Lowercase<HttpMethod>, Operation>>>
  components?: {
    schemas?: Record<string, Schema>
  }
}

type Endpoint = {
  id: string
  method: HttpMethod
  path: string
  operation: Operation
}

type ApiResponse = {
  status: number
  statusText: string
  duration: number
  body: unknown
}

const METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
const METHOD_SET = new Set(['get', 'post', 'put', 'patch', 'delete', 'options', 'head'])

function resolveRef(ref: string, doc: OpenApiDoc): Schema {
  const name = ref.replace('#/components/schemas/', '')
  return doc.components?.schemas?.[name] ?? {}
}

function resolveSchema(schema: Schema | undefined, doc: OpenApiDoc, seen = new Set<string>()): Schema {
  if (!schema) return {}

  if (schema.$ref) {
    if (seen.has(schema.$ref)) return {}
    seen.add(schema.$ref)
    return resolveSchema(resolveRef(schema.$ref, doc), doc, seen)
  }

  const composed = schema.allOf ?? schema.anyOf ?? schema.oneOf
  if (composed?.length) {
    return composed.reduce<Schema>(
      (merged, part) => {
        const resolved = resolveSchema(part, doc, seen)
        return {
          ...merged,
          ...resolved,
          properties: {
            ...merged.properties,
            ...resolved.properties,
          },
          required: [...(merged.required ?? []), ...(resolved.required ?? [])],
        }
      },
      { ...schema, allOf: undefined, anyOf: undefined, oneOf: undefined },
    )
  }

  return schema
}

function getBodySchema(endpoint: Endpoint | undefined): Schema | undefined {
  return endpoint?.operation.requestBody?.content?.['application/json']?.schema
}

function titleFromOperation(endpoint: Endpoint) {
  return endpoint.operation.summary || endpoint.operation.operationId || `${endpoint.method} ${endpoint.path}`
}

function createEndpoints(openApi: OpenApiDoc | null): Endpoint[] {
  if (!openApi) return []

  return Object.entries(openApi.paths).flatMap(([path, operations]) =>
    Object.entries(operations)
      .filter(([method]) => METHOD_SET.has(method))
      .map(([method, operation]) => ({
        id: `${method.toUpperCase()} ${path}`,
        method: method.toUpperCase() as HttpMethod,
        path,
        operation: operation as Operation,
      })),
  )
}

function normalizeValue(value: unknown, schema: Schema, required: boolean) {
  if (value === '' || value === undefined || value === null) {
    return required ? value : undefined
  }

  if (schema.type === 'integer') return Number.parseInt(String(value), 10)
  if (schema.type === 'number') return Number(value)
  if (schema.type === 'boolean') return value === true || value === 'true'
  if (schema.type === 'array') {
    return String(value)
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  }

  return value
}

function prettyJson(value: unknown) {
  return JSON.stringify(value, null, 2)
}

function getInitialBaseUrl() {
  return (
    localStorage.getItem('lam-api-base-url') ||
    import.meta.env.VITE_API_BASE_URL ||
    'http://localhost:8000'
  )
}

function SignInPanel({
  busy,
  onLogin,
}: {
  busy: boolean
  onLogin: () => void
}) {
  return (
    <main className="login-shell">
      <section className="login-panel">
        <p className="eyebrow">Microsoft Entra ID</p>
        <h1>Sign in to   API Console</h1>
        <p>
          Use your organization account to access the backend API workspace.
        </p>

        {!entraIsConfigured && (
          <div className="error-banner">
            Add <code>VITE_ENTRA_CLIENT_ID</code> and <code>VITE_ENTRA_TENANT_ID</code> before signing in.
          </div>
        )}

        <button
          type="button"
          className="microsoft-button"
          onClick={onLogin}
          disabled={!entraIsConfigured || busy}
        >
          {busy ? 'Opening Microsoft sign-in' : 'Sign in with Microsoft'}
        </button>
      </section>
    </main>
  )
}

function getAccountLabel(account: AccountInfo | undefined) {
  return account?.name || account?.username || 'Signed in'
}

function App() {
  const { instance, accounts, inProgress } = useMsal()
  const isAuthenticated = useIsAuthenticated()
  const [apiBaseUrl, setApiBaseUrl] = useState(getInitialBaseUrl)
  const [openApi, setOpenApi] = useState<OpenApiDoc | null>(null)
  const [selectedId, setSelectedId] = useState('')
  const [methodFilter, setMethodFilter] = useState<HttpMethod | 'ALL'>('ALL')
  const [search, setSearch] = useState('')
  const [paramValues, setParamValues] = useState<Record<string, string>>({})
  const [bodyValues, setBodyValues] = useState<Record<string, unknown>>({})
  const [rawBody, setRawBody] = useState('')
  const [response, setResponse] = useState<ApiResponse | null>(null)
  const [schemaError, setSchemaError] = useState('')
  const [loadingSchema, setLoadingSchema] = useState(false)
  const [sending, setSending] = useState(false)
  const activeAccount = instance.getActiveAccount() ?? accounts[0]
  const authBusy = inProgress !== InteractionStatus.None

  const endpoints = useMemo(() => createEndpoints(openApi), [openApi])

  const filteredEndpoints = useMemo(() => {
    const term = search.trim().toLowerCase()

    return endpoints.filter((endpoint) => {
      const matchesMethod = methodFilter === 'ALL' || endpoint.method === methodFilter
      const matchesSearch =
        !term ||
        endpoint.path.toLowerCase().includes(term) ||
        titleFromOperation(endpoint).toLowerCase().includes(term) ||
        endpoint.operation.tags?.some((tag) => tag.toLowerCase().includes(term))

      return matchesMethod && matchesSearch
    })
  }, [endpoints, methodFilter, search])

  const selectedEndpoint = useMemo(
    () => endpoints.find((endpoint) => endpoint.id === selectedId) ?? endpoints[0],
    [endpoints, selectedId],
  )

  const bodySchema = useMemo(() => {
    if (!selectedEndpoint || !openApi) return {}
    return resolveSchema(getBodySchema(selectedEndpoint), openApi)
  }, [openApi, selectedEndpoint])

  const bodyProperties = bodySchema.properties ?? {}
  const bodyRequired = new Set(bodySchema.required ?? [])
  const parameters = selectedEndpoint?.operation.parameters ?? []

  async function handleLogin() {
    if (!entraIsConfigured || authBusy) return
    await instance.loginRedirect(loginRequest)
  }

  async function handleLogout() {
    await instance.logoutRedirect({
      account: activeAccount,
    })
  }

  async function getAccessToken() {
    if (!apiScopes.length) return null

    const account = instance.getActiveAccount() ?? accounts[0]
    if (!account) return null

    try {
      const result = await instance.acquireTokenSilent({
        ...apiTokenRequest,
        account,
      })
      return result.accessToken
    } catch (error) {
      if (error instanceof InteractionRequiredAuthError) {
        await instance.acquireTokenRedirect({
          ...apiTokenRequest,
          account,
        })
        return null
      }

      throw error
    }
  }

  async function getAuthHeaders(): Promise<Record<string, string>> {
    const token = await getAccessToken()
    return token ? { Authorization: `Bearer ${token}` } : {}
  }

  useEffect(() => {
    if (accounts.length > 0) {
      instance.setActiveAccount(accounts[0])
    }
  }, [accounts, instance])

  useEffect(() => {
    if (isAuthenticated) {
      loadOpenApi()
    }
  }, [isAuthenticated])

  useEffect(() => {
    if (!selectedEndpoint) return

    const nextParams: Record<string, string> = {}
    parameters.forEach((parameter) => {
      nextParams[parameter.name] = ''
    })
    setParamValues(nextParams)

    const nextBody: Record<string, unknown> = {}
    Object.entries(bodyProperties).forEach(([name, schema]) => {
      const resolved = openApi ? resolveSchema(schema, openApi) : schema
      if (resolved.default !== undefined) {
        nextBody[name] = resolved.default
      } else if (resolved.type === 'boolean') {
        nextBody[name] = false
      } else {
        nextBody[name] = ''
      }
    })
    setBodyValues(nextBody)
    setRawBody('')
    setResponse(null)
  }, [selectedEndpoint?.id, openApi])

  useEffect(() => {
    if (!selectedId && endpoints.length) {
      setSelectedId(endpoints[0].id)
    }
  }, [endpoints, selectedId])

  async function loadOpenApi() {
    const normalizedBase = apiBaseUrl.replace(/\/$/, '')
    setLoadingSchema(true)
    setSchemaError('')

    try {
      const result = await fetch(`${normalizedBase}/openapi.json`, {
        headers: await getAuthHeaders(),
      })
      if (!result.ok) throw new Error(`${result.status} ${result.statusText}`)
      const data = (await result.json()) as OpenApiDoc
      localStorage.setItem('lam-api-base-url', normalizedBase)
      setApiBaseUrl(normalizedBase)
      setOpenApi(data)
      setSelectedId('')
    } catch (error) {
      setSchemaError(error instanceof Error ? error.message : 'Unable to load OpenAPI schema')
      setOpenApi(null)
    } finally {
      setLoadingSchema(false)
    }
  }

  function buildUrl(endpoint: Endpoint) {
    const base = apiBaseUrl.replace(/\/$/, '')
    let path = endpoint.path

    parameters
      .filter((parameter) => parameter.in === 'path')
      .forEach((parameter) => {
        path = path.replace(`{${parameter.name}}`, encodeURIComponent(paramValues[parameter.name] ?? ''))
      })

    const url = new URL(`${base}${path}`)
    parameters
      .filter((parameter) => parameter.in === 'query')
      .forEach((parameter) => {
        const value = paramValues[parameter.name]
        if (value) url.searchParams.set(parameter.name, value)
      })

    return url
  }

  function buildBody() {
    if (!selectedEndpoint?.operation.requestBody) return undefined

    if (!Object.keys(bodyProperties).length) {
      return rawBody.trim() ? JSON.parse(rawBody) : undefined
    }

    return Object.entries(bodyProperties).reduce<Record<string, unknown>>((body, [name, schema]) => {
      if (!openApi) return body
      const resolved = resolveSchema(schema, openApi)
      const normalized = normalizeValue(bodyValues[name], resolved, bodyRequired.has(name))
      if (normalized !== undefined) body[name] = normalized
      return body
    }, {})
  }

  async function sendRequest(event: FormEvent) {
    event.preventDefault()
    if (!selectedEndpoint) return

    setSending(true)
    setResponse(null)

    try {
      const body = buildBody()
      const authHeaders = await getAuthHeaders()
      const start = performance.now()
      const result = await fetch(buildUrl(selectedEndpoint), {
        method: selectedEndpoint.method,
        headers:
          body === undefined
            ? authHeaders
            : { ...authHeaders, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      const contentType = result.headers.get('content-type') ?? ''
      const responseBody = contentType.includes('application/json') ? await result.json() : await result.text()
      setResponse({
        status: result.status,
        statusText: result.statusText,
        duration: Math.round(performance.now() - start),
        body: responseBody,
      })
    } catch (error) {
      setResponse({
        status: 0,
        statusText: 'Request failed',
        duration: 0,
        body: error instanceof Error ? error.message : error,
      })
    } finally {
      setSending(false)
    }
  }

  function renderInput(
    name: string,
    schema: Schema | undefined,
    value: unknown,
    required: boolean,
    onChange: (value: unknown) => void,
  ) {
    const resolved = openApi ? resolveSchema(schema, openApi) : schema ?? {}
    const label = `${name}${required ? ' *' : ''}`

    if (resolved.enum?.length) {
      return (
        <label className="field" key={name}>
          <span>{label}</span>
          <select value={String(value ?? '')} onChange={(event) => onChange(event.target.value)} required={required}>
            {!required && <option value="">No value</option>}
            {resolved.enum.map((option) => (
              <option value={option} key={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
      )
    }

    if (resolved.type === 'boolean') {
      return (
        <label className="check-field" key={name}>
          <input
            type="checkbox"
            checked={Boolean(value)}
            onChange={(event) => onChange(event.target.checked)}
          />
          <span>{label}</span>
        </label>
      )
    }

    const inputType =
      resolved.type === 'integer' || resolved.type === 'number'
        ? 'number'
        : resolved.format === 'email'
          ? 'email'
          : 'text'

    return (
      <label className="field" key={name}>
        <span>{label}</span>
        <input
          type={inputType}
          value={String(value ?? '')}
          onChange={(event) => onChange(event.target.value)}
          required={required}
        />
      </label>
    )
  }

  if (!isAuthenticated) {
    return <SignInPanel busy={authBusy} onLogin={handleLogin} />
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">LAM Backend</p>
          <h1>API Console</h1>
        </div>
        <div className="topbar-actions">
          <div className="identity-pill">
            <span>{getAccountLabel(activeAccount)}</span>
            <button type="button" onClick={handleLogout}>
              Sign out
            </button>
          </div>
          <div className="base-control">
            <label htmlFor="api-base">Base URL</label>
            <div className="base-row">
              <input
                id="api-base"
                value={apiBaseUrl}
                onChange={(event) => setApiBaseUrl(event.target.value)}
              />
              <button type="button" onClick={loadOpenApi} disabled={loadingSchema}>
                {loadingSchema ? 'Loading' : 'Reload'}
              </button>
            </div>
          </div>
        </div>
      </header>

      <section className="status-strip" aria-label="API summary">
        <div>
          <span>{endpoints.length}</span>
          <p>Endpoints</p>
        </div>
        <div>
          <span>{openApi?.info?.version ?? '-'}</span>
          <p>Version</p>
        </div>
        <div>
          <span className={schemaError ? 'bad' : 'good'}>{schemaError ? 'Offline' : 'Ready'}</span>
          <p>Schema</p>
        </div>
      </section>

      <section className="workspace">
        <aside className="sidebar" aria-label="Endpoints">
          <div className="search-row">
            <input
              placeholder="Search APIs"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <div className="method-tabs">
            <button
              type="button"
              className={methodFilter === 'ALL' ? 'active' : ''}
              onClick={() => setMethodFilter('ALL')}
            >
              All
            </button>
            {METHODS.map((method) => (
              <button
                type="button"
                className={methodFilter === method ? 'active' : ''}
                onClick={() => setMethodFilter(method)}
                key={method}
              >
                {method}
              </button>
            ))}
          </div>

          <div className="endpoint-list">
            {filteredEndpoints.map((endpoint) => (
              <button
                type="button"
                className={endpoint.id === selectedEndpoint?.id ? 'endpoint active' : 'endpoint'}
                onClick={() => setSelectedId(endpoint.id)}
                key={endpoint.id}
              >
                <span className={`method method-${endpoint.method}`}>{endpoint.method}</span>
                <span>
                  <strong>{titleFromOperation(endpoint)}</strong>
                  <small>{endpoint.path}</small>
                </span>
              </button>
            ))}
            {!filteredEndpoints.length && <p className="empty-state">No endpoints found.</p>}
          </div>
        </aside>

        <section className="request-panel">
          {schemaError && (
            <div className="error-banner">
              Could not load <code>/openapi.json</code>: {schemaError}
            </div>
          )}

          {selectedEndpoint && (
            <>
              <div className="request-heading">
                <div>
                  <span className={`method method-${selectedEndpoint.method}`}>{selectedEndpoint.method}</span>
                  <h2>{titleFromOperation(selectedEndpoint)}</h2>
                  <p>{selectedEndpoint.path}</p>
                </div>
                <span className="tag">{selectedEndpoint.operation.tags?.[0] ?? 'API'}</span>
              </div>

              <form className="request-form" onSubmit={sendRequest}>
                {!!parameters.length && (
                  <fieldset>
                    <legend>Parameters</legend>
                    <div className="field-grid">
                      {parameters.map((parameter) =>
                        renderInput(
                          parameter.name,
                          parameter.schema,
                          paramValues[parameter.name],
                          Boolean(parameter.required),
                          (value) =>
                            setParamValues((current) => ({
                              ...current,
                              [parameter.name]: String(value ?? ''),
                            })),
                        ),
                      )}
                    </div>
                  </fieldset>
                )}

                {selectedEndpoint.operation.requestBody && (
                  <fieldset>
                    <legend>Body</legend>
                    {!!Object.keys(bodyProperties).length ? (
                      <div className="field-grid">
                        {Object.entries(bodyProperties).map(([name, schema]) =>
                          renderInput(name, schema, bodyValues[name], bodyRequired.has(name), (value) =>
                            setBodyValues((current) => ({
                              ...current,
                              [name]: value,
                            })),
                          ),
                        )}
                      </div>
                    ) : (
                      <textarea
                        value={rawBody}
                        onChange={(event) => setRawBody(event.target.value)}
                        rows={8}
                        placeholder="{ }"
                      />
                    )}
                  </fieldset>
                )}

                {!parameters.length && !selectedEndpoint.operation.requestBody && (
                  <p className="empty-state">No input needed for this request.</p>
                )}

                <div className="action-row">
                  <button className="send-button" type="submit" disabled={sending}>
                    {sending ? 'Sending' : 'Send Request'}
                  </button>
                  <code>{selectedEndpoint.method} {selectedEndpoint.path}</code>
                </div>
              </form>
            </>
          )}
        </section>

        <aside className="response-panel" aria-label="Response">
          <div className="panel-heading">
            <h2>Response</h2>
            {response && (
              <span className={response.status >= 200 && response.status < 300 ? 'status-ok' : 'status-bad'}>
                {response.status || 'ERR'} {response.duration ? `${response.duration}ms` : ''}
              </span>
            )}
          </div>
          <pre>{response ? prettyJson(response.body) : '// Response will appear here'}</pre>
        </aside>
      </section>
    </main>
  )
}

export default App
