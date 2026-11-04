---
name: Clerk package maturity
description: Why the dependency resolver may need compatible mature Clerk versions.
---
Clerk packages can declare minimum versions released inside pnpm's minimum-release-age window. Pinning just the direct Express package may not fix this because its backend dependency can resolve to a newer, incompatible release.

**Why:** Installing the latest Express SDK and then an older Express SDK both failed through different transitive dependencies. A compatible mature shared/backend pair resolved installation without weakening the package safety policy.

**How to apply:** When updating Clerk, check the whole Express/backend/shared version family and React peer ranges. Keep release-age protections; do not add exclusions merely to install a release too early. Remove old pins when a compatible mature family is available.
