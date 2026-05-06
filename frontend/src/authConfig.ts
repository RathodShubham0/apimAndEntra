import { LogLevel } from '@azure/msal-browser'
import type { Configuration, RedirectRequest, SilentRequest } from '@azure/msal-browser'

const configuredScopes =
  import.meta.env.VITE_ENTRA_API_SCOPES?.split(',')
    .map((scope: string) => scope.trim())
    .filter(Boolean) ?? []

export const entraClientId = import.meta.env.VITE_ENTRA_CLIENT_ID ?? ''
export const entraTenantId = import.meta.env.VITE_ENTRA_TENANT_ID ?? ''
export const entraIsConfigured = Boolean(entraClientId && entraTenantId)
export const apiScopes = configuredScopes

export const msalConfig: Configuration = {
  auth: {
    clientId: entraClientId || '00000000-0000-0000-0000-000000000000',
    authority: `https://login.microsoftonline.com/${entraTenantId || 'common'}`,
    redirectUri: import.meta.env.VITE_ENTRA_REDIRECT_URI ?? window.location.origin,
    postLogoutRedirectUri: window.location.origin,
  },
  cache: {
    cacheLocation: 'sessionStorage',
  },
  system: {
    loggerOptions: {
      loggerCallback: (_level, message, containsPii) => {
        if (!containsPii) {
          console.info(message)
        }
      },
      logLevel: LogLevel.Warning,
    },
  },
}

export const loginRequest: RedirectRequest = {
  scopes: configuredScopes.length ? configuredScopes : ['openid', 'profile', 'email'],
}

export const apiTokenRequest: Omit<SilentRequest, 'account'> = {
  scopes: configuredScopes,
}
