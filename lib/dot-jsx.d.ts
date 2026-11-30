import type * as React from 'react';

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'dot-app-switcher': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        current?: string;
        apps?: string;
      };
      'dot-ask-dobal': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        app?: string;
        endpoint?: string;
        title?: string;
        context?: string;
      };
    }
  }
}
