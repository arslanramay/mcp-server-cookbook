/** Rate limiting and secret-safe logging for the notes server. */

const SENSITIVE_KEYS = /(token|secret|password|passwd|api[_-]?key|authorization|cookie)/i;
// Values that look like credentials even under an innocent key name.
const SENSITIVE_VALUES = /(bearer\s+\S+|sk-[A-Za-z0-9_-]{8,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/gi;
const MAX_LOGGED_VALUE = 80;

/** Returns a copy that is safe to log: secret-like keys and values are masked, long strings cut. */
export function redact(value: unknown, key = ''): unknown {
    if (SENSITIVE_KEYS.test(key)) return '[REDACTED]';
    if (Array.isArray(value)) return value.map(v => redact(v, key));
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redact(v, k)]));
    }
    if (typeof value === 'string') {
        const masked = value.replace(SENSITIVE_VALUES, '[REDACTED]');
        return masked.length <= MAX_LOGGED_VALUE ? masked : `${masked.slice(0, MAX_LOGGED_VALUE)}...`;
    }
    return value;
}

export type LogSink = (line: string) => void;

// stderr, never stdout: on stdio, stdout is the protocol channel.
export const stderrSink: LogSink = line => process.stderr.write(line + '\n');

export function createLogger(sink: LogSink = stderrSink) {
    const write = (level: string, msg: string, fields: Record<string, unknown>) =>
        sink(JSON.stringify({ level, logger: 'notes', msg, ...fields }));
    return {
        info: (msg: string, fields: Record<string, unknown> = {}) => write('INFO', msg, fields),
        warn: (msg: string, fields: Record<string, unknown> = {}) => write('WARNING', msg, fields),
        error: (msg: string, fields: Record<string, unknown> = {}) => write('ERROR', msg, fields)
    };
}
export type Logger = ReturnType<typeof createLogger>;

/**
 * Sliding-window limit per caller, in process memory.
 *
 * Good for one process. Several replicas each keep their own window, so put a
 * shared store (Redis) or your gateway's limiter in front when you scale out.
 */
export class RateLimiter {
    private readonly calls = new Map<string, number[]>();

    constructor(
        readonly maxCalls: number,
        readonly perMs = 60_000,
        private readonly clock: () => number = () => performance.now()
    ) {}

    /** Records a call. Returns undefined if allowed, or the milliseconds to wait if not. */
    check(caller: string): number | undefined {
        const now = this.clock();
        const window = (this.calls.get(caller) ?? []).filter(t => now - t < this.perMs);
        this.calls.set(caller, window);
        const oldest = window[0];
        if (window.length >= this.maxCalls && oldest !== undefined) return this.perMs - (now - oldest);
        window.push(now);
        return undefined;
    }
}
