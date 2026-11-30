declare module '@dot-workspace/app-switcher' {
  export const packageName: string;
  export const dotApps: { id: string; name: string; url: string; icon: string }[];
  export function defineAppSwitcher(tag?: string): void;
}

declare module '@dot-workspace/ask-dobal' {
  export const packageName: string;
  export function defineAskDobal(tag?: string): void;
}

declare module '@dot-workspace/dot-id' {
  export const packageName: string;
  export interface DotUser { id: string; email: string; name: string }
  export interface DotSession { accessToken: string; expiresAt: number; user: DotUser; apps: string[] }
  export function createDotIdClient(opts?: { authOrigin?: string; appId?: string }): {
    getSession(): DotSession | null;
    getApps(): string[];
    signIn(opts?: { returnTo?: string }): void;
    signOut(): void;
    consumeCallback(): Promise<DotSession | null>;
    onAuthChange(cb: (s: DotSession | null) => void): () => void;
  };
}
