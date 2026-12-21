import { useEffect, useRef, useState } from 'react';
import type { CircuitState } from '@hopproof/core';
import type { TopologyMode } from './OverviewSection';

export type WorkspaceTabId =
  | 'overview'
  | 'policy'
  | 'audit'
  | 'chaos'
  | 'report'
  | 'inspector';

export interface WorkspaceTabDef {
  id: WorkspaceTabId;
  label: string;
  pageTitle: string;
}

export const WORKSPACE_TABS: readonly WorkspaceTabDef[] = [
  {
    id: 'overview',
    label: 'Overview',
    pageTitle: 'HopProof: BNB Chain Network Privacy & Routing Audit Console'
  },
  {
    id: 'policy',
    label: 'Policy',
    pageTitle: 'Policy Matrix | HopProof'
  },
  {
    id: 'audit',
    label: 'Audit',
    pageTitle: 'Routing Audit | HopProof'
  },
  {
    id: 'chaos',
    label: 'Chaos',
    pageTitle: 'Chaos Drills | HopProof'
  },
  {
    id: 'report',
    label: 'Report',
    pageTitle: 'Latency & Report | HopProof'
  },
  {
    id: 'inspector',
    label: 'Inspector',
    pageTitle: 'BNB Inspector | HopProof'
  }
];

interface HeaderBarProps {
  circuitState: CircuitState;
  topologyMode: TopologyMode;
  activeTab: WorkspaceTabId;
  onSelectTab: (tab: WorkspaceTabId) => void;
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

export function HeaderBar({
  circuitState,
  topologyMode,
  activeTab,
  onSelectTab
}: HeaderBarProps) {
  const [renderedScheme, setRenderedScheme] = useState<'light' | 'dark'>(() =>
    getRenderedScheme()
  );
  const tabRefs = useRef<Partial<Record<WorkspaceTabId, HTMLButtonElement | null>>>({});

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

  function handleTabKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (e.key === 'ArrowRight') {
      nextIndex = (index + 1) % WORKSPACE_TABS.length;
    } else if (e.key === 'ArrowLeft') {
      nextIndex = (index - 1 + WORKSPACE_TABS.length) % WORKSPACE_TABS.length;
    } else if (e.key === 'Home') {
      nextIndex = 0;
    } else if (e.key === 'End') {
      nextIndex = WORKSPACE_TABS.length - 1;
    }

    if (nextIndex !== null) {
      e.preventDefault();
      const nextTab = WORKSPACE_TABS[nextIndex];
      onSelectTab(nextTab.id);
      tabRefs.current[nextTab.id]?.focus();
    }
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

  const themeActionLabel =
    renderedScheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <div className="brand-group">
          <a
            href="#overview"
            className="brand-wordmark"
            onClick={(e) => {
              e.preventDefault();
              onSelectTab('overview');
            }}
          >
            HopProof
          </a>
          <span className="brand-scope">BNB Privacy Console</span>
        </div>

        <nav className="topnav-landmark" aria-label="Workspace views">
          <div className="topnav" role="tablist" aria-label="Workspace sections">
            {WORKSPACE_TABS.map((tab, index) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[tab.id] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`tab-${tab.id}`}
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  className="topnav-tab"
                  onClick={() => onSelectTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, index)}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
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
            className="theme-icon-btn"
            onClick={toggleColorScheme}
            aria-label={themeActionLabel}
            title={themeActionLabel}
            data-testid="theme-toggle-btn"
          >
            {renderedScheme === 'dark' ? (
              <svg
                className="theme-icon"
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2" />
                <path d="M12 20v2" />
                <path d="m4.93 4.93 1.41 1.41" />
                <path d="m17.66 17.66 1.41 1.41" />
                <path d="M2 12h2" />
                <path d="M20 12h2" />
                <path d="m6.34 17.66-1.41 1.41" />
                <path d="m19.07 4.93-1.41 1.41" />
              </svg>
            ) : (
              <svg
                className="theme-icon"
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
