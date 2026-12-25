import { useState, useEffect, useMemo, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Package, Flag, Star, ThumbsUp, Trash2, Unlock, User, Settings as SettingsIcon } from 'lucide-react';
import { db } from '../db';
import { useAppStore } from '../store/useAppStore';
import { isRareArtifact, getCleanName } from '../utils/evaluator';
import { useTranslation, type TranslationKey } from '../i18n';
import { resolveDesign } from '../utils/applyDesign';
import { getFooterStatusLabel } from '../utils/statusLabels';
import { G1_SKILLS, G2_SKILLS, G3_SKILLS, SKILL_MASTER_BY_BASE_ID } from '../data/skillMaster';
import WeaponIcon from '../components/WeaponIcon';
import { translateSkill } from '../utils/skillMapping';
import { useSkillFilter } from '../hooks/useSkillFilter';
import { SkillFilterPopup } from '../components/SkillFilterPopup';

const ATTR_TEXT_COLORS: Record<string, string> = {
    "1": "#ef4444", // Fire
    "2": "#3b82f6", // Water
    "3": "#f97316", // Earth
    "4": "#10b981", // Wind
    "5": "#fbbf24", // Light
    "6": "#a855f7", // Dark
};

const ATTR_BADGE_COLORS: Record<string, { bg: string, text: string }> = {
    "1": { bg: "#ef4444", text: "#fff" },
    "2": { bg: "#3b82f6", text: "#fff" },
    "3": { bg: "#f97316", text: "#fff" },
    "4": { bg: "#10b981", text: "#fff" },
    "5": { bg: "#fbbf24", text: "#000" },
    "6": { bg: "#a855f7", text: "#fff" },
};

