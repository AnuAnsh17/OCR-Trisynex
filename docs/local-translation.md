# Local translation provider setup

The interface uses checked-in catalogs when a catalog exists. The current catalog coverage is English plus partial Hindi, Marathi, and Gujarati. Those Indic catalogs each have 92 of 263 keys missing and use the English fallback for them. Other selectable languages currently use the English fallback; the selector marks that fallback and its language registry does not imply translated UI coverage.

The tracked API bill fixture contains one Hindi/English mixed OCR field label, while its other evidence labels are English. It does not contain extracted Marathi, Gujarati, or Assamese field labels. Therefore cross-language label mapping for those three languages has not been validated against actual extracted labels and remains a review item; the UI preserves the original label and flags unmapped Indic-script labels for review.

OCR text translation is an optional, separate local provider. With no provider registered, the UI keeps showing the original OCR label and text. The provider API only accepts providers explicitly registered with `local: true`; there is no hosted translation endpoint or cloud fallback.

## IndicTrans2 option

IndicTrans2 is a candidate local model family, not currently bundled or configured by this application. The official project documents support for 22 scheduled Indian languages and multiple script variants. Its Hugging Face interface requires Python, PyTorch/Transformers and the project's tokenizer toolkit; checkpoints are large (the documented families include 200M/320M distilled models and 1B models). Review the current upstream requirements and model license before deployment:

- [AI4Bharat IndicTrans2 repository and language codes](https://github.com/AI4Bharat/IndicTrans2)
- [Official Hugging Face interface instructions](https://github.com/AI4Bharat/IndicTrans2/tree/main/huggingface_interface)

The upstream repository's documented Fairseq setup is below (use a Linux/WSL environment for its `source` installation script). Create an isolated environment, install IndicTrans2, download a compatible checkpoint from the upstream model table, then initialize the model from that local checkpoint path:

```sh
git clone https://github.com/AI4Bharat/IndicTrans2
cd IndicTrans2
python3 -m venv .venv
. .venv/bin/activate
source install.sh
python -c 'from inference.engine import Model; model = Model("/absolute/path/to/checkpoint", model_type="fairseq"); print(model.batch_translate(["नमूना"], "hin_Deva", "eng_Latn"))'
```

Use the matching language codes and script variant from the upstream language table. Check current checkpoint download and hardware requirements before installation. The application does not invoke these commands automatically, and loading a model in the OCR process has not been tested for CPU latency or GPU memory contention. To enable a local model, run it on the same device or behind a loopback-only process, then adapt its batch inference function to this API:

```js
SmartUtilityI18n.registerTranslationProvider("indictrans2", {
  local: true,
  modelVersion: "<checkpoint-version>",
  translateBatch: async (texts, { source, target, signal }) => {
    // UI locale ids are "en", "hi", etc.; map them with
    // SmartUtilityI18n.getTranslationLanguageCode(id) before model inference.
    // Return [{ text, translated: true }, ...].
  }
});
```

The current provider interface deliberately returns the original text when a provider is unavailable or errors. Translation results are cached by model version, source language, target language, and exact input text. Extracted values, account identifiers, and the stored OCR response are never sent to the provider by the dashboard's evidence toggle; it only submits OCR source labels and text when a provider is configured.

Before enabling the provider, verify script-code handling against the checkpoint's published list. In particular, preserve the selected Kashmiri, Manipuri, and Sindhi script variants and Urdu's right-to-left display. Unrecognized language/script pairs should remain untranslated and be flagged for review rather than silently normalized.
