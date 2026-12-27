// Timing helpers shared by the metadata and cover lookups (server and device).
//
// A lookup asks many independent catalogs. Its total time used to be the SUM of
// its stages, each as slow as its slowest provider. These helpers let stages
// overlap and let a lookup stop waiting for stragglers once it has an answer.

/** The task's value, or `fallback` if it fails or takes longer than `ms`. */
export function timeBox<T>(task: Promise<T>, fallback: T, ms: number): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    task.then(
      (value) => { clearTimeout(timer); resolve(value); },
      () => { clearTimeout(timer); resolve(fallback); },
    );
  });
}

/**
 * Waits for every task, but not forever for the last ones. After each task
 * settles, `graceFor` may return how many more milliseconds are worth waiting;
 * null means "not enough yet, keep waiting". The shortest deadline wins.
 * Unfinished or failed tasks come back as undefined, in the original order.
 */
export function settleUntilEnough<T>(
  tasks: Array<Promise<T>>,
  graceFor: (values: Array<T | undefined>) => number | null,
): Promise<Array<T | undefined>> {
  return new Promise((resolve) => {
    const values: Array<T | undefined> = tasks.map(() => undefined);
    let left = tasks.length;
    let done = false;
    let deadline = Infinity;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = () => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      resolve([...values]);
    };
    if (!left) { finish(); return; }
    const settled = () => {
      left -= 1;
      if (done) return;
      if (!left) { finish(); return; }
      const grace = graceFor(values);
      if (grace === null) return;
      const until = Date.now() + Math.max(0, grace);
      if (until >= deadline) return;
      deadline = until;
      if (timer) clearTimeout(timer);
      timer = setTimeout(finish, Math.max(0, grace));
    };
    tasks.forEach((task, index) => {
      task.then((value) => { values[index] = value; settled(); }, settled);
    });
  });
}

/**
 * Tries alternatives in order of preference and returns the first useful
 * answer. The next one starts as soon as the current one comes back empty, or
 * after `staggerMs` if it is just slow, so one slow source cannot stall the rest.
 */
export function firstUseful<T>(attempts: Array<() => Promise<T | null>>, staggerMs: number): Promise<T | null> {
  return new Promise((resolve) => {
    let next = 0;
    let running = 0;
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (value: T | null) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      resolve(value);
    };
    const start = () => {
      if (done) return;
      if (timer) clearTimeout(timer);
      if (next >= attempts.length) {
        if (!running) finish(null);
        return;
      }
      const attempt = attempts[next];
      next += 1;
      running += 1;
      const ended = (value: T | null) => {
        running -= 1;
        if (value) finish(value);
        else start();
      };
      attempt().then(ended, () => ended(null));
      if (next < attempts.length) timer = setTimeout(start, staggerMs);
    };
    start();
  });
}

/** Runs `start` early if `task` is still going after `ms`; resolves with the task. */
export async function hedge<T>(task: Promise<T>, ms: number, start: () => unknown): Promise<T> {
  const timer = setTimeout(start, ms);
  try {
    return await task;
  } finally {
    clearTimeout(timer);
  }
}

/** Wraps a starter so it runs once, however many callers want its result. */
export function once<T>(start: () => T): () => T {
  let started = false;
  let value: T;
  return () => {
    if (!started) {
      started = true;
      value = start();
    }
    return value;
  };
}
