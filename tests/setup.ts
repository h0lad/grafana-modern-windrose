import '@testing-library/jest-dom';
import 'jest-canvas-mock';
import 'intersection-observer';
import { setImmediate, clearImmediate } from 'timers';
import { TextEncoder, TextDecoder } from 'util';
import { MessageChannel, MessagePort } from 'worker_threads';

Object.assign(global, { TextDecoder, TextEncoder, MessageChannel, MessagePort, setImmediate, clearImmediate });

Object.defineProperty(global, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    dispatchEvent: jest.fn(),
  }),
});
