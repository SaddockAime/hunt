import { AsyncLocalStorage } from "node:async_hooks";

// Tests run as the account resetDatabase() makes, unless they say otherwise
// with runAs(). This puts that default in place of the app's own store
// (src/lib/current-user.ts), before anything imports it.
class TestScope extends AsyncLocalStorage<string> {
  override getStore(): string {
    return super.getStore() ?? "owner";
  }
}

(globalThis as { scope?: AsyncLocalStorage<string> }).scope = new TestScope();
