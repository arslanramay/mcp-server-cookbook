import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        include: ['lessons/**/*.test.ts'],
        // Lesson 05 spawns a real stdio server, which takes a moment to start.
        testTimeout: 20_000
    }
});
