import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Globe,
  Moon,
  PanelLeft,
  Plus,
  Radio,
  RotateCw,
  Server,
  Sun,
  X,
} from 'lucide-react';
import { ClientMetrics, DEFAULT_GATEWAY_URL } from '../sxp/client';

export interface BrowserTabSummary {
  id: string;
  title: string;
  uri: string;
  space: 'ui' | 'namespace' | 'cap' | 'swarm';
}

interface QuickDestination {
  title: string;
  uri: string;
  scheme: 'xp' | 'live' | 'hash' | 'cap';
}

interface Props {
  currentUri: string;
  metrics: ClientMetrics;
  sampleHashUri: string;
  sampleCapUri: string;
  theme: 'dark' | 'light';
  sidebarOpen: boolean;
  wireOpen: boolean;
  wireCount: number;
  canGoBack: boolean;
  canGoForward: boolean;
  isBookmarked: boolean;
  tabs: BrowserTabSummary[];
  activeTabId: string;
  discoveredPeers?: string[];
  onSelectTab: (tabId: string) => void;
  onNewTab: () => void;
  onCloseTab: (tabId: string) => void;
  onOpenCommandPalette: () => void;
  onToggleBookmark: () => void;
  onToggleSidebar: () => void;
  onToggleTheme: () => void;
  onToggleWire: () => void;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onNavigate: (uri: string) => void;
  onConnectGateway: (url: string) => void;
  onUseLoopback: () => void;
}

function detectScheme(uri: string): 'xp' | 'live' | 'hash' | 'cap' {
  if (uri.startsWith('live://')) return 'live';
  if (uri.startsWith('hash://')) return 'hash';
  if (uri.startsWith('cap://')) return 'cap';
  return 'xp';
}

function tabSchemeDotColor(space: BrowserTabSummary['space']): string {
  switch (space) {
    case 'namespace':
      return 'var(--accent-green)';
    case 'cap':
      return 'var(--accent-violet)';
    case 'swarm':
      return 'var(--accent-amber)';
    default:
      return 'var(--accent-blue)';
  }
}

