// The engine tsconfig has no DOM/node libs; tests only need console.log.
declare const console: { log(...args: unknown[]): void };
