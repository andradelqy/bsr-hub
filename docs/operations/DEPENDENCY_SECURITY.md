# Dependency security - BSR Hub

Last reviewed: 18 November 2026.

## Runtime dependencies

`npm audit --omit=dev --audit-level=low` returned zero vulnerabilities during the release-readiness review.

## Build-toolchain advisory

The full development dependency audit reports nine High findings that resolve to the same transitive dependency chain and advisory: `picomatch@4.0.7` via Electron Builder -> app-builder-lib -> @electron/rebuild -> node-gyp -> tinyglobby/fdir.

The advisory GHSA-fc5q-39xc-vjpf / CVE-2026-112366 describes a ReDoS condition for crafted repeated extglob patterns. The GitHub advisory and OSV records consulted on 18 November 2026 do not identify a confirmed patched release. Do not claim that this finding is fixed by changing to another version unless the vendor/advisory publishes a verified fixed version.

Current treatment:
- picomatch is in the development/build dependency tree, not the packaged runtime dependency set;
- the BSR build uses fixed project-owned file patterns and does not accept player-supplied glob expressions;
- the runtime dependency audit is a mandatory release gate and currently reports zero findings;
- the full audit remains visible in CI. The current quality workflow fails on Critical findings while the known High advisory remains documented;
- re-check the advisory, transitive dependency tree and Electron Builder compatibility before every release.

This is a documented residual build-chain risk, not a claim that all dependencies are vulnerability-free. Do not run `npm audit fix --force` blindly: npm proposed a breaking downgrade of Electron Builder during this review. Validate the entire build and installer after any dependency override or upgrade.

## Separate incident

The historical Back4App REST API Key exposure is a separate production-credential incident. It is intentionally not changed by this release-hardening branch, at the owner's request. The key must continue to be treated as compromised until it is revoked and replaced in Back4App.
