import type { Draft } from './pipa-types';
let open: Promise<IDBDatabase> | null = null;
function database() {
  if (!open)
    open = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('suma-pipas-rascunhos-v1', 1);
      request.onupgradeneeded = () => {
        request.result
          .createObjectStore('drafts', { keyPath: 'key' })
          .createIndex('account', 'user_id');
      };
      request.onsuccess = () => {
        request.result.onversionchange = () => {
          request.result.close();
          open = null;
        };
        resolve(request.result);
      };
      request.onerror = () => {
        open = null;
        reject(
          Error(
            'O aparelho não permitiu guardar o rascunho. Mantenha o formulário aberto e confira o espaço disponível.',
          ),
        );
      };
      request.onblocked = () =>
        reject(Error('Feche outras abas do sistema para liberar os rascunhos.'));
    });
  return open;
}
export const draftKey = (userId: string, id: string) => userId + ':' + id;
export async function putDraft(draft: Draft) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('drafts', 'readwrite'),
      store = tx.objectStore('drafts');
    const get = store.get(draft.key);
    get.onsuccess = () => {
      const current = get.result as Draft | undefined;
      if (!current || current.modified <= draft.modified) store.put(draft);
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(Error('Não foi possível guardar o rascunho. Confira o espaço do aparelho.'));
    tx.onabort = () => reject(Error('O rascunho não foi gravado. Mantenha o formulário aberto.'));
  });
}
export async function listDrafts(userId: string) {
  const db = await database();
  return new Promise<Draft[]>((resolve, reject) => {
    const req = db
      .transaction('drafts', 'readonly')
      .objectStore('drafts')
      .index('account')
      .getAll(IDBKeyRange.only(userId));
    req.onsuccess = () => resolve((req.result as Draft[]).sort((a, b) => b.modified - a.modified));
    req.onerror = () => reject(Error('Não foi possível consultar os rascunhos deste aparelho.'));
  });
}
export async function removeDraft(key: string, expectedModified?: number) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('drafts', 'readwrite'),
      store = tx.objectStore('drafts');
    const get = store.get(key);
    get.onsuccess = () => {
      if (expectedModified === undefined || get.result?.modified === expectedModified)
        store.delete(key);
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(
        Error(
          'O atendimento foi salvo, mas o rascunho local não pôde ser removido. Atualize para conferir.',
        ),
      );
  });
}
export async function markDraftError(key: string, expectedModified: number, error: string) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('drafts', 'readwrite'),
      store = tx.objectStore('drafts'),
      get = store.get(key);
    get.onsuccess = () => {
      const current = get.result as Draft | undefined;
      if (current?.modified === expectedModified)
        store.put({ ...current, state: 'error', error, modified: Date.now() });
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(Error('Não foi possível atualizar o rascunho.'));
  });
}
