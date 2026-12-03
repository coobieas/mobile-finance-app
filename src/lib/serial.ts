/**
 * Runs async tasks one at a time, in the order they were queued. A failed task does not stop
 * the ones after it.
 */
export function createSerialQueue(): <T>(task: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve();
  return (task) => {
    const result = last.then(() => task());
    last = result.catch(() => undefined);
    return result;
  };
}
