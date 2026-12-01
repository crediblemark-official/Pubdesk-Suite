import React, { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';

export type PubAppId = 'admin' | 'ops' | 'billing' | 'files';

export interface AppSwitcherProps {
  currentApp: PubAppId;
  collapsed: boolean;
}

interface AppMeta {
  id: PubAppId;
  label: string;
  fullName: string;
  icon: string;
}

const PUB_APPS: AppMeta[] = [
  { id: 'admin', label: 'Admin', fullName: 'PubAdmin', icon: '👑' },
  { id: 'ops', label: 'Ops', fullName: 'PubOps', icon: '💼' },
  { id: 'billing', label: 'Billing', fullName: 'PubBilling', icon: '💰' },
  { id: 'files', label: 'Files', fullName: 'PubFiles', icon: '📁' },
];

export const AppSwitcher: React.FC<AppSwitcherProps> = ({ currentApp, collapsed }) => {
  const [runningApps, setRunningApps] = useState<string[]>([currentApp]);
  const [switchingApp, setSwitchingApp] = useState<PubAppId | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshRunningApps = useCallback(async () => {
    try {
      const running = await invoke<string[]>('get_running_apps');
      if (Array.isArray(running)) {
        setRunningApps(running.includes(currentApp) ? running : [currentApp, ...running]);
      }
    } catch {
      // Ignore errors when running outside Tauri runtime
    }
  }, [currentApp]);

  useEffect(() => {
    refreshRunningApps();

    const onWindowFocus = () => {
      refreshRunningApps();
    };

    window.addEventListener('focus', onWindowFocus);
    const intervalId = setInterval(refreshRunningApps, 5000);

    return () => {
      window.removeEventListener('focus', onWindowFocus);
      clearInterval(intervalId);
      if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    };
  }, [refreshRunningApps]);

  const showError = (message: string) => {
    setErrorMsg(message);
    if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
    errorTimerRef.current = setTimeout(() => {
      setErrorMsg(null);
    }, 4000);
  };

  const handleSwitchApp = async (targetId: PubAppId) => {
    if (targetId === currentApp || switchingApp === targetId) return;

    setSwitchingApp(targetId);
    setErrorMsg(null);
    try {
      await invoke<string>('switch_to_app', { appId: targetId });
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = setTimeout(() => {
        refreshRunningApps();
      }, 600);
    } catch (err) {
      const msg = typeof err === 'string' ? err : err instanceof Error ? err.message : 'Gagal membuka aplikasi';
      showError(msg);
    } finally {
      setSwitchingApp(null);
    }
  };

  const getTooltip = (app: AppMeta, isCurrent: boolean, isRunning: boolean): string => {
    if (isCurrent) return `${app.fullName} — Sedang dibuka`;
    if (isRunning) return `${app.fullName} — Aktif (klik untuk fokus)`;
    return `${app.fullName} — Klik untuk buka`;
  };

  return (
    <div style={{ padding: '8px', borderTop: '1px solid var(--border)', flexShrink: 0 }}>
      {!collapsed && (
        <div
          style={{
            padding: '2px 4px 6px 4px',
            fontSize: '9px',
            fontWeight: 700,
            color: 'var(--text-secondary)',
            letterSpacing: '1px',
            textTransform: 'uppercase',
          }}
        >
          PUBDESK SUITE
        </div>
      )}

      <div
        style={
          collapsed
            ? { display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'center' }
            : { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '4px' }
        }
      >
        {PUB_APPS.map((app) => {
          const isCurrent = app.id === currentApp;
          const isRunning = isCurrent || runningApps.includes(app.id);
          const isBusy = switchingApp === app.id;
          const tooltip = getTooltip(app, isCurrent, isRunning);

          return (
            <button
              key={app.id}
              type="button"
              title={tooltip}
              disabled={isBusy}
              onClick={() => handleSwitchApp(app.id)}
              style={{
                position: 'relative',
                width: '100%',
                padding: collapsed ? '7px' : '6px 8px',
                borderRadius: '6px',
                border: isCurrent ? '1px solid var(--accent)' : '1px solid var(--border)',
                background: isCurrent ? 'var(--bg-card)' : 'transparent',
                color: isCurrent ? 'var(--text-primary)' : 'var(--text-secondary)',
                cursor: isCurrent ? 'default' : isBusy ? 'wait' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: collapsed ? 'center' : 'flex-start',
                gap: collapsed ? '0' : '6px',
                fontSize: '11px',
                fontWeight: isCurrent ? 600 : 500,
                opacity: isBusy ? 0.6 : 1,
                transition: 'all 0.15s ease',
              }}
              onMouseOver={(e) => {
                if (!isCurrent && !isBusy) {
                  e.currentTarget.style.background = 'var(--bg-card)';
                  e.currentTarget.style.color = 'var(--text-primary)';
                }
              }}
              onMouseOut={(e) => {
                if (!isCurrent) {
                  e.currentTarget.style.background = 'transparent';
                  e.currentTarget.style.color = 'var(--text-secondary)';
                }
              }}
            >
              <span style={{ fontSize: collapsed ? '15px' : '13px', lineHeight: 1 }}>{app.icon}</span>
              {!collapsed && (
                <span
                  style={{
                    flex: 1,
                    textAlign: 'left',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {app.label}
                </span>
              )}
              {isRunning && (
                <span
                  aria-label="Aktif"
                  style={{
                    width: '6px',
                    height: '6px',
                    borderRadius: '9999px',
                    background: '#22c55e',
                    flexShrink: 0,
                    ...(collapsed
                      ? { position: 'absolute', top: '4px', right: '4px' }
                      : {}),
                  }}
                />
              )}
            </button>
          );
        })}
      </div>

      {!collapsed && errorMsg && (
        <div
          style={{
            marginTop: '6px',
            fontSize: '10px',
            lineHeight: 1.3,
            color: '#dc2626',
            padding: '0 2px',
          }}
        >
          {errorMsg}
        </div>
      )}
    </div>
  );
};

export default AppSwitcher;
