/**
 * A small in-process task queue.
 *
 * Document processing must not block the page request that starts it. This queue
 * is the seam: today it runs tasks one at a time after the response, inside the
 * same function instance. A real worker or queue can replace it later without a
 * change in the document service.
 *
 * Limits are honest: a serverless function can be stopped when the response is
 * sent, so a long document may need more than one run. Progress is stored in the
 * database, and the retry endpoint resumes the failed sections.
 */

export interface QueueTask<T = unknown> {
  name: string;
  run: () => Promise<T>;
}

export interface TaskRun {
  name: string;
  status: 'completed' | 'failed';
  errorMessage: string | null;
}

export interface TaskQueue {
  enqueue<T>(task: QueueTask<T>): void;
  /** Run every queued task in order. Never throws; a failure is recorded. */
  drain(): Promise<TaskRun[]>;
  size(): number;
  runs(): readonly TaskRun[];
}

export interface TaskQueueOptions {
  /** Called as soon as a task fails, for logging. */
  onError?: (task: QueueTask, error: unknown) => void;
}

export function createInProcessTaskQueue(options: TaskQueueOptions = {}): TaskQueue {
  const pending: QueueTask[] = [];
  const history: TaskRun[] = [];
  let draining: Promise<TaskRun[]> | null = null;

  async function runAll(): Promise<TaskRun[]> {
    const results: TaskRun[] = [];
    while (pending.length > 0) {
      const task = pending.shift();
      if (!task) break;
      try {
        await task.run();
        results.push({ name: task.name, status: 'completed', errorMessage: null });
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message.slice(0, 300) : 'The task failed.';
        results.push({ name: task.name, status: 'failed', errorMessage });
        options.onError?.(task, error);
      }
    }
    history.push(...results);
    return results;
  }

  return {
    enqueue(task) {
      pending.push(task);
    },
    drain() {
      draining ??= runAll().finally(() => {
        draining = null;
      });
      return draining;
    },
    size() {
      return pending.length;
    },
    runs() {
      return [...history];
    },
  };
}
