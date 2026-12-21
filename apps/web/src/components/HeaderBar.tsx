import { useEffect, useState } from 'react';
import type { CircuitState } from '@hopproof/core';
import type { TopologyMode } from './TopologySection';

interface HeaderBarProps {
  circuitState: CircuitState;
  topologyMode: TopologyMode;
}

function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function getRenderedScheme(): 'light' | 'dark' {
  try {
    const stored = localStorage.getItem('color-scheme');
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    // Ignore storage restriction
  }
  return getSystemPrefersDark() ? 'dark' : 'light';
}

export function HeaderBar({ circuitState, topologyMode }: HeaderBarProps) {
  const [renderedScheme, setRenderedScheme] = useState<'light' | 'dark'>(() =>
    getRenderedScheme()
  );

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'color-scheme') {
        const meta = document.querySelector<HTMLMetaElement>(
          'meta[name="color-scheme"]'
        );
        const val =
          e.newValue === 'light' || e.newValue === 'dark'
            ? e.newValue
            : 'light dark';
        if (meta) meta.content = val;
        setRenderedScheme(getRenderedScheme());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  function toggleColorScheme() {
    const systemScheme = getSystemPrefersDark() ? 'dark' : 'light';
    const target: 'light' | 'dark' = renderedScheme === 'dark' ? 'light' : 'dark';
    const meta = document.querySelector<HTMLMetaElement>(
      'meta[name="color-scheme"]'
    );

    if (target === systemScheme) {
      try {
        localStorage.removeItem('color-scheme');
      } catch {
        // Ignore storage error
      }
      if (meta) meta.content = 'light dark';
    } else {
      try {
        localStorage.setItem('color-scheme', target);
      } catch {
        // Ignore storage error
      }
      if (meta) meta.content = target;
    }
    setRenderedScheme(target);
  }

  const isLiveBrowserTunnel = topologyMode === 'live_connected';
  const isSnapshotMode = topologyMode === 'snapshot_verified';

  const circuitClass =
    circuitState === 'CIRCUIT_OPEN_FAIL_CLOSED'
      ? 'open'
      : circuitState === 'DEGRADED_RETRYING'
        ? 'degraded'
        : isLiveBrowserTunnel
          ? 'healthy'
          : isSnapshotMode
            ? 'snapshot'
            : 'degraded';

  const badgeLabel =
    circuitState !== 'MIXNET_HEALTHY'
      ? circuitState
      : isLiveBrowserTunnel
        ? 'MIXNET_HEALTHY'
        : isSnapshotMode
          ? 'GUARD_READY · SNAPSHOT'
          : 'GUARD_READY · STANDBY';

  const badgeTitle =
    circuitState !== 'MIXNET_HEALTHY'
      ? `Fail-Closed Guard circuit breaker state: ${circuitState}`
      : isLiveBrowserTunnel
        ? 'Live browser Nym Mixnet tunnel is connected and healthy'
        : isSnapshotMode
          ? 'Fail-Closed Guard ready; displaying SHA-256 verified CLI snapshot (browser Nym tunnel not connected yet)'
          : 'Fail-Closed Guard ready in fail-closed standby; browser Nym tunnel is not connected';

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <div className="brand-group">
          <a href="#top" className="brand-wordmark">
            HopProof
          </a>
          <span className="brand-scope">BNB Network Privacy Console</span>
        </div>

        <nav className="topnav" aria-label="Workspace sections">
          <a href="#topology">Topology &amp; Policy</a>
          <a href="#audit">Routing Audit</a>
          <a href="#chaos">Chaos Drills</a>
          <a href="#report">Latency &amp; Report</a>
          <a href="#inspector">BNB Inspector</a>
        </nav>

        <div className="topbar-controls">
          <span
            className={`circuit-readout ${circuitClass}`}
            title={badgeTitle}
            data-testid="header-status-badge"
          >
            {badgeLabel}
          </span>
          <button
            type="button"
            className="theme-btn"
            onClick={toggleColorScheme}
            aria-label={`Switch to ${renderedScheme === 'dark' ? 'light' : 'dark'} theme`}
          >
            {renderedScheme === 'dark' ? 'Light theme' : 'Dark theme'}
          </button>
        </div>
      </div>
    </header>
  );
}
