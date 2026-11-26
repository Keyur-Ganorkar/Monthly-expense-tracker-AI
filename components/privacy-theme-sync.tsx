'use client'

import { useEffect } from 'react'

export function PrivacyThemeSync() {
  useEffect(() => {
    const savedMode = document.cookie.split('; ').find(cookie => cookie.startsWith('expense-theme='))?.split('=')[1]
    const systemTheme = window.matchMedia('(prefers-color-scheme: dark)')
    const applyTheme = () => {
      const isDark = savedMode === 'dark' || (savedMode !== 'light' && systemTheme.matches)
      document.documentElement.dataset.theme = isDark ? 'dark' : 'light'
      document.documentElement.style.colorScheme = isDark ? 'dark' : 'light'
    }
    applyTheme()
    systemTheme.addEventListener('change', applyTheme)
    return () => systemTheme.removeEventListener('change', applyTheme)
  }, [])

  return null
}
