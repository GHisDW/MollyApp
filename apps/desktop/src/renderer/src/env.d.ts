import type { MollyApi } from '@molly/shared';

declare global {
  interface Window {
    molly: MollyApi;
  }
}
