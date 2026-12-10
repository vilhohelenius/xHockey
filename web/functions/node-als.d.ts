// Workers provide AsyncLocalStorage under the nodejs_als flag (wrangler.toml); workers-types does not declare it.
declare module "node:async_hooks" {
  export class AsyncLocalStorage<T> {
    run<R>(store: T, fn: () => R): R;
    getStore(): T | undefined;
  }
}