export const TopNavBar: React.FC<Props> = ({
  currentUri,
  metrics,
  sampleHashUri,
  sampleCapUri,
  theme,
  sidebarOpen,
  wireOpen,
  wireCount,
  canGoBack,
  canGoForward,
  isBookmarked,
  tabs,
  activeTabId,
  discoveredPeers = [],
  onSelectTab,
  onNewTab,
  onCloseTab,
  onOpenCommandPalette,
  onToggleBookmark,
  onToggleSidebar,
  onToggleTheme,
  onToggleWire,
  onBack,
  onForward,
  onReload,
  onNavigate,
  onConnectGateway,
  onUseLoopback,
}) => {
  const [inputValue, setInputValue] = useState(currentUri);
  const [focused, setFocused] = useState(false);
  const [gatewayOpen, setGatewayOpen] = useState(false);
  const [customGatewayUrl, setCustomGatewayUrl] = useState(metrics.gatewayUrl);
  const [gatewayError, setGatewayError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const gatewayWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setInputValue(currentUri);
  }, [currentUri]);

  useEffect(() => {
    if (gatewayOpen) {
      setCustomGatewayUrl(metrics.gatewayUrl);
      setGatewayError(null);
    }
  }, [gatewayOpen, metrics.gatewayUrl]);

  // Global ⌘L / Ctrl+L shortcut to focus Omni-Address Pill (⌘K opens Spotlight Palette)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Close suggestions when clicking outside
  useEffect(() => {
    if (!focused) return;
    const onClickOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setFocused(false);
      }
    };
    window.addEventListener('mousedown', onClickOutside);
    return () => window.removeEventListener('mousedown', onClickOutside);
  }, [focused]);

  // Close Gateway Quick-Switcher popover on outside click or Escape
  useEffect(() => {
    if (!gatewayOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (gatewayWrapRef.current && !gatewayWrapRef.current.contains(e.target as Node)) {
        setGatewayOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setGatewayOpen(false);
      }
    };
    window.addEventListener('mousedown', onClickOutside);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onClickOutside);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [gatewayOpen]);

  const scheme = detectScheme(inputValue);

  const extraPeerDests: QuickDestination[] = discoveredPeers
    .filter((p) => !['local', 'beau-5090', 'zimacube'].includes(p.toLowerCase()))
    .map((p) => ({
      title: `${p} (Live Peer)`,
      uri: `xp://${p}`,
      scheme: 'xp' as const,
    }));

  const destinations: QuickDestination[] = [
    { title: 'Local Control Plane', uri: 'xp://local', scheme: 'xp' },
    { title: 'Beau-5090 Compute', uri: 'xp://beau-5090', scheme: 'xp' },
    { title: 'ZimaCube Vault', uri: 'xp://zimacube', scheme: 'xp' },
    ...extraPeerDests,
    { title: 'Xirtus Metaspace', uri: 'xp://local/metaspace/xirtus', scheme: 'xp' },
    { title: 'P2P Drive', uri: 'xp://local/drive', scheme: 'xp' },
    { title: 'Collaborative Manifesto', uri: 'xp://local/docs/manifesto', scheme: 'xp' },
    { title: 'Spread Eagle Sheet', uri: 'xp://local/sheets/nicholas-estate-strategies', scheme: 'xp' },
    { title: 'Assuit Local-HTML Doc', uri: 'xp://local/docs/assuit', scheme: 'xp' },
    { title: 'Live Telemetry Stream', uri: 'live://local/telemetry/summary', scheme: 'live' },
    { title: 'Pinned BLAKE3 Blob', uri: sampleHashUri, scheme: 'hash' },
    { title: 'Active Capability Token', uri: sampleCapUri, scheme: 'cap' },
  ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const next = inputValue.trim();
    if (next) {
      onNavigate(next);
      setFocused(false);
      inputRef.current?.blur();
    }
  };

  const handleCustomGatewaySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customGatewayUrl.trim();
    if (!/^wss?:\/\/\S+$/i.test(trimmed)) {
      setGatewayError('Enter a valid ws:// or wss:// SXP9 gateway URL');
      return;
    }
    setGatewayError(null);
    onConnectGateway(trimmed);
    setGatewayOpen(false);
  };

  const modeLabel =
    metrics.mode === 'gateway'
      ? 'Live'
      : metrics.mode === 'connecting'
        ? 'Connecting'
        : 'Loopback';

  const isLocalGatewayActive =
    metrics.mode === 'gateway' && metrics.gatewayUrl === DEFAULT_GATEWAY_URL;
  const isLoopbackActive = metrics.mode === 'loopback';

  const canCloseTabs = tabs.length > 1;

  return (
    <div className="top-chrome-stack">
      <header className="top-chrome">
        {/* Left: Traffic-light-inspired spacing + Sidebar & History controls */}
        <div className="chrome-left">
          <div className="traffic-spacer" aria-hidden="true">
            <span className="traffic-dot close" />
            <span className="traffic-dot min" />
            <span className="traffic-dot max" />
          </div>

          <div className="kintsugi-brand" title="Kintsugi — XP Mesh Browser">
            <span className="kintsugi-dot" />
            <span className="kintsugi-wordmark">Kintsugi</span>
          </div>

          <span className="chrome-divider" />

          <button
            type="button"
            className="icon-btn"
            onClick={onToggleSidebar}
            title={sidebarOpen ? 'Hide Sidebar (⌘\\)' : 'Show Sidebar (⌘\\)'}
            style={{
              color: sidebarOpen ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            <PanelLeft size={16} />
          </button>

          <span className="chrome-divider" />

          <button
            type="button"
            className="icon-btn"
            onClick={onBack}
            disabled={!canGoBack}
            title="Back"
          >
            <ChevronLeft size={17} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onForward}
            disabled={!canGoForward}
            title="Forward"
          >
            <ChevronRight size={17} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onReload}
            title="Reload current view"
          >
            <RotateCw size={14} />
          </button>
        </div>

        {/* Center: Liquid Glass Omni-Address Pill */}
        <div className="omni-wrap" ref={wrapRef}>
          <form className="omni-pill" onSubmit={handleSubmit}>
            <span className={`scheme-capsule scheme-${scheme}`}>{scheme}://</span>
            <input
              ref={inputRef}
              className="omni-input"
              value={inputValue}
              onFocus={() => setFocused(true)}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setInputValue(currentUri);
                  setFocused(false);
                  inputRef.current?.blur();
                }
              }}
              placeholder="xp://local, live://, hash://blake3:, cap://"
              spellCheck={false}
              aria-label="Kintsugi Address Bar"
            />
            <button
              type="button"
              className={`omni-bookmark-btn ${isBookmarked ? 'bookmarked' : ''}`}
              onClick={onToggleBookmark}
              title={isBookmarked ? 'Remove Bookmark' : 'Bookmark Current URI'}
              aria-label={isBookmarked ? 'Remove Bookmark' : 'Bookmark Current URI'}
              aria-pressed={isBookmarked}
            >
              {isBookmarked ? '★' : '☆'}
            </button>
            {!focused && (
              <button
                type="button"
                className="kbd-hint kbd-hint-btn"
                onClick={onOpenCommandPalette}
                title="Open Spotlight Command Palette (⌘K)"
              >
                ⌘K
              </button>
            )}
          </form>

          {focused && (
            <div className="omni-popover" role="listbox">
              <div className="omni-popover-label">Quick Destinations</div>
              {destinations.map((dest) => (
                <button
                  key={`${dest.title}-${dest.uri}`}
                  type="button"
                  className="omni-suggestion"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onNavigate(dest.uri);
                    setFocused(false);
                    inputRef.current?.blur();
                  }}
                >
                  <div className="omni-suggestion-left">
                    <span className={`scheme-capsule scheme-${dest.scheme}`} style={{ height: 22, fontSize: 10.5 }}>
                      {dest.scheme}://
                    </span>
                    <span className="omni-suggestion-title">{dest.title}</span>
                  </div>
                  <span className="omni-suggestion-uri">
                    {dest.uri.length > 42 ? `${dest.uri.slice(0, 40)}…` : dest.uri}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: Connection Status, Theme Toggle, Wire Inspector Sheet */}
        <div className="chrome-right">
          <div className="gateway-wrap" ref={gatewayWrapRef}>
            <button
              type="button"
              className={`status-pill ${gatewayOpen ? 'active' : ''}`}
              onClick={() => setGatewayOpen((open) => !open)}
              aria-haspopup="dialog"
              aria-expanded={gatewayOpen}
              title={`Gateway: ${metrics.gatewayUrl} · Switch SXP9 transport`}
            >
              <span className={`live-dot ${metrics.mode}`} />
              <span>{modeLabel}</span>
              <ChevronDown
                size={12}
                style={{
                  opacity: 0.65,
                  transform: gatewayOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                  transition: 'transform 0.18s var(--spring)',
                }}
              />
            </button>

            {gatewayOpen && (
              <div
                className="gateway-popover"
                role="dialog"
                aria-label="SXP9 Gateway Quick-Switcher"
              >
                <div className="gateway-popover-header">
                  <span className="gateway-popover-title">SXP9 Gateway</span>
                  <span className="gateway-status-badge">
                    <span className={`live-dot ${metrics.mode}`} />
                    <span>{modeLabel}</span>
                  </span>
                </div>

                <div className="gateway-options">
                  <button
                    type="button"
                    className={`gateway-option ${isLocalGatewayActive ? 'active' : ''}`}
                    onClick={() => {
                      onConnectGateway(DEFAULT_GATEWAY_URL);
                      setGatewayOpen(false);
                    }}
                  >
                    <span className="gateway-option-icon local">
                      <Server size={14} />
                    </span>
                    <span className="gateway-option-copy">
                      <span className="gateway-option-title">Local X9 Daemon</span>
                      <span className="gateway-option-sub mono">{DEFAULT_GATEWAY_URL}</span>
                    </span>
                    {isLocalGatewayActive && (
                      <Check size={14} className="gateway-option-check" />
                    )}
                  </button>

                  <button
                    type="button"
                    className={`gateway-option ${isLoopbackActive ? 'active' : ''}`}
                    onClick={() => {
                      onUseLoopback();
                      setGatewayOpen(false);
                    }}
                  >
                    <span className="gateway-option-icon loopback">
                      <Cpu size={14} />
                    </span>
                    <span className="gateway-option-copy">
                      <span className="gateway-option-title">Offline Loopback Simulator</span>
                      <span className="gateway-option-sub">Built-in binary SXP9 engine</span>
                    </span>
                    {isLoopbackActive && (
                      <Check size={14} className="gateway-option-check" />
                    )}
                  </button>
                </div>

                <div className="gateway-divider" />

                <form className="gateway-custom-form" onSubmit={handleCustomGatewaySubmit}>
                  <label className="gateway-custom-label" htmlFor="kintsugi-gateway-url">
                    <Globe size={11} />
                    <span>Custom Remote Gateway</span>
                  </label>
                  <div className="gateway-input-row">
                    <input
                      id="kintsugi-gateway-url"
                      type="text"
                      className="gateway-input mono"
                      value={customGatewayUrl}
                      onChange={(e) => {
                        setCustomGatewayUrl(e.target.value);
                        if (gatewayError) setGatewayError(null);
                      }}
                      placeholder="ws://<host>:7979/sxp or wss://..."
                      spellCheck={false}
                      autoComplete="off"
                    />
                    <button type="submit" className="gateway-connect-btn">
                      Connect
                    </button>
                  </div>
                  {gatewayError && <div className="gateway-error">{gatewayError}</div>}
                </form>
              </div>
            )}
          </div>

          <button
            type="button"
            className="icon-btn"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Switch to Frosted Light' : 'Switch to Logic Noir Dark'}
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          <button
            type="button"
            className={`status-pill ${wireOpen ? 'active' : ''}`}
            onClick={onToggleWire}
            title="Toggle SXP9 Binary Wire Inspector"
          >
            <Radio size={13} />
            <span>Inspector</span>
            {wireCount > 0 && (
              <span className="tabular" style={{ opacity: 0.65, fontSize: 11 }}>
                {wireCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Serene Liquid Glass Tab Strip (Safari / Arc-inspired) */}
      <div className="tab-strip" role="tablist" aria-label="Browser Tabs">
        <div className="tab-strip-scroll">
          {tabs.map((tab) => {
            const isActive = tab.id === activeTabId;
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                tabIndex={0}
                className={`tab-pill ${isActive ? 'active' : ''}`}
                title={`${tab.title} — ${tab.uri}`}
                onClick={() => onSelectTab(tab.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectTab(tab.id);
                  }
                }}
              >
                <span
                  className="tab-pill-dot"
                  style={{
                    background: isActive ? 'var(--accent-gold)' : tabSchemeDotColor(tab.space),
                    boxShadow: isActive ? '0 0 7px var(--accent-gold-glow)' : 'none',
                  }}
                />
                <span className="tab-pill-title">{tab.title}</span>
                {canCloseTabs && (
                  <button
                    type="button"
                    className="tab-pill-close"
                    aria-label={`Close ${tab.title}`}
                    title="Close Tab (⌘W)"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseTab(tab.id);
                    }}
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          className="tab-new-btn"
          onClick={onNewTab}
          title="New Tab (⌘T)"
          aria-label="New Tab"
        >
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
};
