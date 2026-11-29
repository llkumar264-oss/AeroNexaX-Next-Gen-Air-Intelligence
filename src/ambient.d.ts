declare module 'express' {
  export interface Request {
    body: any;
    params: Record<string, string>;
    query: Record<string, any>;
    headers: Record<string, string | string[] | undefined>;
    method: string;
    path: string;
    ip: string;
    get(name: string): string | undefined;
    is(type: string): string | false | null;
  }

  export interface Response {
    status(code: number): this;
    json(body: unknown): this;
    set(field: string, value: string): this;
    setHeader(name: string, value: string): void;
  }

  export type NextFunction = (err?: unknown) => void;
  export type RequestHandler = (req: Request, res: Response, next: NextFunction) => unknown;
  export type ErrorRequestHandler = (err: unknown, req: Request, res: Response, next: NextFunction) => unknown;

  export interface Router {
    get(path: string, ...handlers: RequestHandler[]): this;
    post(path: string, ...handlers: RequestHandler[]): this;
    patch(path: string, ...handlers: RequestHandler[]): this;
    use(...handlers: Array<string | RequestHandler | ErrorRequestHandler | Router>): this;
  }

  export interface Application extends Router {
    disable(setting: string): this;
    set(setting: string, val: unknown): this;
    listen(port: number, cb?: () => void): import('node:http').Server;
  }

  function express(): Application;
  namespace express {
    export function Router(): Router;
    export function json(options?: {
      limit?: string | number;
      strict?: boolean;
      type?: string | string[] | ((req: Request) => boolean);
    }): RequestHandler;
    export const expressStatic: (
      root: string,
      options?: { maxAge?: string | number; index?: boolean; setHeaders?: (res: Response, path: string) => void },
    ) => RequestHandler;
    export { expressStatic as static };
  }
  export const Router: typeof express.Router;
  export default express;
}

declare module 'compression' {
  export default function compression(): import('express').RequestHandler;
}

declare module 'helmet' {
  export default function helmet(options?: Record<string, unknown>): import('express').RequestHandler;
}

declare module 'jsdom' {
  export class JSDOM {
    constructor(html?: string, options?: Record<string, unknown>);
    window: Window & typeof globalThis;
  }
}
