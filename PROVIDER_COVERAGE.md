# Zaza Lens — provider coverage and verification research

Updated 2026-12-02. This is a *file evidence inspector*, not a universal model classifier.

## What the current release can say

- **Image metadata:** Reads supported PNG text chunks, JPEG comments/XMP, WebP XMP and selected EXIF fields, including names, generation parameters, workflow snippets and IPTC AI-source indicators. Text may mention *any* tool, but the mention may be user-editable or merely quoted. Image tags are not proof of authorship.
- **C2PA:** Recognizes certain manifest/container markers. Does NOT validate the manifest signature, identify the verified signer or infer the model; do not label a detected marker as a verified credential.
- **Images:** PNG/JPEG/WebP only. An image with only non-editable markers shows an original preview plus an explanation, **not** a fake cleaned copy.
- **Text:** Detects selected hidden Unicode formatting characters; they are not equivalent to probabilistic text watermarks.
- **Cleanup:** Selective metadata-only cleanup in a new file, preserving pixels. It does not find or remove SynthID or other invisible pixel watermarks. Signed provenance could be invalidated after edits.

## Provider-aware review (not universal detection)

| Tool or ecosystem | Evidence Zaza Lens may read | What is NOT locally established | Independent check |
| --- | --- | --- | --- |
| Google Gemini, Imagen, Nano Banana | Explicit names and relevant metadata if included; C2PA marker presence | SynthID watermark detection or genuine Google-issued signature | https://gemini.google.com/ (Google AI verification); https://deepmind.google/models/synthid/ |
| OpenAI ChatGPT, GPT Image, DALL·E | Tool names, XMP metadata or C2PA marker presence | OpenAI issued provenance or watermark (without its own verifier) | https://openai.com/research/verify/ |
| Adobe Firefly | Explicit generator name and C2PA marker presence | Signed Firefly provenance without C2PA validation | https://contentcredentials.org/verify |
| Microsoft Designer / Paint Image Creator | Explicit software name and C2PA marker presence | Trustworthiness of the signature without validation | https://contentcredentials.org/verify |
| Midjourney | Explicit metadata hints if retained | Validity of its service-backed image ID | https://midjourney.com/verify |
| Stable Diffusion, AUTOMATIC1111, ComfyUI, InvokeAI, Fooocus, FLUX, DreamStudio | PNG parameters, workflow snippets, program names if retained | That missing metadata means the picture is not generated | No universal authoritative verifier |
| Ideogram, Leonardo AI, Recraft, Runway, Grok Imagine, Canva, Krea, others | Explicit names in readable metadata if present | The provider, exact model, or generation status in the absence of evidence | Provider policies differ; avoid a generic watermark claim |

This table names products for coverage, not because every output from those products carries a particular marker. Export routes and versions vary. A found provider string is an **editable claim** unless independently verified.

## Roadmap

1. **Current** — always-visible image preview, explain why a detected marker has no safe cleanup, better explicit name recognition, links to independent verification services, test coverage.
2. **Next** — integrate the maintained browser C2PA validation library `c2pa-web` and expose validation status (trusted, valid, invalid, absent) separately from metadata clues; respect user privacy and WASM deployment requirements.
3. **Future / opt-in** — provider verification API integrations only where APIs, permissions and budgets permit. Never claim a universal SynthID or Midjourney pixel decoder without one. For text, independent authorship classifiers require validation and careful false-positive communication.

## Primary references

- Google AI verification help: https://support.google.com/gemini/answer/16722517?hl=en
- Google SynthID / Detector: https://deepmind.google/models/synthid/ ; https://blog.google/innovation-and-ai/models-and-research/google-deepmind/synth-id-ai-content/
- OpenAI provenance notes: https://help.openai.com/en/articles/8912793-provenance-signals-in-content-processed-by-openai-tools
- Adobe Firefly Content Credentials: https://helpx.adobe.com/firefly/web/get-started/learn-the-basics/content-credentials-overview.html
- Microsoft Designer C2PA: https://support.microsoft.com/en-us/designer/frequently-asked-questions-about-microsoft-designer
- Midjourney image verification: https://docs.midjourney.com/hc/en-us/articles/48207461163661-Content-Authenticity
- AUTOMATIC1111 generation parameters: https://github.com/AUTOMATIC1111/stable-diffusion-webui/wiki/Features
- C2PA JS SDK: https://opensource.contentauthenticity.org/docs/c2pa-js/
- Official C2PA verify tool: https://contentcredentials.org/verify

