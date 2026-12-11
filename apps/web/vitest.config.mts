import path from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const appRoot = __dirname;
const repoRoot = path.resolve(appRoot, '../..');

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'node',
    setupFiles: [path.join(appRoot, 'vitest.setup.ts')],
    include: [path.join(repoRoot, 'tests/unit/**/*.test.{ts,tsx}')],
    // Component tests declare `@vitest-environment jsdom` at the top of the file.
    restoreMocks: true,
  },
  resolve: {
    alias: {
      '@': appRoot,
      '@shared': path.join(repoRoot, 'shared'),
      '@services': path.join(repoRoot, 'services'),
      '@modules': path.join(repoRoot, 'modules'),
    },
  },
});
