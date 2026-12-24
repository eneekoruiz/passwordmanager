import path from 'node:path'
import { fileURLToPath } from 'node:url'
import base from '../tailwind.config.js'

const here = path.dirname(fileURLToPath(import.meta.url))

// Mismo tema que la v1: el formulario, los ajustes y el desbloqueo se comparten.
/** @type {import('tailwindcss').Config} */
export default {
  ...base,
  content: [path.join(here, 'src/**/*.{ts,tsx}'), path.join(here, '../src/**/*.{ts,tsx}')],
}
