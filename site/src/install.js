// The no-Node installer that timsrobot.com/install.sh serves (index.js): `curl -fsSL https://timsrobot.com/install.sh | sh`.
// Made by scripts/release.js (installModule) for each release from scripts/install.sh: that release's package and
// TRIF's own Node, each with its SHA-256 pinned in the script, which checks both before it runs anything. It
// changes only with a commit here and a deploy of the site, never with a file uploaded to a GitHub release.
// null: no release has made one yet, and the address is a 404.
export const INSTALL_VERSION = null;
export const INSTALL_SH = null;
