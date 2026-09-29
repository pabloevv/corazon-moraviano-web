/** Open admin dialogs survive a page reload in the same browser tab. */
const PREFIX = 'moravia:admin-ui:v1:'

const key = (userId: string, scope: string) => `${PREFIX}${encodeURIComponent(userId)}:${encodeURIComponent(scope)}`

export function readAdminUiState<T>(userId: string, scope: string): T | null {
  try {
    const value = sessionStorage.getItem(key(userId, scope))
    return value && value.length < 4096 ? JSON.parse(value) as T : null
  } catch { return null }
}

export function writeAdminUiState<T>(userId: string, scope: string, value: T) {
  try { sessionStorage.setItem(key(userId, scope), JSON.stringify(value)) } catch { /* storage disabled */ }
}

export function clearAdminUiState(userId: string, scope: string) {
  try { sessionStorage.removeItem(key(userId, scope)) } catch { /* storage disabled */ }
}
