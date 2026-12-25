import { useEffect, useRef, useLayoutEffect, useState } from 'react';
import { HashRouter, NavLink, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { Database, List, Grid, Filter, Settings as SettingsIcon, ShieldCheck, Trash2, BookOpen, Library, ZoomIn, ZoomOut, Check, Info, AlertCircle } from 'lucide-react';
import type { ToastItem } from './store/useAppStore';
import { useLiveQuery } from 'dexie-react-hooks';

import DataTab from './tabs/DataTab';
import ListTab from './tabs/ListTab';
import GridTab from './tabs/GridTab';
import CriteriaTab from './tabs/CriteriaTab';
import SettingsTab from './tabs/SettingsTab';
import HelpTab from './tabs/HelpTab';
import ReferenceTab from './tabs/ReferenceTab';
import { db } from './db';
import { runCriteriaMatcher } from './utils/matcher';
import { runDiscardCalc } from './utils/discardCalc';
import { alertUnnecessaryKeeps } from './utils/alertUnnecessaryKeeps';
import { saveKeepFlagSnapshot, generateUpgradeLog } from './utils/upgradeLogger';
import { useAppStore } from './store/useAppStore';
import type { AppDesignSettings, Settings } from './types';
import { applyDesignToDocument, resolveDesign } from './utils/applyDesign';
import { useGlobalDataReceiver } from './hooks/useGlobalDataReceiver';
import { useTranslation } from './i18n';
import UpdateDialog from './components/UpdateDialog';
import {
  checkForTauriUpdate,
  checkForUpdate,
  getAppVariant,
  installTauriUpdate,
  isUpdaterConfigured,
  type AppVariant,
  type NativeUpdate,
  type UpdateInstallStage,
  type UpdateProgress,
  type UpdateRelease,
} from './utils/updateChecker';

// Per-tab zoom overlay component
function TabZoomOverlay({ design, tabZoom, onAdjustZoom }: { design: AppDesignSettings; tabZoom: number; onAdjustZoom: (delta: number) => void }) {
  if (!design.showTabZoomControls) return null;
  return (
    <div style={{ position: 'absolute', top: '0.6rem', right: '0.8rem', zIndex: 50, display: 'flex', alignItems: 'center', gap: '0.3rem', background: 'var(--panel-bg)', border: '1px solid var(--panel-border)', borderRadius: '8px', padding: '0.3rem 0.6rem', backdropFilter: 'blur(8px)', opacity: 0.8 }}>
      <button onClick={() => onAdjustZoom(-0.05)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex', padding: '2px' }} title="タブを縮小">
        <ZoomOut size={15} />
      </button>
      <span style={{ fontSize: 'calc(var(--font-size-sub) * 0.94)', color: 'var(--text-muted)', minWidth: '2.5rem', textAlign: 'center' }}>{Math.round(tabZoom * 100)}%</span>
      <button onClick={() => onAdjustZoom(+0.05)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex', padding: '2px' }} title="タブを拡大">
        <ZoomIn size={15} />
      </button>
    </div>
  );
}

async function handleKeepCalc(language: string) {
  try {
    // スナップショット保存
    await saveKeepFlagSnapshot('manual');

    const [artifacts, conditions] = await Promise.all([
      db.artifacts.toArray(),
      db.conditions.toArray()
    ]);
    if (conditions.length === 0) { useAppStore.getState().showToast(language === 'en' ? 'No criteria set.' : '条件が登録されていません。', 'error'); return; }
    const updated = runCriteriaMatcher(artifacts, conditions);
    await db.artifacts.bulkPut(updated);
    const keptCount = updated.filter(a => a.keepFlag).length;
    useAppStore.getState().showToast(language === 'en' ? `Calculation complete.\nKept: ${keptCount} item(s)` : `確保フラグの一括計算が完了しました。\n確保対象: ${keptCount}件`, 'success');
    
    // ログ生成
    await generateUpgradeLog(updated.filter(a => !!a.keepFlag), conditions);

    await alertUnnecessaryKeeps(language);
  } catch (e) {
    console.error(e);
    useAppStore.getState().showToast(language === 'en' ? 'An error occurred.' : 'エラーが発生しました。', 'error');
  }
}

async function handleDiscardCalc(language: string) {
  try {
    const settings = await db.settings.get('global');
    if (!settings) { useAppStore.getState().showToast(language === 'en' ? 'Settings not found.' : '設定が見つかりません。', 'error'); return; }
    const msg = await runDiscardCalc(settings, language);
    useAppStore.getState().showToast(msg, 'info');
    await alertUnnecessaryKeeps(language);
  } catch (e) {
    console.error(e);
    useAppStore.getState().showToast(language === 'en' ? 'An error occurred.' : 'エラーが発生しました。', 'error');
  }
}


function AppInner({ initialSettings }: { initialSettings?: Settings }) {
  const { t, language } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const settingsQuery = useLiveQuery(() => db.settings.get('global'));
  const dbSettings = settingsQuery ?? initialSettings;

  const mainRef = useRef<HTMLElement>(null);
  const scrollMap = useRef<Record<string, number>>({});
  const settingsDirty = useAppStore(state => state.settingsDirty);
  const setSettingsDirty = useAppStore(state => state.setSettingsDirty);
  const collapsed = useAppStore(state => state.sidebarCollapsed);
  const setCollapsed = useAppStore(state => state.setSidebarCollapsed);
  const setGlobalSettings = useAppStore(state => state.setGlobalSettings);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<UpdateRelease | null>(null);
  const [appVariant, setAppVariant] = useState<AppVariant>('browser');
  const [nativeUpdate, setNativeUpdate] = useState<NativeUpdate | null>(null);
  const [updaterConfigured, setUpdaterConfigured] = useState(false);
  const [updateStage, setUpdateStage] = useState<UpdateInstallStage>('idle');
  const [updateProgress, setUpdateProgress] = useState<UpdateProgress | null>(null);
  const [updateError, setUpdateError] = useState('');
  const currentVersion = import.meta.env.VITE_APP_VERSION || '1.1.4';

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const variant = await getAppVariant();
      if (cancelled) return;
      setAppVariant(variant);

      if (variant === 'installed') {
        const configured = await isUpdaterConfigured();
        if (!cancelled) setUpdaterConfigured(configured);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useGlobalDataReceiver();

  // Sync settings to store
  useEffect(() => {
    if (dbSettings) {
      setGlobalSettings(dbSettings);
    }
  }, [dbSettings, setGlobalSettings]);

  // Preserve scroll state
  useLayoutEffect(() => {
    const mainEl = mainRef.current;
    if (!mainEl) return;
    const restoreY = scrollMap.current[location.pathname] || 0;
    mainEl.scrollTop = restoreY;
  }, [location.pathname]);

  const handleScroll = (e: React.UIEvent<HTMLElement>) => {
    scrollMap.current[location.pathname] = e.currentTarget.scrollTop;
  };

  // Apply design settings from DB to DOM
  useEffect(() => {
    applyDesignToDocument(resolveDesign(dbSettings?.design));
  }, [dbSettings?.design]);

  const currentDesign = resolveDesign(dbSettings?.design);
  const updateDesign = async (patch: Partial<AppDesignSettings>) => {
    const current = await db.settings.get('global');
    if (current) {
      const design = resolveDesign({ ...(current.design ?? {}), ...patch });
      await db.settings.put({ ...current, design });
    }
  };

  const currentTabZoom = currentDesign.tabZoom[location.pathname] ?? 1;
  const handleAdjustTabZoom = (delta: number) => {
    const newVal = Math.round(Math.max(0.5, Math.min(2, currentTabZoom + delta)) * 100) / 100;
    updateDesign({ tabZoom: { ...currentDesign.tabZoom, [location.pathname]: newVal } });
  };

  const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, to: string) => {
    if (to === location.pathname) {
      if (mainRef.current) {
        mainRef.current.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }

    if (!settingsDirty) return;
    e.preventDefault();
    if (confirm(language === 'en' ? 'There are unsaved changes in the Settings tab. Move without saving?' : '設定タブに未保存の変更があります。保存せずに移動しますか？')) {
      setSettingsDirty(false);
      navigate(to);
    }
  };

  const guardedKeepCalc = () => {
    if (settingsDirty && !confirm(language === 'en' ? 'There are unsaved changes in Settings. Run Keep Calc without saving?' : '設定タブに未保存の変更があります。保存せずに確保フラグ計算を実行しますか？')) return;
    handleKeepCalc(language);
  };

  const guardedDiscardCalc = () => {
    if (settingsDirty && !confirm(language === 'en' ? 'There are unsaved changes in Settings. Run Discard Calc without saving?' : '設定タブに未保存の変更があります。保存せずに廃棄フラグ計算を実行しますか？')) return;
    handleDiscardCalc(language);
  };

  const showLatestUpdateToast = () => {
    useAppStore.getState().showToast(
      language === 'en'
        ? `You are on the latest version (v${currentVersion}).`
        : `最新バージョンです（v${currentVersion}）。`,
      'success',
      4000,
    );
  };

  const showUpdateCheckErrorToast = () => {
    useAppStore.getState().showToast(
      language === 'en'
        ? 'Could not check for updates. Please try again later.'
        : 'アップデートの確認に失敗しました。時間をおいて再度お試しください。',
      'error',
      5000,
    );
  };

  const closeUpdateDialog = () => {
    if (updateStage === 'downloading' || updateStage === 'installing') return;

    if (nativeUpdate) {
      void nativeUpdate.update.close().catch((error) => {
        console.error('Failed to close the update resource:', error);
      });
    }

    setNativeUpdate(null);
    setAvailableUpdate(null);
    setUpdateStage('idle');
    setUpdateProgress(null);
    setUpdateError('');
  };

  const handleCheckUpdate = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);

    try {
      if (appVariant === 'installed' && updaterConfigured) {
        try {
          const native = await checkForTauriUpdate();
          if (native) {
            setNativeUpdate(native);
            setAvailableUpdate(native.release);
          } else {
            showLatestUpdateToast();
          }
          return;
        } catch (error) {
          console.error('Native update check failed, falling back to GitHub:', error);
          const result = await checkForUpdate(currentVersion);
          if (result.hasUpdate) {
            setNativeUpdate(null);
            setAvailableUpdate(result.latest);
            useAppStore.getState().showToast(
              language === 'en'
                ? 'Automatic update check failed. You can download the latest installer from GitHub.'
                : '自動更新の確認に失敗しました。GitHubから最新のインストーラーをダウンロードできます。',
              'info',
              5000,
            );
            return;
          }
          showUpdateCheckErrorToast();
          return;
        }
      }

      const result = await checkForUpdate(currentVersion);
      if (result.hasUpdate) {
        setNativeUpdate(null);
        setAvailableUpdate(result.latest);
      } else {
        showLatestUpdateToast();
      }
    } catch (error) {
      console.error('Update check failed:', error);
      showUpdateCheckErrorToast();
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleStartUpdate = async () => {
    if (!nativeUpdate || updateStage === 'downloading' || updateStage === 'installing') return;

    setUpdateStage('downloading');
    setUpdateProgress({ stage: 'downloading', downloaded: 0, total: 0 });
    setUpdateError('');

    try {
      await installTauriUpdate(nativeUpdate.update, (progress) => {
        setUpdateStage(progress.stage);
        setUpdateProgress(progress);
      });

      setUpdateStage('idle');
      setUpdateProgress(null);
      setNativeUpdate(null);
      setAvailableUpdate(null);
      useAppStore.getState().showToast(
        language === 'en'
          ? 'The update has been installed. Please restart the app.'
          : '更新をインストールしました。アプリを再起動してください。',
        'success',
        8000,
      );
    } catch (error) {
      console.error('Update installation failed:', error);
      setUpdateStage('error');
      setUpdateError(
        language === 'en'
          ? 'The update could not be installed. Please download the latest installer from GitHub.'
          : '更新のインストールに失敗しました。GitHubから最新のインストーラーをダウンロードしてください。',
      );
    }
  };

  const sidebarStyle: React.CSSProperties = {
    width: collapsed ? '60px' : '165px',
    minWidth: collapsed ? '60px' : '165px',
    transition: 'width 0.22s ease, min-width 0.22s ease',
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
    padding: '1.5rem 8px',
    boxSizing: 'border-box',
  };

  const ChevronLeft = () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  );
  const ChevronRight = () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );

  return (
    <>
      <div className="app-container">
      <aside className="sidebar" style={sidebarStyle}>
        {/* Toggle button */}
        <button
          onClick={() => setCollapsed(!collapsed)}
          title={collapsed ? (language === 'en' ? 'Expand Sidebar' : 'サイドバーを展開') : (language === 'en' ? 'Collapse Sidebar' : 'サイドバーを格納')}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            width: '100%', padding: '0.4rem 0', marginBottom: '1.5rem',
            background: 'transparent', border: 'none', cursor: 'pointer',
            color: 'var(--text-muted)', borderRadius: '6px', transition: 'color 0.18s',
          }}
        >
          {collapsed ? <ChevronRight /> : <ChevronLeft />}
        </button>

        {/* Navigation Items */}
        <nav style={{ flex: 1, display: 'flex', flexDirection: 'column', width: '100%' }}>
          <NavLink to="/data" onClick={(e) => handleNavClick(e, '/data')} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''} ${collapsed ? 'collapsed' : ''}`} title={t('TAB_DATA', 'データ管理')}>
            <Database size={22} style={{ flexShrink: 0 }} />
            <span className="nav-text">{t('TAB_DATA', 'データ管理')}</span>
          </NavLink>
          <NavLink to="/list" onClick={(e) => handleNavClick(e, '/list')} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''} ${collapsed ? 'collapsed' : ''}`} title={t('TAB_LIST', '所持AFリスト')}>
            <List size={22} style={{ flexShrink: 0 }} />
            <span className="nav-text">{t('TAB_LIST', '所持AFリスト')}</span>
          </NavLink>
          <NavLink to="/grid" onClick={(e) => handleNavClick(e, '/grid')} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''} ${collapsed ? 'collapsed' : ''}`} title={t('TAB_GRID', 'ゲーム内UI')}>
            <Grid size={22} style={{ flexShrink: 0 }} />
            <span className="nav-text">{t('TAB_GRID', 'ゲーム内UI')}</span>
          </NavLink>
          <NavLink to="/criteria" onClick={(e) => handleNavClick(e, '/criteria')} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''} ${collapsed ? 'collapsed' : ''}`} title={t('TAB_CRITERIA', '確保AF条件')}>
            <Filter size={22} style={{ flexShrink: 0 }} />
            <span className="nav-text">{t('TAB_CRITERIA', '確保AF条件')}</span>
          </NavLink>
          <div className="nav-separator" aria-hidden="true" />
          <NavLink to="/settings" onClick={(e) => handleNavClick(e, '/settings')} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''} ${collapsed ? 'collapsed' : ''}`} title={t('TAB_SETTINGS', '設定')}>
            <SettingsIcon size={22} style={{ flexShrink: 0 }} />
            <span className="nav-text">{t('TAB_SETTINGS', '設定')}</span>
          </NavLink>
          <div className="nav-separator" aria-hidden="true" />
          <NavLink to="/help" onClick={(e) => handleNavClick(e, '/help')} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''} ${collapsed ? 'collapsed' : ''}`} title={language === 'en' ? 'How to use' : '使い方'}>
            <BookOpen size={22} style={{ flexShrink: 0 }} />
            <span className="nav-text">{language === 'en' ? 'How to use' : '使い方'}</span>
          </NavLink>
          <NavLink to="/reference" onClick={(e) => handleNavClick(e, '/reference')} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''} ${collapsed ? 'collapsed' : ''}`} title={language === 'en' ? 'Data' : 'データ'}>
            <Library size={22} style={{ flexShrink: 0 }} />
            <span className="nav-text">{language === 'en' ? 'Data' : 'データ'}</span>
          </NavLink>
        </nav>
        {/* Quick Action Buttons */}
        <div style={{ marginTop: 'auto', paddingTop: '2rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          <button
            className="quick-calc-btn-keep"
            onClick={guardedKeepCalc}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'flex-start',
              padding: '0 12px', borderRadius: '8px', cursor: 'pointer',
              fontSize: 'var(--font-size-sub)', fontWeight: 600, transition: 'all 0.22s ease',
              whiteSpace: 'nowrap', overflow: 'hidden',
              width: '100%', height: '40px'
            }}
            title={language === 'en' ? 'Calculate Keep Flags' : '確保フラグを一括計算'}
          >
            <ShieldCheck size={18} style={{ flexShrink: 0 }} />
            <span style={{
              marginLeft: collapsed ? 0 : '0.4rem',
              width: collapsed ? 0 : '100%',
              opacity: collapsed ? 0 : 1,
              transition: 'opacity 0.22s ease, width 0.22s ease, margin-left 0.22s ease',
              overflow: 'hidden'
            }}>
              {language === 'en' ? 'Keep Flags' : '確保フラグ計算'}
            </span>
          </button>
          <button
            className="quick-calc-btn-discard"
            onClick={guardedDiscardCalc}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'flex-start',
              padding: '0 12px', borderRadius: '8px', cursor: 'pointer',
              fontSize: 'var(--font-size-sub)', fontWeight: 600, transition: 'all 0.22s ease',
              whiteSpace: 'nowrap', overflow: 'hidden',
              width: '100%', height: '40px'
            }}
            title={language === 'en' ? 'Calculate Discard Flags' : '廃棄フラグを一括計算'}
          >
            <Trash2 size={18} style={{ flexShrink: 0 }} />
            <span style={{
              marginLeft: collapsed ? 0 : '0.4rem',
              width: collapsed ? 0 : '100%',
              opacity: collapsed ? 0 : 1,
              transition: 'opacity 0.22s ease, width 0.22s ease, margin-left 0.22s ease',
              overflow: 'hidden'
            }}>
              {language === 'en' ? 'Discard Flags' : '廃棄フラグ計算'}
            </span>
          </button>
        </div>

        {/* Version Display */}
        <div style={{
          display: 'flex', justifyContent: 'center',
          marginTop: '1rem',
          fontSize: '9px', color: 'var(--text-muted)',
          letterSpacing: '0.05em', whiteSpace: 'nowrap', overflow: 'hidden',
          opacity: collapsed ? 0 : 0.7, height: '12px',
          pointerEvents: collapsed ? 'none' : 'auto',
          transition: 'opacity 0.22s ease'
        }}>
          <button
            type="button"
            className="sidebar-version-button"
            onClick={handleCheckUpdate}
            disabled={checkingUpdate || collapsed}
            title={language === 'en' ? 'Check for updates' : 'アップデートを確認'}
            aria-label={language === 'en' ? 'Check for updates' : 'アップデートを確認'}
          >
            {checkingUpdate ? (language === 'en' ? 'Checking...' : '確認中…') : `v${currentVersion}`}
          </button>
        </div>
      </aside>

      <main className="main-content" ref={mainRef} onScroll={handleScroll} style={{ position: 'relative', overflowX: 'auto' }}>
        {/* Toast Overlay - Multi-stack */}
        <div className="toast-container">
          {useAppStore(state => state.toasts).map((toast: ToastItem) => (
            <div key={toast.id} className={`toast-content ${toast.type}`}>
              {toast.type === 'success' && <Check size={18} style={{ color: 'var(--accent-success)' }} />}
              {toast.type === 'error' && <AlertCircle size={18} style={{ color: 'var(--accent-danger)' }} />}
              {toast.type === 'info' && <Info size={18} style={{ color: 'var(--accent-blue)' }} />}
              <span>{toast.message}</span>
            </div>
          ))}
        </div>

        <TabZoomOverlay design={currentDesign} tabZoom={currentTabZoom} onAdjustZoom={handleAdjustTabZoom} />
        <div style={{ zoom: currentTabZoom }}>
          {(location.pathname === '/' || location.pathname === '/data') && <Navigate to="/data" replace />}
          {currentDesign.enableTabPersistence ? (
            <>
              <div style={{ display: location.pathname === '/data' ? 'block' : 'none' }}><DataTab /></div>
              <div style={{ display: location.pathname === '/list' ? 'block' : 'none' }}><ListTab /></div>
              <div style={{ display: location.pathname === '/grid' ? 'block' : 'none' }}><GridTab /></div>
              <div style={{ display: location.pathname === '/criteria' ? 'block' : 'none' }}><CriteriaTab /></div>
              <div style={{ display: location.pathname === '/settings' ? 'block' : 'none' }}><SettingsTab /></div>
              <div style={{ display: location.pathname === '/help' ? 'block' : 'none' }}><HelpTab /></div>
              <div style={{ display: location.pathname === '/reference' ? 'block' : 'none' }}><ReferenceTab /></div>
            </>
          ) : (
            <>
              {location.pathname === '/data' && <DataTab />}
              {location.pathname === '/list' && <ListTab />}
              {location.pathname === '/grid' && <GridTab />}
              {location.pathname === '/criteria' && <CriteriaTab />}
              {location.pathname === '/settings' && <SettingsTab />}
              {location.pathname === '/help' && <HelpTab />}
              {location.pathname === '/reference' && <ReferenceTab />}
            </>
          )}
        </div>
      </main>
      </div>

      {availableUpdate && (
        <UpdateDialog
          currentVersion={currentVersion}
          release={availableUpdate}
          variant={appVariant}
          language={language}
          canAutoUpdate={appVariant === 'installed' && !!nativeUpdate}
          installStage={updateStage}
          progress={updateProgress}
          errorMessage={updateError}
          onStartUpdate={handleStartUpdate}
          onClose={closeUpdateDialog}
        />
      )}
    </>
  );
}


function App({ initialSettings }: { initialSettings?: Settings }) {
  return (
    <HashRouter>
      <AppInner initialSettings={initialSettings} />
    </HashRouter>
  );
}

export default App;
