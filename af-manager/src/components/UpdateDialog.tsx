import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import { ExternalLink, X } from 'lucide-react';
import {
    openExternalUrl,
    type AppVariant,
    type UpdateInstallStage,
    type UpdateProgress,
    type UpdateRelease,
} from '../utils/updateChecker';

interface UpdateDialogProps {
    currentVersion: string;
    release: UpdateRelease;
    variant: AppVariant;
    language: string;
    canAutoUpdate: boolean;
    installStage: UpdateInstallStage;
    progress: UpdateProgress | null;
    errorMessage: string;
    onStartUpdate?: () => void;
    onClose: () => void;
}

export default function UpdateDialog({
    currentVersion,
    release,
    variant,
    language,
    canAutoUpdate,
    installStage,
    progress,
    errorMessage,
    onStartUpdate,
    onClose,
}: UpdateDialogProps) {
    const isEn = language === 'en';
    const busy = installStage === 'downloading' || installStage === 'installing';
    const [linkError, setLinkError] = useState('');

    const requestClose = useCallback(() => {
        if (installStage === 'downloading' || installStage === 'installing') return;
        onClose();
    }, [installStage, onClose]);

    const variantNote = (() => {
        if (variant === 'browser') {
            return isEn
                ? 'The browser version is updated by reloading the page. See GitHub for the latest release notes.'
                : 'ブラウザ版はページを再読み込みすると最新版が反映されます。更新内容はGitHubで確認できます。';
        }
        if (variant === 'portable') {
            return isEn
                ? 'The portable version cannot update itself. Download the latest ZIP from GitHub and replace the current files.'
                : 'ポータブル版は自動更新できません。GitHubから最新のZIPをダウンロードし、現在のファイルと差し替えてください。';
        }
        if (canAutoUpdate) {
            return isEn
                ? 'The app will download and install the update. It will restart when finished.'
                : 'アプリ内で更新をダウンロードしてインストールします。完了後に再起動します。';
        }
        return isEn
            ? 'Download the latest installer from GitHub to update the installed version.'
            : 'インストール版はGitHubから最新のインストーラーをダウンロードして更新できます。';
    })();

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') requestClose();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [requestClose]);

    const handleOpenRelease = async (event: MouseEvent<HTMLAnchorElement>) => {
        event.preventDefault();
        const opened = await openExternalUrl(release.url);
        setLinkError(
            opened
                ? ''
                : isEn
                    ? 'Could not open the release page. Please open GitHub manually.'
                    : 'リリースページを開けませんでした。GitHubを直接開いてください。',
        );
    };

    const notes = release.body.trim();
    const notesPreview = notes.length > 700 ? `${notes.slice(0, 700)}…` : notes;
    const releaseLabel = release.name
        && release.name !== release.version
        && !release.name.includes(`v${release.version}`)
        ? release.name
        : '';
    const percent = progress && progress.total > 0
        ? Math.min(100, Math.round((progress.downloaded / progress.total) * 100))
        : null;

    const startLabel = (() => {
        if (installStage === 'downloading') return isEn ? 'Downloading…' : 'ダウンロード中…';
        if (installStage === 'installing') return isEn ? 'Installing…' : 'インストール中…';
        if (installStage === 'error') return isEn ? 'Retry update' : '更新を再試行';
        return isEn ? 'Start update' : '更新開始';
    })();

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="update-dialog-title"
            aria-busy={busy}
            onClick={requestClose}
            style={{
                position: 'fixed',
                inset: 0,
                zIndex: 10000,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '1rem',
                background: 'rgba(0, 0, 0, 0.55)',
            }}
        >
            <div
                className="glass-panel"
                onClick={(event) => event.stopPropagation()}
                style={{
                    position: 'relative',
                    width: 'min(440px, 100%)',
                    maxHeight: '90vh',
                    overflowY: 'auto',
                    padding: '1.25rem 1.4rem',
                    boxSizing: 'border-box',
                }}
            >
                <button
                    type="button"
                    onClick={requestClose}
                    disabled={busy}
                    aria-label={isEn ? 'Close' : '閉じる'}
                    style={{
                        position: 'absolute',
                        top: '0.65rem',
                        right: '0.65rem',
                        display: 'flex',
                        padding: '0.25rem',
                        background: 'transparent',
                        border: 'none',
                        borderRadius: '6px',
                        color: 'var(--text-muted)',
                        cursor: busy ? 'default' : 'pointer',
                        opacity: busy ? 0.5 : 1,
                    }}
                >
                    <X size={18} />
                </button>

                <h2 id="update-dialog-title" style={{ margin: '0 0 0.8rem', fontSize: '1.15rem' }}>
                    {isEn ? 'Update available' : 'アップデートがあります'}
                </h2>

                <p style={{ margin: '0 0 0.35rem', color: 'var(--text-muted)', fontSize: 'var(--font-size-sub)' }}>
                    {isEn ? `Current version: v${currentVersion}` : `現在のバージョン: v${currentVersion}`}
                </p>
                <p style={{ margin: '0 0 0.9rem', fontSize: 'calc(var(--font-size-main) * 1.05)' }}>
                    <strong style={{ color: 'var(--accent-gold)' }}>v{release.version}</strong>
                    {releaseLabel ? ` — ${releaseLabel}` : ''}
                </p>

                {notesPreview && (
                    <div
                        style={{
                            maxHeight: '8rem',
                            overflow: 'auto',
                            marginBottom: '1rem',
                            padding: '0.6rem 0.7rem',
                            borderRadius: '8px',
                            background: 'var(--dim-bg)',
                            color: 'var(--text-muted)',
                            fontSize: 'calc(var(--font-size-sub) * 0.95)',
                            lineHeight: 1.5,
                            whiteSpace: 'pre-wrap',
                            overflowWrap: 'anywhere',
                        }}
                    >
                        {notesPreview}
                    </div>
                )}

                <p style={{ margin: '0 0 1rem', color: 'var(--text-muted)', fontSize: 'var(--font-size-sub)' }}>
                    {variantNote}
                </p>

                {busy && (
                    <div style={{ marginBottom: '1rem' }}>
                        <div
                            style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                marginBottom: '0.35rem',
                                color: 'var(--text-muted)',
                                fontSize: 'var(--font-size-sub)',
                            }}
                        >
                            <span>{installStage === 'installing' ? (isEn ? 'Installing…' : 'インストール中…') : (isEn ? 'Downloading…' : 'ダウンロード中…')}</span>
                            {percent !== null && <span>{percent}%</span>}
                        </div>
                        <div
                            style={{
                                height: '6px',
                                borderRadius: '9999px',
                                background: 'var(--dim-bg)',
                                overflow: 'hidden',
                            }}
                        >
                            <div
                                style={{
                                    width: installStage === 'installing' ? '100%' : `${percent ?? 0}%`,
                                    height: '100%',
                                    background: 'var(--accent-blue)',
                                    transition: 'width 0.2s ease',
                                }}
                            />
                        </div>
                    </div>
                )}

                {(errorMessage || linkError) && (
                    <p style={{ margin: '0 0 1rem', color: 'var(--accent-danger)', fontSize: 'var(--font-size-sub)' }}>
                        {errorMessage || linkError}
                    </p>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-ghost" onClick={requestClose} disabled={busy}>
                        {isEn ? 'Later' : 'あとで'}
                    </button>
                    <a
                        className={`btn ${canAutoUpdate ? 'btn-ghost' : 'btn-primary'}`}
                        href={release.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={handleOpenRelease}
                        style={{ textDecoration: 'none' }}
                    >
                        {isEn ? 'View release on GitHub' : 'GitHubでリリースを見る'}
                        <ExternalLink size={15} />
                    </a>
                    {canAutoUpdate && (
                        <button
                            type="button"
                            className="btn btn-primary"
                            onClick={onStartUpdate}
                            disabled={busy || !onStartUpdate}
                        >
                            {startLabel}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}
