const KEY = 'kb_auth'

export function getAuth() {
  try {
    return JSON.parse(localStorage.getItem(KEY))
  } catch {
    return null
  }
}

export const saveAuth = (data) => localStorage.setItem(KEY, JSON.stringify(data))
export const clearAuth = () => localStorage.removeItem(KEY)