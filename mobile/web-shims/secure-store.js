// Shim de expo-secure-store para la versión web (localStorage).
const PREFIX = 'atalaya.secure.';

export async function getItemAsync(key) {
  return window.localStorage.getItem(PREFIX + key);
}

export async function setItemAsync(key, value) {
  window.localStorage.setItem(PREFIX + key, value);
}

export async function deleteItemAsync(key) {
  window.localStorage.removeItem(PREFIX + key);
}

export async function isAvailableAsync() {
  return true;
}

export default { getItemAsync, setItemAsync, deleteItemAsync, isAvailableAsync };
