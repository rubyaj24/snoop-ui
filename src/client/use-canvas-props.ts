import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { RefObject } from 'preact';
import { isCanvasPropsMessage, parseCanvasEvent } from '@snoopui/core/runtime/canvas-protocol.js';
import {
  appendCall,
  boundCallArgs,
  deliverableOverrides,
  overrideCount,
  propsMessage,
  withOverride,
  withOverrides,
  withoutOverride,
  type CallEntry,
  type Overrides,
  type RejectedOverrides,
  type OverridesByComponent,
} from './prop-controls-model.js';

export interface CanvasPropsApi {
  /** Overrides of the selected component. */
  overrides: Overrides;
  count: number;
  /** Overrides the canvas did not receive, by prop name, with the reason. */
  rejected: RejectedOverrides;
  calls: readonly CallEntry[];
  setOverride(name: string, value: unknown): void;
  resetOverride(name: string): void;
  resetAll(): void;
  /** Replaces every override of the selected component (applying a scenario). */
  replaceAll(next: Overrides): void;
  clearCalls(): void;
}

/**
 * Prop overrides for the selected component, kept in memory only, and their
 * delivery to the isolated canvas frame. The canvas announces `props-ready`
 * after each load; the dashboard answers with the full override set, and again
 * whenever it changes. Calls to function props come back as `call` events.
 */
export function useCanvasProps(
  iframeRef: RefObject<HTMLIFrameElement | null>,
  active: boolean,
  componentId: string | null,
): CanvasPropsApi {
  const [all, setAll] = useState<OverridesByComponent>({});
  const [calls, setCalls] = useState<Record<string, readonly CallEntry[]>>({});
  const latest = useRef({ all, componentId, active });
  latest.current = { all, componentId, active };

  const post = useCallback(() => {
    const { all: current, componentId: id, active: isActive } = latest.current;
    const frame = iframeRef.current;
    if (!isActive || !id || !frame?.contentWindow) return;
    try {
      const origin = new URL(frame.src, window.location.href).origin;
      const message = propsMessage(id, deliverableOverrides(id, current[id]).props);
      if (isCanvasPropsMessage(message)) frame.contentWindow.postMessage(message, origin);
    } catch {
      // The frame is navigating; the canvas asks again once it loads.
    }
  }, [iframeRef]);

  useEffect(() => {
    post();
  }, [all, componentId, active, post]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const message = parseCanvasEvent(event.data);
      if (!message || message.component !== latest.current.componentId) return;
      if (message.type === 'props-ready') {
        post();
      } else if (message.type === 'call') {
        const entry: CallEntry = { prop: message.prop, args: boundCallArgs(message.args) };
        setCalls((current) => appendCall(current, message.component, entry));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [iframeRef, post]);

  const id = componentId ?? '';
  const overrides = all[id] ?? EMPTY;
  return {
    overrides,
    count: overrideCount(overrides),
    rejected: deliverableOverrides(id, overrides).rejected,
    calls: calls[id] ?? NO_CALLS,
    setOverride: (name, value) => setAll((current) => withOverride(current, id, name, value)),
    resetOverride: (name) => setAll((current) => withoutOverride(current, id, name)),
    resetAll: () => setAll((current) => withOverrides(current, id, {})),
    replaceAll: (next) => setAll((current) => withOverrides(current, id, next)),
    clearCalls: () => setCalls((current) => ({ ...current, [id]: [] })),
  };
}

const EMPTY: Overrides = {};
const NO_CALLS: readonly CallEntry[] = [];
