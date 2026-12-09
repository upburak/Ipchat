import { test } from 'node:test';
import assert from 'node:assert/strict';

// Gruptan çıkarılma ya da grubun silinmesi (group:removed): grup listeden düşer, açık sohbet ise kapanır.
test('removeGroup: grubu listeden kaldırır; açıksa sohbeti kapatır; başka sohbete dokunmaz', async () => {
  const { useStore } = await import('../src/state/store.js');
  const s = useStore.getState();
  s.upsertGroup({ id: 1, name: 'A', members: [] });
  s.upsertGroup({ id: 2, name: 'B', members: [] });
  s.setActiveConversation({ type: 'group', id: 1, name: 'A' });
  useStore.getState().removeGroup(2);
  assert.deepEqual(useStore.getState().groups.map((g) => g.id), [1]);
  assert.equal(useStore.getState().activeConversation.id, 1);
  useStore.getState().removeGroup(1);
  assert.deepEqual(useStore.getState().groups, []);
  assert.equal(useStore.getState().activeConversation, null);
  // Aynı sayı bir kullanıcı sohbetiyse kapanmaz.
  useStore.getState().setActiveConversation({ type: 'user', id: 1, name: 'U' });
  useStore.getState().removeGroup(1);
  assert.equal(useStore.getState().activeConversation.id, 1);
});
