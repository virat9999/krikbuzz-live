const store = "snapshots";
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("krikbuzz", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function saved(
  value?: { seq: number },
  observed?: unknown,
): Promise<unknown> {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(store, value ? "readwrite" : "readonly");
      const table = tx.objectStore(store);
      const request = table.get("demo");
      request.onsuccess = () => {
        if (!value) return;
        const cursor = request.result?.seq;
        // Compare the previously seen cursor inside the write transaction.
        const unchanged =
          observed !== null &&
          typeof observed === "object" &&
          "seq" in observed &&
          observed.seq === cursor;
        if (!Number.isSafeInteger(cursor) || cursor <= value.seq || unchanged)
          table.put({ ...value, savedAt: Date.now() }, "demo");
      };
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
