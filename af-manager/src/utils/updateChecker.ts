import { invoke, isTauri } from '@tauri-apps/api/core';
import type { Update } from '@tauri-apps/plugin-updater';

export const GITHUB_REPO = 'kamuiz-south/GBF-AF-Manager';
const RELEASES_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
const RELEASES_PAGE = `https://github.com/${GITHUB_REPO}/releases/latest`;

export interface UpdateRelease {
    version: string;
    name: string;
    url: string;
    publishedAt: string;
    body: string;
}

export interface UpdateCheckResult {
    currentVersion: string;
    latest: UpdateRelease;
    hasUpdate: boolean;
}

export type AppVariant = 'browser' | 'installed' | 'portable';

export interface NativeUpdate {
    update: Update;
    release: UpdateRelease;
}

export type UpdateInstallStage = 'idle' | 'downloading' | 'installing' | 'error';

export interface UpdateProgress {
    stage: 'downloading' | 'installing';
    downloaded: number;
    total: number;
}

interface GitHubReleaseResponse {
    tag_name?: string;
    name?: string;
    html_url?: string;
    published_at?: string;
    body?: string;
}

function parseVersion(value: string): number[] {
    return value
        .trim()
        .replace(/^v/i, '')
        .split(/[+-]/)[0]
        .split('.')
        .map((part) => {
            const match = part.match(/\d+/);
            return match ? Number(match[0]) : 0;
        });
}

/** Returns 1 when a is newer than b, -1 when older, and 0 when equal. */
export function compareVersions(a: string, b: string): number {
    const aParts = parseVersion(a);
    const bParts = parseVersion(b);
    const length = Math.max(aParts.length, bParts.length, 3);

    for (let i = 0; i < length; i += 1) {
        const diff = (aParts[i] ?? 0) - (bParts[i] ?? 0);
        if (diff !== 0) return diff > 0 ? 1 : -1;
    }

    return 0;
}

export async function fetchLatestRelease(): Promise<UpdateRelease> {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);

    try {
        const response = await fetch(RELEASES_API, {
            headers: {
                Accept: 'application/vnd.github+json',
                'X-GitHub-Api-Version': '2022-11-28',
            },
            cache: 'no-store',
            signal: controller.signal,
        });

        if (!response.ok) {
            throw new Error(`GitHub API responded with ${response.status}`);
        }

        const data = (await response.json()) as GitHubReleaseResponse;
        if (!data.tag_name) {
            throw new Error('Latest release is missing a tag name');
        }

        return {
            version: data.tag_name.replace(/^v/i, ''),
            name: data.name || data.tag_name,
            url: data.html_url || RELEASES_PAGE,
            publishedAt: data.published_at || '',
            body: data.body || '',
        };
    } finally {
        window.clearTimeout(timeout);
    }
}

export async function checkForUpdate(currentVersion: string): Promise<UpdateCheckResult> {
    const latest = await fetchLatestRelease();
    return {
        currentVersion,
        latest,
        hasUpdate: compareVersions(latest.version, currentVersion) > 0,
    };
}

export async function getAppVariant(): Promise<AppVariant> {
    if (!isTauri()) return 'browser';

    try {
        const portable = await invoke<boolean>('is_portable');
        return portable ? 'portable' : 'installed';
    } catch {
        return 'installed';
    }
}

export async function isUpdaterConfigured(): Promise<boolean> {
    if (!isTauri()) return false;

    try {
        return await invoke<boolean>('is_updater_configured');
    } catch {
        return false;
    }
}

export async function checkForTauriUpdate(): Promise<NativeUpdate | null> {
    const { check } = await import('@tauri-apps/plugin-updater');
    const update = await check({ timeout: 15000 });
    if (!update) return null;

    const version = update.version.replace(/^v/i, '');
    return {
        update,
        release: {
            version,
            name: `GBF AF Manager v${version}`,
            url: `https://github.com/${GITHUB_REPO}/releases/tag/v${version}`,
            publishedAt: update.date || '',
            body: update.body || '',
        },
    };
}

export async function installTauriUpdate(
    update: Update,
    onProgress: (progress: UpdateProgress) => void,
): Promise<void> {
    let downloaded = 0;
    let total = 0;

    await update.downloadAndInstall((event) => {
        if (event.event === 'Started') {
            total = event.data.contentLength ?? 0;
            onProgress({ stage: 'downloading', downloaded: 0, total });
        } else if (event.event === 'Progress') {
            downloaded += event.data.chunkLength;
            onProgress({ stage: 'downloading', downloaded, total });
        } else {
            onProgress({ stage: 'installing', downloaded, total });
        }
    });

    try {
        const { relaunch } = await import('@tauri-apps/plugin-process');
        await relaunch();
    } catch (error) {
        // Windows exits the app while installing, so reaching here is expected there.
        console.error('Failed to relaunch after update:', error);
    }
}

/** Opens a GitHub page in the system browser, including from the Tauri desktop app. */
export async function openExternalUrl(url: string): Promise<boolean> {
    if (!/^https:\/\/github\.com\//i.test(url)) {
        return false;
    }

    if (isTauri()) {
        try {
            await invoke('open_external_url', { url });
            return true;
        } catch (error) {
            console.error('Failed to open external URL:', error);
            return false;
        }
    }

    return window.open(url, '_blank', 'noopener,noreferrer') !== null;
}