## Current technical findings from the Gemini screenshot

The screenshot shows a JPEG APP11 block containing a recognizable C2PA manifest-store UUID. The app correctly marks this as **unverified**, not as a verified Gemini signature. A filename beginning with `Gemini_Generated_Image` is only a filename. When no supported removable block exists, a modified image is *not* produced. The website should display an automatic preview of the original and explain this clearly.

Google's SynthID is a separate embedded content watermark. A C2PA UUID by itself cannot establish SynthID presence. Google describes Gemini-based checks and a SynthID Detector; OpenAI describes a verification portal and Content Provenance API for supported OpenAI signals. These services test their supported signals and are not universal classifiers.

Official references (checked 2026-12-02):
- https://deepmind.google/models/synthid/
- https://openai.com/research/verify/
- https://developers.openai.com/api/docs/guides/content-provenance
- https://docs.midjourney.com/hc/en-us/articles/48207461163661-Content-Authenticity
- https://opensource.contentauthenticity.org/docs/c2pa-js/

### Reading structured MCP evidence

Image inspection includes a `provenance` object. Its `marker` distinguishes a recognized C2PA manifest-store UUID, a generic container, and no supported marker found. `signature`, `signer`, `asset_binding`, and `watermarks` each report `not_checked`. This summary considers all inspected fields, including fields beyond the first 150 returned findings.

Readable PNG fields explicitly named Generator or Generator Name can contain any provider or model name. Their `declaration` records the literal value as `self_reported`. Software and CreatorTool fields identify the named application, which could be an ordinary editor. Unknown tool names in these fields remain visible. Compressed values that could not be decoded yield no declaration. Evidence previews are bounded, and the parser covers selected embedded metadata only.

### Experimental standalone verifier adapter

To try the adapter with your own trusted installation of the official `c2patool` binary, set `ZAZA_C2PATOOL` to its absolute executable path and run `node mcp/verify-local.mjs /absolute/path/to/image.jpg`. This command is local-only and opt-in. The MCP server does not advertise it. There is no bundled executable or trust-list download.

The adapter copies at most 8 MiB to a private temporary directory, invokes the verifier without a shell, requests embedded-manifest verification and disables remote manifest retrieval and live OCSP fetching. It discards the copy afterward. These settings restrict verifier features; they are not an operating-system network sandbox. Sidecar manifests and custom trust-list files beside the source image are outside this mode. The subprocess has a 12-second time limit and 2 MiB output limit. A missing utility yields `unavailable`. A failed command, unsupported report schema or unreadable result yields `indeterminate`. Only explicit `Trusted` output is reported as trusted by the local verifier. An explicit `Invalid` state remains invalid.

On 2026-12-02 the adapter ran against the official Linux x86-64 c2patool 0.29.0 release, whose archive matched the release SHA-256 digest. The upstream c2pa-rs signed fixture `sdk/tests/fixtures/C.jpg` (SHA-256 `a2d14755db55de67a47c04090340d8266e892367be4104a45626d7a6fa6e9ffd`) returned `Valid`, `claimSignature.validated` and `assertion.dataHash.match`. Its signer was untrusted with the adapter's settings. Changing one byte in the JPEG's JFIF header produced `Invalid` and `assertion.dataHash.mismatch`, even though the claim's own signature still validated. This test covers a signed JPEG and its modified copy, not every format or trust chain. The default inspector continues to report signatures as unchecked.

Official command and report references: https://github.com/contentauth/c2patool/blob/main/docs/usage.md and https://opensource.contentauthenticity.org/docs/manifest/reading/manifest-validation/
