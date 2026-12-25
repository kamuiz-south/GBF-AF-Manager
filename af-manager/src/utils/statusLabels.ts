import type { ArtifactStatusColors } from '../types';

export type FooterStatusKey = keyof ArtifactStatusColors;

const STATUS_LABELS: Record<FooterStatusKey, { ja: string; en: string }> = {
    fav: { ja: 'お気に入り', en: 'Fav' },
    trash: { ja: '不用品', en: 'Trash' },
    checked: { ja: 'チェック', en: 'Checked' },
    keep: { ja: '確保', en: 'Keep' },
    discard: { ja: '廃棄', en: 'Discard' },
    conflict: { ja: '廃棄？', en: 'Discard?' },
};

export function getFooterStatusLabel(
    key: FooterStatusKey,
    language: 'en' | 'ja',
    useEnglish?: boolean
): string {
    const labels = STATUS_LABELS[key];
    return language === 'en' || useEnglish ? labels.en : labels.ja;
}
