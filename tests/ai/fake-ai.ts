/**
 * Fake Summarizer global for the local provider tests: records the options of every availability()
 * and create() call, and answers what the test decides. Not a test file itself.
 */
import { vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

type PermissionMethod = 'contains' | 'getAll' | 'request';

/**
 * Spy on a method of fakeBrowser.permissions with loose types: the fake declares the callback
 * overloads, and `data_collection` exists in no type definition yet.
 */
export function spyPermission(name: PermissionMethod) {
  const permissions = fakeBrowser.permissions as unknown as Record<
    PermissionMethod,
    (...args: unknown[]) => Promise<unknown>
  >;
  return vi.spyOn(permissions, name);
}

export interface FakeSummarizer {
  availability: ReturnType<typeof vi.fn<(options: SummarizerCreateCoreOptions) => Promise<Availability>>>;
  create: ReturnType<typeof vi.fn<(options: SummarizerCreateOptions) => Promise<Summarizer>>>;
  /** Download progress events sent to the monitor of the last create() call. */
  progress: (loaded: number) => void;
}

export function stubSummarizer(
  decide: (options: SummarizerCreateCoreOptions) => Availability,
  answer = '- Financial entities shall report incidents.',
): FakeSummarizer {
  const monitors: EventTarget[] = [];
  const session = {
    inputQuota: 9216,
    summarize: vi.fn(() => Promise.resolve(answer)),
    destroy: vi.fn(),
  };
  const fake: FakeSummarizer = {
    availability: vi.fn((options: SummarizerCreateCoreOptions) => Promise.resolve(decide(options))),
    create: vi.fn((options: SummarizerCreateOptions) => {
      if (options.monitor) {
        const target = new EventTarget();
        monitors.push(target);
        options.monitor(target as CreateMonitor);
      }
      return Promise.resolve(session as unknown as Summarizer);
    }),
    progress: (loaded) => {
      const event = Object.assign(new Event('downloadprogress'), { loaded, total: 1 });
      monitors.at(-1)?.dispatchEvent(event);
    },
  };
  vi.stubGlobal('Summarizer', { availability: fake.availability, create: fake.create });
  return fake;
}
