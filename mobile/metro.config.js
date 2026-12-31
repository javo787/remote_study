const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

/**
 * The app runs some of the site's own code from ../src (card scheduling, translations, types), so that a card comes
 * back on the same day on the phone and on the server. `@/` means ../src, as it does in the site.
 */
const config = getDefaultConfig(__dirname);
const shared = path.resolve(__dirname, "../src");
config.watchFolders = [...(config.watchFolders ?? []), shared];

config.resolver.resolveRequest = (context, moduleName, platform) => {
  // The one exception: dates are worked out without Intl on phones (see the shim).
  if (moduleName === "@/lib/date") return context.resolveRequest(context, path.join(__dirname, "src/shims/date"), platform);
  if (moduleName.startsWith("@/")) return context.resolveRequest(context, path.join(shared, moduleName.slice(2)), platform);
  // Packages used by the shared files come from this folder: the site's node_modules is not installed when building.
  const bare = !moduleName.startsWith(".") && !path.isAbsolute(moduleName);
  if (bare && context.originModulePath.startsWith(shared + path.sep)) {
    return context.resolveRequest({ ...context, originModulePath: path.join(__dirname, "package.json") }, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
