import React, { useState, useRef, useEffect } from 'react';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { PanelKanan } from './PanelKanan';
import { Toast, ConfirmDialog } from '@pubhub/shared-ui';
import { useAppContext } from '../../contexts/AppContext';
import { FileManager } from '../files/FileManager';
import DashboardFiles from '../files/DashboardFiles';
import GDriveSettingsTab from '../settings/tabs/GDriveSettingsTab';
import LocalFoldersTab from '../settings/tabs/LocalFoldersTab';
import HomeDashboard from '../home/HomeDashboard';
import { useAuth } from '../../contexts/AuthContext';
import { SyncConnectionPanel } from '@pubhub/shared-ui/src/shared/SyncConnectionPanel';
import LoginPage from '../auth/LoginPage';

const MainLayout = () => {
  const { appState, rightPanelVisible, toast, confirmOptions, hideConfirm } = useAppContext();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [rightPanelWidth, setRightPanelWidth] = useState(450);
  const [isDragging, setIsDragging] = useState(false);
  const [fileSearchQuery, setFileSearchQuery] = useState('');
  const [isSessionRunning, setIsSessionRunning] = useState<boolean | null>(null);
  const startXRef = useRef(0);
  const startWidthRef = useRef(0);

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
    startXRef.current = e.clientX;
    startWidthRef.current = rightPanelWidth;
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (isDragging) {
      const deltaX = startXRef.current - e.clientX;
      const newWidth = startWidthRef.current + deltaX;
      setRightPanelWidth(Math.max(300, Math.min(600, newWidth)));
    }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  useEffect(() => {
    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
      window.addEventListener('mouseleave', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('mouseleave', handleMouseUp);
    };
  }, [isDragging]);

  useEffect(() => {
    setFileSearchQuery('');
  }, [appState.activeModule]);

  const toggleSidebar = () => {
    setSidebarCollapsed(!sidebarCollapsed);
  };

  const renderSettingsModule = (title: string, icon: string, component: React.ReactNode) => {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--bg-dark)', color: 'var(--text-primary)' }}>
        {/* Header Bar Seragam */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 16px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--bg-panel)',
          height: 44,
          boxSizing: 'border-box',
          flexShrink: 0,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '16px' }}>{icon}</span>
            <span style={{ fontSize: '13px', fontWeight: '600', color: 'var(--text-primary)' }}>{title}</span>
          </div>
        </div>
        {/* Konten Setelan */}
        <div style={{ flex: 1, padding: '24px', overflowY: 'auto' }}>
          {component}
        </div>
      </div>
    );
  };

  const renderModule = () => {
    switch (appState.activeModule) {
      case 'home':
        return <HomeDashboard />;
      case 'files':
        return <FileManager searchQuery={fileSearchQuery} />;
      case 'files-parent':
        return <DashboardFiles />;
      case 'settings-local-folders':
        return renderSettingsModule('Folder Lokal Dipantau', '📁', <LocalFoldersTab />);
      case 'settings-gdrive':
        return renderSettingsModule('Google Drive', '☁️', <GDriveSettingsTab />);
      case 'settings-p2p':
        return renderSettingsModule('Sinkronisasi', '🔗', <SyncConnectionPanel />);
      default:
        return <FileManager searchQuery={fileSearchQuery} />;
    }
  };

  return (
    <div className="main-layout" style={{ flexDirection: 'column' }}>
      <TopBar 
        onToggleSidebar={toggleSidebar} 
        sidebarCollapsed={sidebarCollapsed} 
        activeModule={appState.activeModule}
        searchQuery={fileSearchQuery}
        onSearchChange={setFileSearchQuery}
        onSessionChange={setIsSessionRunning}
      />

      {isSessionRunning === false && (
        <div style={{
          background: '#fef3c7',
          borderBottom: '1px solid #f59e0b',
          color: '#b45309',
          padding: '8px 16px',
          fontSize: '12px',
          fontWeight: '600',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          justifyContent: 'center',
          userSelect: 'none',
          zIndex: 10,
          boxShadow: '0 2px 4px rgba(0,0,0,0.05)',
          flexShrink: 0
        }}>
          <span>⚠️</span>
          <span><strong>Mode Baca-Saja:</strong> Silakan klik tombol <strong style={{ color: 'var(--accent, #c01c1c)' }}>"Mulai Kerja"</strong> di kanan atas untuk mengaktifkan pengisian form dan tombol aksi.</span>
        </div>
      )}

      <div style={{ display: 'flex', flex: 1, overflow: 'hidden', position: 'relative' }}>
        <div style={{ width: sidebarCollapsed ? '60px' : '260px', flexShrink: 0, position: 'relative', height: '100%', transition: 'width 0.3s ease' }}>
          <Sidebar collapsed={sidebarCollapsed} />
        </div>

        <div className="main-content">
          <div style={{ flex: 1, display: 'flex', overflow: 'hidden', height: '100%' }}>
            <div className={`module-area ${isSessionRunning === false ? 'session-locked' : ''}`}>
              {renderModule()}
            </div>

            {rightPanelVisible && (
              <div 
                className={isSessionRunning === false ? 'session-locked' : ''}
                style={{ 
                  width: `${rightPanelWidth}px`, 
                  display: 'flex', 
                  flexDirection: 'column', 
                  background: 'var(--bg-panel)', 
                  position: 'relative',
                  height: '100%'
                }}
              >
                <div 
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    bottom: 0,
                    width: '6px',
                    cursor: 'col-resize',
                    background: isDragging ? 'var(--accent)' : 'transparent',
                    zIndex: 10,
                    transition: 'background 0.15s ease'
                  }}
                  onMouseDown={handleMouseDown}
                />
                <PanelKanan />
              </div>
            )}
          </div>
        </div>
      </div>
      <Toast toast={toast} />
      <ConfirmDialog confirmOptions={confirmOptions} hideConfirm={hideConfirm} />
    </div>
  );
};

const MainLayoutInner = () => {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-dark)', color: 'var(--text-secondary)', fontSize: '14px' }}>
        Memuat aplikasi...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  return <MainLayout />;
};

export { MainLayout, MainLayoutInner };
export default MainLayoutInner;
