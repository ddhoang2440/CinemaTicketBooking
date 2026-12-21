/// <reference types="vite/client" />

import type { JSX as ReactJSX } from 'react';

declare global {
  interface ImportMetaEnv {
    readonly VITE_API_BASE_URL?: string;
    readonly VITE_GOOGLE_CLIENT_ID?: string;
    readonly VITE_PAYMENT_API_URL?: string;
  }

  namespace JSX {
    type Element = ReactJSX.Element;
  }
}
