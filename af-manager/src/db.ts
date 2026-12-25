import Dexie, { type EntityTable } from 'dexie';
import type { AppArtifact, ArtifactMemo, Condition, ConditionGroup, Settings, UpgradeLog, KeepFlagSnapshot } from './types';

const db = new Dexie('AFManagerDatabase') as Dexie & {
    artifacts: EntityTable<AppArtifact, 'id'>;
    memos: EntityTable<ArtifactMemo, 'id'>;
    conditions: EntityTable<Condition, 'id'>;
    settings: EntityTable<Settings, 'id'>;
    groups: EntityTable<ConditionGroup, 'id'>;
    upgradeLogs: EntityTable<UpgradeLog, 'id'>;
    keepFlagSnapshot: EntityTable<KeepFlagSnapshot, 'id'>;
};

// We only specify properties that need to be indexed.
// For performance in lookups and sorting.
db.version(2).stores({
    artifacts: 'id, artifact_id, attribute, kind, is_locked, is_unnecessary, keepFlag, evaluationScore, inventoryOrder',
    memos: 'id',
    conditions: 'id, listId, priority',
    settings: 'id'
});
db.version(3).stores({
    artifacts: 'id, artifact_id, attribute, kind, is_locked, is_unnecessary, keepFlag, discardFlag, evaluationScore, inventoryOrder'
});
db.version(4).stores({
    groups: 'id, order'
});
db.version(5).stores({
    upgradeLogs: '++id, timestamp',
    keepFlagSnapshot: 'id'
});
db.version(6).stores({
    artifacts: 'id, artifact_id, attribute, kind, is_locked, is_unnecessary, keepFlag, discardFlag, evaluationScore, inventoryOrder'
}).upgrade(async tx => {
    await tx.table('artifacts').toCollection().modify((artifact: AppArtifact) => {
        if (artifact.is_checked === undefined) artifact.is_checked = false;
    });
});

export { db };
