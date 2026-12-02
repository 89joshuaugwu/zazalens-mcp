# Publishing a Zaza Lens MCP release

The published 1.5.0 registry metadata does not advertise a provenance attestation. The following workflow applies to a future version.

1. The npm package owner opens the trusted publisher settings for `zazalens-mcp`, chooses GitHub Actions, and enters owner `89joshuaugwu`, repository `zazalens-mcp`, and workflow filename `publish.yml`. This workflow uses a short-lived identity and requires no stored npm token.
2. Update the version in package.json, review the packed files, and run the test suite. From an independent consumer directory, check the packed package with npm and smoke-test the target client. Review the website's pinned release before advertising it.
3. Merge the reviewed change. When ready to publish, create a stable GitHub Release tagged `v<package version>` at that reviewed commit. The publish workflow reruns the Windows and Linux tests, checks the tag, and requests provenance from npm. Publishing an already-used version fails.
4. Inspect the version, tarball integrity, provenance link and repository commit on the npm package page. Test the version-pinned doctor command from a clean consumer directory before updating the website's published-version constant.

[Official npm trusted publishing instructions](https://docs.npmjs.com/trusted-publishers/)
