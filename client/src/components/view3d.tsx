// Shared by both modes: whether to show the 3D room or the flat table, and a guard for 3D crashes.
import { Component, useState, type ReactNode } from 'react';

/** Does this device have WebGL at all? */
export const hasWebGL = (() => {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
})();
const VIEW_KEY = 'draw-a-lie:view';

export function useView() {
  const [view, setView] = useState<'3d' | '2d'>(() => {
    try {
      const saved = localStorage.getItem(VIEW_KEY);
      if (saved === '2d' || saved === '3d') return hasWebGL ? saved : '2d';
    } catch {
      /* storage unavailable */
    }
    return hasWebGL ? '3d' : '2d';
  });
  const choose = (v: '3d' | '2d') => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* storage unavailable */
    }
  };
  return { view, choose };
}

export function ViewToggle({ view, choose }: { view: '3d' | '2d'; choose: (v: '3d' | '2d') => void }) {
  if (!hasWebGL) return null;
  return (
    <button className="view-toggle" onClick={() => choose(view === '3d' ? '2d' : '3d')} aria-label={view === '3d' ? 'Switch to the flat table' : 'Switch to the 3D table'}>
      {view === '3d' ? '2D' : '3D'}
    </button>
  );
}

/** If the 3D scene crashes on some device, fall back to the flat table instead of a blank screen. */
export class Fallback extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
