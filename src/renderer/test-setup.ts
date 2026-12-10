import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(cleanup);

if (process.env.RECORD_MARKUP)
  await import('../../scripts/style-compare/record');
