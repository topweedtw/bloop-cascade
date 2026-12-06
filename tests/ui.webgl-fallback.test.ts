import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as T from 'three';
import { replaceCanvas } from '../src/ui/renderer';
import { lightScene } from '../src/ui/three/well';

const { rendererDispose, wellShouldThrow } = vi.hoisted(() => ({
  rendererDispose: vi.fn(),
  wellShouldThrow: { value: false },
}));

vi.mock('three', async importOriginal => {
  const actual = await importOriginal<typeof import('three')>();
  class FakeWebGLRenderer {
    outputColorSpace = actual.SRGBColorSpace;
    toneMapping = actual.NoToneMapping;
    toneMappingExposure = 1;
    shadowMap = { enabled: false, type: actual.BasicShadowMap };
    setPixelRatio(): void {}
    setSize(): void {}
    render(): void {}
    dispose(): void { rendererDispose(); }
  }
  return { ...actual, WebGLRenderer: FakeWebGLRenderer };
});

vi.mock('../src/ui/three/well', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/ui/three/well')>();
  return {
    ...actual,
    buildWell: (...args: Parameters<typeof actual.buildWell>) => {
      if (wellShouldThrow.value) throw new Error('simulated mid-init failure');
      return actual.buildWell(...args);
    },
  };
});

import { MaterialCache } from '../src/ui/three/materials';
import { NextTray } from '../src/ui/three/next-tray';

function installCanvasDomStub(): void {
  const fakeGradient = { addColorStop() {} };
  const fakeCtx = {
    fillStyle: '',
    createRadialGradient: () => fakeGradient,
    fillRect() {},
  };
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    writable: true,
    value: { devicePixelRatio: 1 },
  });
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    writable: true,
    value: {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => fakeCtx,
      }),
    },
  });
}

describe('WebGL fallback and lifecycle guards', () => {
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;
  const originalMatchMedia = globalThis.matchMedia;

  beforeEach(() => {
    rendererDispose.mockClear();
    wellShouldThrow.value = false;
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'window', { value: originalWindow, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'document', { value: originalDocument, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'matchMedia', { value: originalMatchMedia, configurable: true, writable: true });
  });

  it('replaceCanvas clones shallowly and replaces the DOM element in place', () => {
    const clone = {} as HTMLCanvasElement;
    const cloneNode = vi.fn(() => clone);
    const replaceWith = vi.fn();
    const original = { cloneNode, replaceWith } as unknown as HTMLCanvasElement;

    const fresh = replaceCanvas(original);
    expect(fresh).toBe(clone);
    expect(cloneNode).toHaveBeenCalledWith(false);
    expect(replaceWith).toHaveBeenCalledWith(clone);
  });

  it('lightScene handles missing matchMedia and selects 512px shadow map on coarse pointers', () => {
    Object.defineProperty(globalThis, 'matchMedia', { value: undefined, configurable: true, writable: true });
    const desktopLight = lightScene(new T.Scene(), true);
    expect(desktopLight.shadow.mapSize.x).toBe(1024);
    expect(desktopLight.shadow.mapSize.y).toBe(1024);

    Object.defineProperty(globalThis, 'matchMedia', {
      value: () => ({ matches: true }),
      configurable: true,
      writable: true,
    });
    const mobileLight = lightScene(new T.Scene(), true);
    expect(mobileLight.shadow.mapSize.x).toBe(512);
    expect(mobileLight.shadow.mapSize.y).toBe(512);
  });

  it('NextTray disposes the WebGLRenderer when a later constructor step throws', () => {
    installCanvasDomStub();
    wellShouldThrow.value = true;
    const sharedCache = new MaterialCache();
    const canvas = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    } as unknown as HTMLCanvasElement;

    expect(() => new NextTray(canvas, sharedCache, () => {})).toThrow('simulated mid-init failure');
    expect(rendererDispose).toHaveBeenCalledTimes(1);
    sharedCache.dispose();
  });
});
