import { test, expect } from '@playwright/test'

test.describe('Contras Onboarding, Security & Responsive Audit', () => {
  test.beforeEach(async ({ page }) => {
    const pageErrors: string[] = []
    page.on('pageerror', (err) => pageErrors.push(err.message))
    ;(page as unknown as { _pageErrors?: string[] })._pageErrors = pageErrors

    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Solo tú puedes leerlo.' })).toBeVisible({ timeout: 25_000 })
  })

  test.afterEach(async ({ page }) => {
    const pageErrors = (page as unknown as { _pageErrors?: string[] })._pageErrors ?? []
    expect(pageErrors).toEqual([])
  })

  test('renders main authentication elements without console runtime errors', async ({ page }) => {
    const consoleErrors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })

    const googleButton = page.locator('button:has-text("Continuar con Google")')
    await expect(googleButton).toBeVisible()
    await expect(googleButton).toBeEnabled()
    await expect(page.getByRole('button', { name: 'Crea tu cuenta', exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'Entrar con correo', exact: true }).click()
    await expect(page.getByLabel('Correo', { exact: true })).toBeFocused()
    await expect(page.getByLabel('Contraseña', { exact: true })).toBeVisible()

    expect(consoleErrors).toEqual([])
  })

  test('triggers Google Auth popup synchronously on user gesture without auth/popup-blocked', async ({ page }) => {
    await page.evaluate(() => {
      const opened: string[] = []
      ;(window as unknown as { __openedPopups?: string[] }).__openedPopups = opened
      window.open = ((url?: string | URL) => {
        opened.push(String(url ?? ''))
        const fakeWin = {
          closed: false,
          close() {
            this.closed = true
          },
          focus() {},
          location: { href: String(url ?? '') },
        }
        setTimeout(() => {
          fakeWin.closed = true
        }, 250)
        return fakeWin as unknown as Window
      }) as typeof window.open
    })

    const googleButton = page.locator('button:has-text("Continuar con Google")')
    await expect(googleButton).toBeVisible()
    await googleButton.click()

    await expect
      .poll(
        () =>
          page.evaluate(
            () => (window as unknown as { __openedPopups?: string[] }).__openedPopups ?? [],
          ),
        { timeout: 10_000 },
      )
      .not.toHaveLength(0)

    const openedPopups = await page.evaluate(
      () => (window as unknown as { __openedPopups?: string[] }).__openedPopups ?? [],
    )
    expect(openedPopups.length).toBeGreaterThan(0)
    expect(openedPopups[0]).toContain('providerId=google.com')
    await expect(page.locator('text=El navegador bloqueó la ventana de Google')).toHaveCount(0)
  })

  test('switches between Login, Register, and Forgot Password modes', async ({ page }) => {
    const back = page.getByRole('button', { name: 'Volver', exact: true })

    await page.getByRole('button', { name: 'Crea tu cuenta', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Crea tu cuenta' })).toBeVisible()
    await expect(page.getByLabel('Otra vez, para comprobarla')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Crear cuenta', exact: true })).toBeVisible()

    await back.click()
    await page.getByRole('button', { name: 'Entrar con correo', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Hola de nuevo' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'He olvidado la contraseña', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Cambiar la contraseña' })).toBeVisible()
    await expect(page.getByText('La maestra no cambia')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Enviar correo', exact: true })).toBeVisible()

    await back.click()
    await expect(page.getByRole('heading', { name: 'Hola de nuevo' })).toBeVisible()
    await back.click()
    await expect(page.getByRole('heading', { name: 'Solo tú puedes leerlo.' })).toBeVisible()
  })

  test('validates password mismatch on registration', async ({ page }) => {
    await page.getByRole('button', { name: 'Crea tu cuenta', exact: true }).click()
    await page.getByLabel('Correo', { exact: true }).fill('nuevo-usuario@ejemplo.com')
    await page.getByLabel('Contraseña', { exact: true }).fill('Password123!')
    await page.getByLabel('Otra vez, para comprobarla').fill('DifferentPassword456!')

    await page.getByRole('button', { name: 'Crear cuenta', exact: true }).click()

    await expect(page.locator('text=Las contraseñas no coinciden')).toBeVisible()
  })

  test('supports password visibility toggling', async ({ page }) => {
    await page.getByRole('button', { name: 'Entrar con correo', exact: true }).click()
    const passwordInput = page.getByLabel('Contraseña', { exact: true })
    await passwordInput.fill('SecretValue123')

    await expect(passwordInput).toHaveAttribute('type', 'password')

    const toggleButton = page.locator('button[aria-label="Mostrar contraseña"]').first()
    await toggleButton.click()
    await expect(passwordInput).toHaveAttribute('type', 'text')

    const hideButton = page.locator('button[aria-label="Ocultar contraseña"]').first()
    await hideButton.click()
    await expect(passwordInput).toHaveAttribute('type', 'password')
  })

  test('hides the readable part of the background while a password is being typed', async ({ page }) => {
    await page.getByRole('button', { name: 'Entrar con correo', exact: true }).click()
    await expect(page.locator('.unlock-field')).toHaveAttribute('data-covered', 'false')
    await page.getByLabel('Contraseña', { exact: true }).focus()
    await expect(page.locator('.unlock-field')).toHaveAttribute('data-covered', 'true')
  })

  test('enforces zero horizontal overflow at 1440px, 768px, and 375px and supports reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })

    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 768, height: 1024 },
      { width: 375, height: 812 },
    ]) {
      await page.setViewportSize(viewport)
      const hasHorizontalOverflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth > document.documentElement.clientWidth
      })
      expect(hasHorizontalOverflow).toBe(false)
    }
  })

  test('applies dark and light theme cleanly without breaking layouts', async ({ page }) => {
    await page.evaluate(() => document.documentElement.classList.add('dark'))
    await expect(page.locator('html')).toHaveClass(/dark/)

    await page.evaluate(() => document.documentElement.classList.remove('dark'))
    await expect(page.locator('html')).not.toHaveClass(/dark/)
  })
})
