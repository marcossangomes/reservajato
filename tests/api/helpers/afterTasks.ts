/**
 * Stand-in for `after()` from next/server in API integration tests (wired in integration.test.ts).
 *
 * By default it throws, exactly like the real `after()` outside a Next.js request scope, so code
 * that schedules post-response work (outbox dispatch, owner alerts) behaves as before and the
 * cron endpoints stay the only way to send. A suite that wants to observe that work calls
 * captureAfterTasks(): tasks are queued instead and only run when the test calls runAll(), which
 * proves the route answered without waiting for them.
 */
type AfterTask = (() => unknown) | Promise<unknown>;

let queue: AfterTask[] | null = null;

export function testAfter(task: AfterTask): void {
  if (!queue) throw new Error("`after` was called outside a request scope");
  queue.push(task);
}

export interface CapturedAfterTasks {
  /** Number of tasks queued so far and not yet run. */
  pending(): number;
  /** Runs (and removes) every queued task, in order. Rejections propagate to the test. */
  runAll(): Promise<void>;
}

export function captureAfterTasks(): CapturedAfterTasks {
  queue = [];
  return {
    pending: () => queue?.length ?? 0,
    async runAll() {
      while (queue && queue.length > 0) {
        const task = queue.shift() as AfterTask;
        await (typeof task === "function" ? task() : task);
      }
    },
  };
}

/** Back to the default (throwing) behavior; call it in afterEach. */
export function stopCapturingAfterTasks(): void {
  queue = null;
}