export default function GridTab() {
    const { t, language } = useTranslation();
    const [currentPage, setCurrentPage] = useState(0);
    const artifacts = useLiveQuery(() => db.artifacts.toArray()) || [];

    const selectedArtifact = useAppStore(state => state.selectedArtifact);
    const setSelectedArtifact = useAppStore(state => state.setSelectedArtifact);
    const conditions = useLiveQuery(() => db.conditions.toArray()) || [];
    const memos = useLiveQuery(() => db.memos.toArray()) || [];

    const updateMemo = async (id: number, text: string) => {
        await db.memos.put({ id, memo: text });
    };

    const [filterAttr, setFilterAttr] = useState('');
    const [filterKind, setFilterKind] = useState('');
    const [filterSkill, setFilterSkill] = useState('');

    const {
        skillFilterFields,
        skillFilterMySets,
        saveSkillFilterFields,
        saveMySet,
        deleteMySet,
        toggleMySetLock,
        isSkillFilterOpen,
        setIsSkillFilterOpen,
        matchesSkillFilter
    } = useSkillFilter();

    const ITEMS_PER_PAGE = 20;
    // Sort by inventory order, then apply attribute/kind filters
    const sorted = useMemo(() => [...artifacts].sort((a, b) => {
        // inventoryOrderが未定義の場合は非常に大きな値を仮置き
        const orderA = a.inventoryOrder ?? Number.MAX_SAFE_INTEGER;
        const orderB = b.inventoryOrder ?? Number.MAX_SAFE_INTEGER;
        if (orderA !== orderB) {
            return orderA - orderB;
        }
        // orderが同じ（または未定義同士）なら、IDの降順（新しい順）で代替ソート
        return b.id - a.id;
    }), [artifacts]);

    const filtered = useMemo(() => sorted.filter(a =>
        (filterAttr === '' || a.attribute === filterAttr) &&
        (filterKind === '' || a.kind === filterKind) &&
        (
            filterSkill === '' ||
            (filterSkill === 'active' && matchesSkillFilter(a)) ||
            (filterSkill.startsWith('skill_') && (() => {
                const baseId = parseInt(filterSkill.replace('skill_', ''));
                const skillInfo = SKILL_MASTER_BY_BASE_ID.get(baseId);
                if (!skillInfo) return false;
                const targetName = getCleanName(skillInfo.name);
                return [a.skill1_info, a.skill2_info, a.skill3_info, a.skill4_info]
                    .some(s => getCleanName(s?.name) === targetName);
            })())
        )
    ), [sorted, filterAttr, filterKind, filterSkill, matchesSkillFilter]);

    const totalPages = Math.ceil(filtered.length / ITEMS_PER_PAGE);
    const pageItems = filtered.slice(currentPage * ITEMS_PER_PAGE, (currentPage + 1) * ITEMS_PER_PAGE);

    // When filters change, snap back to page 0
    useEffect(() => {
        setCurrentPage(0);
    }, [filterAttr, filterKind, filterSkill]);

    useEffect(() => {
        if (!selectedArtifact && pageItems.length > 0) {
            setSelectedArtifact(pageItems[0]);
        }
    }, [pageItems, selectedArtifact, setSelectedArtifact]);

    // === 選択中AFの最新化（DBでの更新を上部詳細ペインに反映） ===
    useEffect(() => {
        if (selectedArtifact) {
            const currentInDb = artifacts.find(a => a.id === selectedArtifact.id);
            if (!currentInDb) {
                setSelectedArtifact(null);
            } else if (JSON.stringify(currentInDb) !== JSON.stringify(selectedArtifact)) {
                setSelectedArtifact(currentInDb);
            }
        }
    }, [artifacts, selectedArtifact, setSelectedArtifact]);

    // Keyboard navigation for pages
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
                return;
            }
            if (isSkillFilterOpen) {
                return;
            }
            
            if (e.key === 'ArrowLeft') {
                setCurrentPage(c => Math.max(0, c - 1));
            } else if (e.key === 'ArrowRight') {
                setCurrentPage(c => Math.min(totalPages - 1, c + 1));
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [totalPages, isSkillFilterOpen]);

    const gridRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const el = gridRef.current;
        if (!el) return;

        let wheelTimeout: number | null = null;
        const handleWheel = (e: WheelEvent) => {
            const isScrollingDown = e.deltaY > 0;
            const isScrollingUp = e.deltaY < 0;

            // Allow default scroll if attempting to scroll beyond boundaries
            if (isScrollingUp && currentPage === 0) return;
            if (isScrollingDown && currentPage >= totalPages - 1) return;

            e.preventDefault(); // Stop window scrolling

            if (wheelTimeout !== null) return;
            wheelTimeout = window.setTimeout(() => {
                wheelTimeout = null;
            }, 10);

            if (isScrollingDown) {
                setCurrentPage(c => Math.min(totalPages - 1, c + 1));
            } else if (isScrollingUp) {
                setCurrentPage(c => Math.max(0, c - 1));
            }
        };

        el.addEventListener('wheel', handleWheel, { passive: false });
        return () => el.removeEventListener('wheel', handleWheel);
    }, [currentPage, totalPages]);

    const settings = useLiveQuery(() => db.settings.get('global'));
    const noMaxHeight = settings?.design?.gridDetailNoMaxHeight;
    const detailSkillNoWrap = settings?.design?.detailSkillNoWrap ?? false;

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem', height: '100%', maxWidth: '850px', margin: '0 auto' }}>
            {/* Detail View (Top) */}
            <div className="glass-panel" style={{ padding: '1rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '0.8rem', minHeight: noMaxHeight ? 'none' : '260px', maxHeight: noMaxHeight ? 'none' : '310px', overflowY: 'auto' }}>
                {selectedArtifact ? (
                    <>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--panel-border)', paddingBottom: '0.5rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                            <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'center', flexWrap: 'wrap' }}>
                                <h3 style={{ fontSize: 'calc(var(--font-size-main) * 1.3)', margin: 0, whiteSpace: 'nowrap' }}>{selectedArtifact.name}</h3>
                                <span style={{ background: 'var(--dim-bg)', padding: '2px 8px', borderRadius: '12px', fontSize: 'var(--font-size-sub)', whiteSpace: 'nowrap' }}>
                                    Lv {selectedArtifact.level}/{selectedArtifact.max_level}
                                </span>
                                <span style={{
                                    background: ATTR_BADGE_COLORS[selectedArtifact.attribute]?.bg || '#777',
                                    color: ATTR_BADGE_COLORS[selectedArtifact.attribute]?.text || '#fff',
                                    fontSize: 'var(--font-size-sub)', fontWeight: 'bold', padding: '2px 8px', borderRadius: '4px', whiteSpace: 'nowrap'
                                }}>
                                    {language === 'en'
                                        ? `${t(`ATTR_${selectedArtifact.attribute}` as TranslationKey)} / ${t(`WPN_${selectedArtifact.kind}` as TranslationKey)}`
                                        : `${t(`ATTR_${selectedArtifact.attribute}` as TranslationKey)} / ${t(`WPN_${selectedArtifact.kind}` as TranslationKey)}`
                                    }
                                </span>
                            </div>
                            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                                <div style={{ display: 'flex', gap: '0.15rem', alignItems: 'center', flexWrap: 'wrap' }}>
                                    {selectedArtifact.is_locked && <span style={{ fontSize: 'calc(var(--font-size-sub) * 0.87)', background: 'var(--favorite-tag-bg)', color: '#000', padding: '2px 5px', borderRadius: '4px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '3px', whiteSpace: 'nowrap' }}><Star size={13} /> {language === 'en' ? 'Fav' : 'お気に入り'}</span>}
                                    {selectedArtifact.is_unnecessary && <span style={{ fontSize: 'calc(var(--font-size-sub) * 0.87)', background: 'var(--accent-purple)', color: '#fff', padding: '2px 5px', borderRadius: '4px', display: 'flex', alignItems: 'center', gap: '3px', whiteSpace: 'nowrap' }}><Package size={13} /> {language === 'en' ? 'Trash' : '不用品'}</span>}
                                    {selectedArtifact.is_checked && <span style={{ fontSize: 'calc(var(--font-size-sub) * 0.87)', background: 'var(--accent-success)', color: '#fff', padding: '2px 5px', borderRadius: '4px', display: 'flex', alignItems: 'center', gap: '3px', whiteSpace: 'nowrap' }}><Flag size={13} /> {t('STATUS_CHECK')}</span>}
                                    {selectedArtifact.discardFlag && <span style={{ fontSize: 'calc(var(--font-size-sub) * 0.87)', background: 'var(--accent-danger)', color: '#fff', padding: '2px 5px', borderRadius: '4px', display: 'flex', alignItems: 'center', gap: '3px', whiteSpace: 'nowrap' }}><Trash2 size={13} /> {language === 'en' ? 'Discard' : '廃棄提案'}</span>}
                                    {selectedArtifact.keepFlag && <span style={{ fontSize: 'calc(var(--font-size-sub) * 0.87)', background: 'var(--accent-blue)', color: '#fff', padding: '2px 5px', borderRadius: '4px', display: 'flex', alignItems: 'center', gap: '3px', whiteSpace: 'nowrap' }}><ThumbsUp size={13} /> {language === 'en' ? 'Keep' : '確保提案'}</span>}
                                </div>
                                <span style={{ fontSize: 'var(--font-size-sub)', color: 'var(--text-muted)', marginLeft: '0.4rem', whiteSpace: 'nowrap' }}>ID: {selectedArtifact.id}</span>
                                {selectedArtifact.evaluationScore !== undefined && selectedArtifact.evaluationScore !== null && (
                                    <span style={{ fontSize: 'var(--font-size-sub)', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                                        {language === 'en' ? 'Eval:' : '評価:'} {selectedArtifact.evaluationScore === -1 ? '---' : selectedArtifact.evaluationScore.toFixed(2)}
                                    </span>
                                )}
                            </div>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', flex: 1 }}>
                            <SkillRow skill={selectedArtifact.skill1_info} group={1} noWrap={detailSkillNoWrap} />
                            <SkillRow skill={selectedArtifact.skill2_info} group={1} noWrap={detailSkillNoWrap} />
                            <SkillRow skill={selectedArtifact.skill3_info} group={2} noWrap={detailSkillNoWrap} />
                            <SkillRow skill={selectedArtifact.skill4_info} group={3} noWrap={detailSkillNoWrap} />

                                {getEquippedCharacter(selectedArtifact, language)}

                            {/* Keep condition title */}
                            {(() => {
                                if (selectedArtifact.keepFlag) {
                                    const cond = conditions.find((c: any) => c.id === selectedArtifact.keepFlag);
                                    if (cond) {
                                        return (
                                            <div style={{ fontSize: 'var(--font-size-sub)', color: 'var(--accent-blue-hover)', display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.2rem' }}>
                                                <span style={{ color: 'var(--accent-blue)', fontWeight: 600 }}>{language === 'en' ? '✓ Keep:' : '✓ 確保条件:'}</span>
                                                <span>{cond.name || (language === 'en' ? '(No Name)' : '(名称なし)')}</span>
                                            </div>
                                        );
                                    }
                                }
                                return (
                                    <div style={{ fontSize: 'var(--font-size-sub)', color: 'var(--text-muted)', opacity: 0.5, display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.2rem' }}>
                                        <span style={{ fontWeight: 600 }}>{language === 'en' ? '- Keep:' : '- 確保条件:'}</span>
                                        <span>{language === 'en' ? 'None' : '該当なし'}</span>
                                    </div>
                                );
                            })()}

                            {/* Memo field */}
                            <div style={{ marginTop: '0.4rem' }}>
                                <input
                                    key={selectedArtifact.id}
                                    type="text"
                                    className="input"
                                    style={{ width: '100%', padding: '0.3rem 0.6rem', fontSize: 'var(--font-size-sub)' }}
                                    placeholder={language === 'en' ? 'Memo...' : 'メモ...'}
                                    defaultValue={memos.find((m: any) => m.id === selectedArtifact.id)?.memo || ''}
                                    onBlur={e => updateMemo(selectedArtifact.id, e.target.value)}
                                />
                            </div>
                        </div>
                    </>
                ) : (
                    <div style={{ color: 'var(--text-muted)', textAlign: 'center', marginTop: '3rem' }}>{language === 'en' ? 'Select an AF or import data' : 'AFを選択してくださいまたはデータを取り込んでください'}</div>
                )}
            </div>

            {/* Grid View (Bottom) */}
            <div className="glass-panel" style={{ padding: '0.8rem 2rem 0.6rem', flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.8rem' }}>
                {/* Grid header: count left, filters right */}
                <div style={{ display: 'flex', alignItems: 'center', width: '100%', maxWidth: '550px', gap: '0.6rem' }}>
                    <span style={{ fontSize: 'var(--font-size-sub)', color: 'var(--text-muted)', marginRight: 'auto' }}>
                        {filtered.length} / {artifacts.length} {language === 'en' ? 'items' : '件'}
                    </span>
                    <select className="input" style={{ padding: '0.3rem 0.5rem', width: 'auto', fontSize: 'var(--font-size-sub)' }}
                        value={filterAttr}
                        onChange={e => { setFilterAttr(e.target.value); }}>
                        <option value="">{language === 'en' ? 'Attr: ' : '属性: '}{t('UI_ALL')}</option>
                        {(['1', '2', '3', '4', '5', '6'] as const).map(k => (
                            <option key={k} value={k}>{t(`ATTR_${k}` as TranslationKey)}</option>
                        ))}
                    </select>
                    <select className="input" style={{ padding: '0.3rem 0.5rem', width: 'auto', fontSize: 'var(--font-size-sub)' }}
                        value={filterKind}
                        onChange={e => { setFilterKind(e.target.value); }}>
                        <option value="">{language === 'en' ? 'Weapon: ' : '武器種: '}{t('UI_ALL')}</option>
                        {(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'] as const).map(k => (
                            <option key={k} value={k}>{t(`WPN_${k}` as TranslationKey)}</option>
                        ))}
                    </select>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                        <select className="input" style={{ padding: '0.3rem 0.5rem', width: 'auto', fontSize: 'var(--font-size-sub)', maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis' }}
                            value={filterSkill}
                            onChange={e => { setFilterSkill(e.target.value); }}>
                            <option value="">{language === 'en' ? 'Skill: ' : 'スキル: '}{t('UI_ALL')}</option>
                            <option value="active">{language === 'en' ? 'Skill Filter Active' : 'スキルフィルター有効'}</option>
                            <optgroup label={language === 'en' ? '── Gr [I] ──' : '── Gr [Ⅰ] ──'}>
                                {G1_SKILLS.map(s => (
                                    <option key={s.baseId} value={`skill_${s.baseId}`}>{translateSkill(s.name, language)}</option>
                                ))}
                            </optgroup>
                            <optgroup label={language === 'en' ? '── Gr [II] ──' : '── Gr [Ⅱ] ──'}>
                                {G2_SKILLS.map(s => (
                                    <option key={s.baseId} value={`skill_${s.baseId}`}>{translateSkill(s.name, language)}</option>
                                ))}
                            </optgroup>
                            <optgroup label={language === 'en' ? '── Gr [III] ──' : '── Gr [Ⅲ] ──'}>
                                {G3_SKILLS.map(s => (
                                    <option key={s.baseId} value={`skill_${s.baseId}`}>{translateSkill(s.name, language)}</option>
                                ))}
                            </optgroup>
                        </select>
                        <button className="btn btn-ghost" style={{ padding: '0.3rem', borderRadius: '6px' }}
                            onClick={() => setIsSkillFilterOpen(true)}
                            title={language === 'en' ? 'Skill Filter Settings' : 'スキルフィルター設定'}>
                            <SettingsIcon size={16} />
                        </button>
                    </div>
                    {(filterAttr || filterKind || filterSkill) && (
                        <button style={{ fontSize: 'calc(var(--font-size-sub) * 0.94)', padding: '0.25rem 0.5rem', background: 'var(--dim-bg)', border: '1px solid var(--dim-border)', borderRadius: '6px', cursor: 'pointer', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}
                            onClick={() => { setFilterAttr(''); setFilterKind(''); setFilterSkill(''); }}>
                            {language === 'en' ? '✕ Clear' : '✕ 解除'}
                        </button>
                    )}
                </div>
                <div 
                    ref={gridRef}
                    style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(5, 1fr)',
                    gridTemplateRows: 'repeat(4, 1fr)',
                    gap: '12px',
                    width: '100%',
                    maxWidth: '550px'
                }}>
                    {pageItems.map((item) => {
                        const isSelected = selectedArtifact?.id === item.id;

                        let statusColor = 'rgba(0,0,0,0.4)';
                        let textColor = '#fff';
                        let statusText = `Lv${item.level}`;

                        const colors = resolveDesign(settings?.design).statusColors!;

                        if (item.is_locked && item.discardFlag) {
                            statusColor = colors.conflict.bg;
                            textColor = colors.conflict.text === 'black' ? '#000' : '#fff';
                            statusText = getFooterStatusLabel('conflict', language, colors.conflict.useEnglish);
                        } else if (item.keepFlag && !item.is_locked) {
                            statusColor = colors.keep.bg;
                            textColor = colors.keep.text === 'black' ? '#000' : '#fff';
                            statusText = getFooterStatusLabel('keep', language, colors.keep.useEnglish);
                        } else if (item.discardFlag && !item.is_unnecessary) {
                            statusColor = colors.discard.bg;
                            textColor = colors.discard.text === 'black' ? '#000' : '#fff';
                            statusText = getFooterStatusLabel('discard', language, colors.discard.useEnglish);
                        } else if (item.is_checked) {
                            statusColor = colors.checked.bg;
                            textColor = colors.checked.text === 'black' ? '#000' : '#fff';
                            statusText = getFooterStatusLabel('checked', language, colors.checked.useEnglish);
                        } else if (item.is_locked) {
                            statusColor = colors.fav.bg;
                            textColor = colors.fav.text === 'black' ? '#000' : '#fff';
                            statusText = getFooterStatusLabel('fav', language, colors.fav.useEnglish);
                        } else if (item.is_unnecessary) {
                            statusColor = colors.trash.bg;
                            textColor = colors.trash.text === 'black' ? '#000' : '#fff';
                            statusText = getFooterStatusLabel('trash', language, colors.trash.useEnglish);
                        }

                        const isRare = isRareArtifact(item);
                        // equip_npc_info is [] when empty, or a plain object when equipped
                        const equipInfo = item.equip_npc_info;
                        const isEquipped = !Array.isArray(equipInfo);
                        
                        // お気に入りかつ確保フラグなしのマーク表示判定
                        const hasMemo = memos.some((m: any) => m.id === item.id && m.memo.trim().length > 0);
                        const showUnlockMark = settings?.design?.markFavoriteNoKeep && 
                                               item.is_locked && 
                                               !item.keepFlag && 
                                               !(settings?.design?.hideFavoriteNoKeepIfMemo && hasMemo) &&
                                               !(settings?.design?.hideFavoriteNoKeepIfEquipped && isEquipped) &&
                                               !(settings?.design?.hideFavoriteNoKeepIfQuirky && isRare);

                        const showConflictMark = item.keepFlag && item.is_unnecessary;

                        return (
                            <div
                                key={item.id}
                                onClick={() => setSelectedArtifact(item)}
                                style={{
                                    aspectRatio: '1/1',
                                    background: isSelected
                                        ? 'var(--grid-item-selected-bg)'
                                        : isRare
                                            ? 'var(--grid-item-rare-bg)'
                                            : 'var(--grid-item-bg)',
                                    border: `2px solid ${isSelected ? '#3b82f6' : isRare ? 'var(--grid-item-rare-border)' : 'var(--dim-border)'}`,
                                    borderRadius: '8px',
                                    cursor: 'pointer',
                                    position: 'relative',
                                    overflow: 'hidden',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexDirection: 'column',
                                    transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                                    boxShadow: isSelected ? '0 0 16px rgba(59, 130, 246, 0.4)' : 'none',
                                    transform: isSelected ? 'scale(1.05)' : 'scale(1)',
                                    zIndex: isSelected ? 10 : 1
                                }}
                            >
                                {/* Unlock warning mark — top-right offset */}
                                {showUnlockMark && (
                                    <div style={{
                                        position: 'absolute',
                                        top: '6px', right: '6px',
                                        width: '20px', height: '20px',
                                        background: 'var(--panel-bg)',
                                        color: '#f97316',
                                        borderRadius: '4px',
                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                        zIndex: 3,
                                        boxShadow: '0 0 4px rgba(0,0,0,0.5)'
                                    }} title={language === 'en' ? 'Favorite but not kept' : 'お気に入り済みですが確保条件から外れています'}>
                                        <Unlock size={14} />
                                    </div>
                                )}

                                {/* Conflict warning mark (Keep Flag vs In-game Trash) — top-right offset */}
                                {showConflictMark && (
                                    <div style={{
                                        position: 'absolute',
                                        top: '6px', right: '6px',
                                        width: '20px', height: '20px',
                                        background: 'var(--panel-bg)',
                                        color: '#ef4444',
                                        borderRadius: '4px',
                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                        zIndex: 3,
                                        boxShadow: '0 0 4px rgba(0,0,0,0.5)'
                                    }} title={language === 'en' ? 'Marked as Trash in-game but matches Keep criteria' : 'ゲーム内で不用品設定されていますが、確保条件に合致しています'}>
                                        <AlertTriangle size={14} />
                                    </div>
                                )}

                                {/* 装備中 badge — top-left */}
                                {isEquipped && (
                                    <div style={{
                                        position: 'absolute',
                                        top: 0, left: 0,
                                        background: '#dc2626',
                                        color: '#fff',
                                        fontSize: 'calc(var(--font-size-sub) * 0.75)',
                                        fontWeight: 700,
                                        padding: '2px 4px',
                                        borderBottomRightRadius: '5px',
                                        lineHeight: 1.2,
                                        zIndex: 3
                                    }}>{language === 'en' ? 'EQP' : '装備中'}</div>
                                )}

                                <div style={{
                                    position: 'absolute',
                                    top: '40%',
                                    left: '50%',
                                    transform: 'translate(-50%, -50%)',
                                    fontWeight: 900,
                                    color: ATTR_TEXT_COLORS[item.attribute] || 'rgba(255, 255, 255, 0.5)',
                                    fontSize: settings?.design?.gridWeaponFontSize
                                        ? `${settings.design.gridWeaponFontSize}px`
                                        : (language === 'en' ? 'calc(var(--font-size-main) * 1.0)' : 'calc(var(--font-size-main) * 1.4)'),
                                    textShadow: settings?.design?.useWeaponIcons ? 'none' : 'var(--weapon-text-shadow)'
                                }}>
                                    {settings?.design?.useWeaponIcons ? (
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '1px', justifyContent: 'center' }}>
                                            <WeaponIcon 
                                                kind={item.kind} 
                                                size={Math.round((settings.design.gridWeaponFontSize ?? 19) * 1.3)} 
                                                label={t(`WPN_${item.kind}` as TranslationKey, String(item.kind))}
                                            />
                                            {settings?.design?.useWeaponIconsWithText && (
                                                <span>
                                                    {language === 'en'
                                                        ? t(`WPN_${item.kind}` as TranslationKey).slice(0, 3)
                                                        : t(`WPN_${item.kind}` as TranslationKey)?.[0] || '?'}
                                                </span>
                                            )}
                                        </div>
                                    ) : (
                                        language === 'en'
                                            ? t(`WPN_${item.kind}` as TranslationKey).slice(0, 3)
                                            : t(`WPN_${item.kind}` as TranslationKey)?.[0] || '?'
                                    )}
                                </div>

                                <div style={{
                                    position: 'absolute',
                                    bottom: 0, left: 0, right: 0,
                                    background: statusColor,
                                    color: textColor,
                                    fontSize: 'calc(var(--font-size-sub) * 0.94)',
                                    textAlign: 'center',
                                    fontWeight: 600,
                                    padding: '3px 0',
                                    boxShadow: '0 -2px 8px rgba(0,0,0,0.2)'
                                }}>
                                    {statusText}
                                </div>
                            </div>
                        );
                    })}

                    {/* Fill empty cells */}
                    {Array.from({ length: 20 - pageItems.length }).map((_, i) => (
                        <div key={`empty-${i}`} style={{
                            aspectRatio: '1/1',
                            background: 'var(--grid-item-bg)',
                            border: '1px dashed var(--dim-border)',
                            borderRadius: '8px'
                        }} />
                    ))}
                </div>

                {/* Pagination Controls */}
                <div style={{ display: 'flex', gap: '1.5rem', alignItems: 'center', marginTop: '0.4rem' }}>
                    <button
                        className="btn btn-ghost"
                        style={{ padding: '0.3rem', borderRadius: '6px' }}
                        disabled={currentPage === 0}
                        onClick={() => setCurrentPage(0)}
                        title={language === 'en' ? 'First Page' : '最初のページへ'}
                    >
                        <ChevronsLeft size={18} />
                    </button>
                    <button
                        className="btn btn-ghost"
                        style={{ padding: '0.3rem', borderRadius: '6px' }}
                        disabled={currentPage === 0}
                        onClick={() => setCurrentPage(c => Math.max(0, c - 1))}
                        title={language === 'en' ? 'Previous Page' : '前のページへ'}
                    >
                        <ChevronLeft size={18} />
                    </button>
                    <span style={{ fontSize: 'var(--font-size-main)', color: 'var(--text-main)', fontWeight: 500, background: 'rgba(0,0,0,0.3)', padding: '0.2rem 1rem', borderRadius: '1rem' }}>
                        {currentPage + 1} / {Math.max(1, totalPages)}
                    </span>
                    <button
                        className="btn btn-ghost"
                        style={{ padding: '0.3rem', borderRadius: '6px' }}
                        disabled={currentPage >= totalPages - 1}
                        onClick={() => setCurrentPage(c => Math.min(totalPages - 1, c + 1))}
                        title={language === 'en' ? 'Next Page' : '次のページへ'}
                    >
                        <ChevronRight size={18} />
                    </button>
                    <button
                        className="btn btn-ghost"
                        style={{ padding: '0.3rem', borderRadius: '6px' }}
                        disabled={currentPage >= totalPages - 1}
                        onClick={() => setCurrentPage(Math.max(0, totalPages - 1))}
                        title={language === 'en' ? 'Last Page' : '最後のページへ'}
                    >
                        <ChevronsRight size={18} />
                    </button>
                </div>
            </div>

            <SkillFilterPopup
                isOpen={isSkillFilterOpen}
                onClose={() => setIsSkillFilterOpen(false)}
                skillFilterFields={skillFilterFields}
                saveSkillFilterFields={saveSkillFilterFields}
                skillFilterMySets={skillFilterMySets}
                saveMySet={saveMySet}
                deleteMySet={deleteMySet}
                toggleMySetLock={toggleMySetLock}
                language={language}
                theme={settings?.design?.theme || 'dark'}
            />
        </div>
    );
}

function getEquippedCharacter(artifact: any, language: string) {
    const info = artifact.equip_npc_info;
    const prefixLabel = language === 'en' ? 'Equipped By:' : '装備キャラ:';
    const noneText = language === 'en' ? 'None' : 'なし';
    const unknownText = language === 'en' ? '(Unknown)' : '(名前不明)';

    let displayValue = noneText;
    let isEquipped = false;

    if (info) {
        if (!Array.isArray(info) && typeof info === 'object' && info.user_npc_id) {
            displayValue = info.name || unknownText;
            isEquipped = true;
        } else if (Array.isArray(info) && info.length > 0) {
            displayValue = info[0]?.name || unknownText;
            isEquipped = true;
        }
    }

    if (isEquipped) {
        return (
            <div style={{ fontSize: 'var(--font-size-sub)', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.5rem' }}>
                <span style={{ color: 'var(--accent-blue-hover)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <User size={13} /> {prefixLabel}
                </span>
                <span>{displayValue}</span>
            </div>
        );
    }

    return (
        <div style={{ fontSize: 'var(--font-size-sub)', color: 'var(--text-muted)', opacity: 0.5, display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.5rem' }}>
            <span style={{ fontWeight: 600 }}>- {prefixLabel}</span>
            <span>{displayValue}</span>
        </div>
    );
}

function SkillRow({ skill, group, noWrap }: { skill?: any; group: 1 | 2 | 3, noWrap?: boolean }) {
    if (!skill || !skill.name) return <div style={{ background: 'rgba(0,0,0,0.1)', borderRadius: '8px', padding: '0.6rem 0.8rem', display: 'flex', alignItems: 'center', color: 'var(--text-muted)' }}>-</div>;

    const isMax = skill.skill_quality === 5;
    const outlineStyle = '0px 0px 3px var(--max-quality-outline), -1px -1px 0 var(--max-quality-outline), 1px -1px 0 var(--max-quality-outline), -1px 1px 0 var(--max-quality-outline), 1px 1px 0 var(--max-quality-outline)';
    const groupLabel = group === 1 ? '[Ⅰ]' : group === 2 ? '[Ⅱ]' : '[Ⅲ]';
    const groupColor = 'var(--accent-success)'; // teal/green equivalent

    return (
        <div style={{ background: 'var(--criteria-detail-bg)', padding: '0.5rem 0.8rem', borderRadius: '8px', border: '1px solid var(--dim-border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1, minWidth: 0 }}>
                <span style={{ 
                    color: isMax ? 'var(--max-quality-text)' : 'var(--accent-gold)', 
                    fontWeight: 500, 
                    minWidth: '36px', 
                    flexShrink: 0,
                    textShadow: isMax ? outlineStyle : 'none'
                }}>
                    ★{skill.skill_quality}
                </span>
                <span style={{ 
                    color: 'var(--text-main)', 
                    fontSize: 'calc(var(--font-size-sub) * 0.94)', 
                    minWidth: '36px', 
                    flexShrink: 0 
                }}>
                    Lv{skill.level}
                </span>
                <span style={{ color: groupColor, fontSize: 'var(--font-size-sub)', fontWeight: 600, minWidth: '30px', flexShrink: 0 }}>
                    {groupLabel}
                </span>
                <span style={{ fontSize: 'var(--font-size-main)', color: 'var(--text-main)', wordBreak: 'break-all', whiteSpace: noWrap ? 'nowrap' : 'normal', overflow: noWrap ? 'hidden' : 'visible', textOverflow: noWrap ? 'ellipsis' : 'clip', lineHeight: '1.4', minWidth: 0 }} title={skill.name}>
                    {skill.name}
                </span>
            </div>
            <span style={{ 
                color: isMax ? 'var(--max-quality-text)' : 'var(--accent-blue-hover)', 
                fontSize: 'var(--font-size-sub)', 
                fontWeight: 600, 
                marginLeft: '0.8rem', 
                flexShrink: 0,
                textShadow: isMax ? outlineStyle : 'none'
            }}>
                {skill.effect_value}
            </span>
        </div>
    );
}
