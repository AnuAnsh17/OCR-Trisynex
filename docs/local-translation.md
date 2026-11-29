# Localization and local document-text translation

## Current support status

The language picker contains 26 language/script identifiers. A picker entry is not a claim of translation completeness. The initial catalog key milestone now has 296 nonempty UI strings, including 101 canonical field labels, in English, Hindi, Marathi, and Gujarati. The Hindi, Marathi, and Gujarati entries added or retained here are marked `needs_native_review`; they have not received independent native-speaker review and must not be represented as language-quality approved. The other 22 language/script options continue to use English fallback. `SmartUtilityI18n.auditCatalogs()` reports missing UI keys, field labels, English-identical values, and placeholder mismatches per locale.

All 101 field-label keys are populated in Hindi, Marathi, and Gujarati, but those translations require native-speaker review. The other 22 non-English options currently have no translated canonical field labels. Extracted local-language field-label mappings are not validated across real Marathi, Hindi, Gujarati, and Assamese bills. Unknown labels must retain their source wording and be reviewed.

RTL direction metadata exists for Urdu, Kashmiri Arabic, and Sindhi Arabic. It is not a substitute for browser visual QA. Font availability for scripts such as Ol Chiki and Meitei Mayek depends on the user's operating system/browser; the application does not bundle fonts.

## Catalog workflow

Catalogs are currently maintained in `frontend/i18n/catalogs.js`; locale metadata is in `frontend/i18n/languages.js`. English is the base catalog. Add translations using the same key set and preserve every `{placeholder}` exactly. `npm run test:frontend` includes catalog and dashboard checks. In a development browser, run `SmartUtilityI18n.auditCatalogs()` in the console to inspect coverage. Missing translations use English fallback and must not be described as translated.

To add a canonical field label, add its `field.<canonical.path>` English key and corresponding values to each reviewed catalog. Keep the source OCR label in the data model. For uncertain provider-specific vocabulary, preserve the original and flag it for review instead of guessing.

## Local free-text model

The backend contains an optional, lazy IndicTrans2 adapter. It loads only a checkpoint already present on disk; it never downloads model files or calls an external translation API. No checkpoint is bundled or configured in this repository, and real model inference has not been verified here. Consequently, document-text translation reports unavailable unless a compatible local checkpoint and optional dependencies are installed. The selector's static catalog and free-text translation status are separate.

IndicTrans2 is a candidate, not universal coverage. Upstream describes 22 scheduled Indian languages and several script variants, but a checkpoint's supported source/target script pairs must be checked against that exact checkpoint. The gated 320M distilled checkpoint is one possible size class; access terms, license, model files, runtime, and hardware requirements are subject to upstream and Hugging Face. Review the upstream instructions before deployment:

- [AI4Bharat IndicTrans2 repository](https://github.com/AI4Bharat/IndicTrans2)
- [IndicTrans2 Hugging Face interface](https://github.com/AI4Bharat/IndicTrans2/tree/main/huggingface_interface)
- [Indic-Indic distilled 320M model card](https://huggingface.co/ai4bharat/indictrans2-indic-indic-dist-320M)

The model is not a small frontend dependency. Plan for hundreds of megabytes of checkpoint data, Python/PyTorch/Transformers and IndicTransToolkit dependencies, and additional runtime memory. CPU inference may be slow; CUDA requires a compatible PyTorch/CUDA setup and sufficient GPU memory. This project does not assert latency or accuracy without running the selected checkpoint on target hardware.

After reviewing and accepting the model host's access terms, download the chosen model using the current Hugging Face CLI instructions. For a local directory, configure:

```powershell
$env:URJA_TRANSLATION_MODEL_PATH = "C:\models\indictrans2-indic-indic-dist-320M"
$env:URJA_TRANSLATION_DEVICE = "auto" # auto, cpu, or cuda
```

Optional adapter dependencies are listed in `requirements-translation.txt`. Install them into the same Python environment as the application. The application uses `local_files_only=True`; the checkpoint directory must already contain the model and tokenizer files. On first translation request, the model loads lazily. `auto` selects CUDA when PyTorch reports it available, otherwise CPU. Restart the application after changing the checkpoint path. Do not enable a pair unless that checkpoint supports its exact language/script codes.

The adapter currently requires a directory path in `URJA_TRANSLATION_MODEL_PATH` (no URL or implicit download). The core `requirements.txt` supplies PyTorch and Transformers; `requirements-translation.txt` supplies IndicTransToolkit. Defaults are `URJA_TRANSLATION_DEVICE=auto`, `URJA_TRANSLATION_MODEL_VERSION=indictrans2-local`, `URJA_TRANSLATION_BATCH_SIZE=4`, and `URJA_TRANSLATION_MAX_NEW_TOKENS=256`. Inference uses 4 beams, float16 on CUDA and float32 on CPU. A `cuda` request falls back to CPU when CUDA is unavailable; inspect `/api/translation/status` for requested and active device. Model loading duration, peak memory, and latency have not been measured because no checkpoint is present.

## API and privacy

- `GET /api/translation/status` reports whether a local checkpoint is configured/available and whether the provider is local-only.
- `POST /api/translate` accepts a bounded batch of texts, explicit source/target locale IDs, and optional protected values. `auto` source detection is not implemented; choose an explicit supported source. Unsupported pairs and unavailable models return the original text with `translated: false` and a reason.
- `POST /api/translation/unload` clears the in-memory cache and unloads the model.

The service uses a bounded process-local LRU cache keyed by model version, source locale, target locale, and protected text. Protected values are replaced before inference and restored only for the request; the cache stores placeholder-form output, not those customer values. The frontend disables its own translation cache for extracted evidence. Keep the API bound to a trusted local interface and do not register a remote provider for bill data.

## Verification

Run the translation tests with `python -m unittest tests.test_translation -v`, and the full backend suite with `python -m unittest discover tests`. The tests use a fake local provider; they verify API behavior and safety handling, not IndicTrans2 translation quality or checkpoint compatibility. A real model requires a separately provisioned checkpoint and manual language-pair review.
