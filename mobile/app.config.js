/**
 * app.json plus the one setting that comes from the environment: Google's iOS client id, turned into the address its
 * sign-in window returns through.
 */
module.exports = ({ config }) => {
  const ios = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  if (!ios) return config;
  const iosUrlScheme = `com.googleusercontent.apps.${ios.replace(/\.apps\.googleusercontent\.com$/, "")}`;
  return { ...config, plugins: [...config.plugins, ["@react-native-google-signin/google-signin", { iosUrlScheme }]] };
};
