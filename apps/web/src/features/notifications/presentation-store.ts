// The transaction makes a presentation claim atomic across same-origin tabs.
// It stores only message UUIDs and expiry timestamps.
export async function claimPresentation(messageId: string): Promise<boolean> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("probu-notification-presentations", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("claims");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction("claims", "readwrite");
      const store = tx.objectStore("claims");
      let claimed = false;
      const lookup = store.get(messageId);
      lookup.onsuccess = () => {
        if (Number(lookup.result ?? 0) > Date.now()) return;
        store.put(Date.now() + 15 * 60000, messageId);
        claimed = true;
      };
      const cursor = store.openCursor();
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (!row) return;
        if (Number(row.value) <= Date.now()) row.delete();
        row.continue();
      };
      tx.oncomplete = () => resolve(claimed);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function clearPresentations() {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("probu-notification-presentations", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("claims");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("claims", "readwrite");
      tx.objectStore("claims").clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
