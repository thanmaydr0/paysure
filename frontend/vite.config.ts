import path from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  envDir: '..',
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
  test: {
    environment: 'happy-dom',
    setupFiles: './src/test-setup.ts',
    include: ['src/**/*.test.{ts,tsx}'],
    globals: true,
    coverage: {
      provider: 'v8',
      include: [
        'src/lib/format.ts',
        'src/components/assets/asset-schema.ts',
        'src/components/employees/employee-schema.ts',
        'src/components/subscriptions/subscription-schema.ts',
        'src/hooks/*.ts',
      ],
      reporter: ['text', 'json-summary', 'html'],
      reportsDirectory: './coverage',
      thresholds: {
        statements: 90,
        branches: 85,
        functions: 90,
        lines: 90,
      },
    },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'dependencies', test: /node_modules[\\/]/, minSize: 20_000, maxSize: 350_000 },
          ],
        },
      },
    },
  },
});
