# Public release checklist

This preview is private. package.json sets private to true and uses UNLICENSED.
MIT is the planned license for the future open-source release.

- Confirm the copyright holder, review example assets and third-party terms, and add the MIT
  license text with the correct year and holder when authorized to release. Set license to MIT.
- Check the npm name and publisher permissions. Confirm repository visibility and update
  documentation, repository metadata and registry homepage for the public location.
- Run npm test and node scripts/verify-package.js on Node 22.18 or newer.
- Audit npm pack --dry-run for private data, histories, exports and unintended files.
- Only after the release decision, remove the private guard. Use an authenticated maintainer
  or trusted publishing workflow, then verify a clean npx install against the published version.
