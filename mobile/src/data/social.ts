import * as AppleAuthentication from "expo-apple-authentication";
import { CryptoDigestAlgorithm, digestStringAsync, randomUUID } from "expo-crypto";
import { GoogleAuthProvider, OAuthProvider, signInWithCredential, type Auth } from "firebase/auth";
import { Platform, TurboModuleRegistry } from "react-native";

/**
 * Google and Apple sign-in with the phone's own windows. Firebase gets their proof of identity, as it does on the
 * site, so it is the same account in both places.
 */

// Public ids from Google Cloud (see README). Without them there is no Google button.
const WEB_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
const IOS_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

type GoogleModule = typeof import("@react-native-google-signin/google-signin");

/** Null where Google sign-in is not set up, or its native part is missing (Expo Go): importing it there would crash. */
export const google: GoogleModule | null =
  WEB_ID && (Platform.OS !== "ios" || IOS_ID) && TurboModuleRegistry.get("RNGoogleSignin")
    ? (require("@react-native-google-signin/google-signin") as GoogleModule)
    : null;

google?.GoogleSignin.configure({ webClientId: WEB_ID, iosClientId: IOS_ID });

/** Apple's own window exists on iPhone and iPad only. */
export const appleAvailable = (): Promise<boolean> => (Platform.OS === "ios" ? AppleAuthentication.isAvailableAsync() : Promise.resolve(false));

/** Returns quietly when the person closes the window; throws when Google or Firebase refuse. */
export async function signInWithGoogle(auth: Auth): Promise<void> {
  if (!google) return;
  if (Platform.OS === "android") await google.GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const response = await google.GoogleSignin.signIn();
  if (response.type === "cancelled") return;
  if (!response.data.idToken) throw new Error("Google returned no id token");
  await signInWithCredential(auth, GoogleAuthProvider.credential(response.data.idToken));
}

export async function signInWithApple(auth: Auth): Promise<void> {
  // Apple puts the hash into its token; Firebase gets the original and checks that the two match.
  const rawNonce = `${randomUUID()}${randomUUID()}`;
  const nonce = await digestStringAsync(CryptoDigestAlgorithm.SHA256, rawNonce);
  let idToken: string | null;
  try {
    ({ identityToken: idToken } = await AppleAuthentication.signInAsync({ requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL], nonce }));
  } catch (error) {
    if ((error as { code?: string }).code === "ERR_REQUEST_CANCELED") return;
    throw error;
  }
  if (!idToken) throw new Error("Apple returned no id token");
  await signInWithCredential(auth, new OAuthProvider("apple.com").credential({ idToken, rawNonce }));
}

/** So the next person on this phone is asked which Google account to use. */
export const forgetGoogle = (): void => void google?.GoogleSignin.signOut().catch(() => {});
