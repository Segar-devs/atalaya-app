// Shim de expo-sqlite para la versión web: base de datos vacía en memoria.
// Permite renderizar la UI (historial y ajustes) sin SQLite nativo.

const db = {
  execAsync: async () => {},
  getAllAsync: async () => [],
  getFirstAsync: async () => null,
  runAsync: async () => ({ lastInsertRowId: 0, changes: 0 }),
  withTransactionAsync: async (fn) => {
    if (typeof fn === 'function') await fn();
  },
  closeAsync: async () => {},
};

export async function openDatabaseAsync() {
  return db;
}

export function openDatabaseSync() {
  return db;
}

export default { openDatabaseAsync, openDatabaseSync };
