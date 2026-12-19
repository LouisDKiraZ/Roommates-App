import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

// Persists the server-issued JWT — it's a real secret now (unlike the
// plain userId this used to store for the on-device-only version of the
// app), so on iOS/Android it lives in the secure keychain/keystore via
// expo-secure-store. expo-secure-store has no web implementation at all
// (its web module is an empty stub — there's no OS keychain in a
// browser), so web falls back to AsyncStorage, same as before.
// expo-secure-store keys may only contain alphanumerics, ".", "-", "_".
const SESSION_KEY = "roomly.session.token";

export function getSession(): Promise<string | null> {
  return Platform.OS === "web"
    ? AsyncStorage.getItem(SESSION_KEY)
    : SecureStore.getItemAsync(SESSION_KEY);
}

export function setSession(token: string): Promise<void> {
  return Platform.OS === "web"
    ? AsyncStorage.setItem(SESSION_KEY, token)
    : SecureStore.setItemAsync(SESSION_KEY, token);
}

export function clearSession(): Promise<void> {
  return Platform.OS === "web"
    ? AsyncStorage.removeItem(SESSION_KEY)
    : SecureStore.deleteItemAsync(SESSION_KEY);
}
