"""Lazy, local-files-only IndicTrans2 inference adapter.

No model or tokenizer is loaded during application startup. Set
URJA_TRANSLATION_MODEL_PATH to a locally downloaded IndicTrans2 checkpoint to
enable inference. The application never downloads model files.
"""

from __future__ import annotations

import os
from pathlib import Path
from threading import RLock
from typing import Any

from backend.translation.language_codes import model_language_code


class TranslationUnavailable(RuntimeError):
    pass


class IndicTrans2Provider:
    def __init__(self, model_path: str | None = None, device: str | None = None):
        self.model_path = model_path if model_path is not None else os.getenv("URJA_TRANSLATION_MODEL_PATH", "")
        self.requested_device = device or os.getenv("URJA_TRANSLATION_DEVICE", "auto").lower()
        self.model_version = os.getenv("URJA_TRANSLATION_MODEL_VERSION", "indictrans2-local")
        self.max_batch_size = max(1, int(os.getenv("URJA_TRANSLATION_BATCH_SIZE", "4")))
        self.max_new_tokens = max(16, int(os.getenv("URJA_TRANSLATION_MAX_NEW_TOKENS", "256")))
        self._model: Any = None
        self._tokenizer: Any = None
        self._processor: Any = None
        self._torch: Any = None
        self._device: str | None = None
        self._lock = RLock()

    def status(self) -> dict[str, Any]:
        configured = bool(self.model_path)
        exists = bool(configured and Path(self.model_path).is_dir())
        return {
            "status": "ready" if self._model is not None else "configured_unloaded" if exists else "translation_unavailable",
            "available": self._model is not None,
            "model_configured": configured,
            "model_path_exists": exists,
            "model_version": self.model_version,
            "requested_device": self.requested_device,
            "active_device": self._device,
            "local_only": True,
            "supported_language_codes": sorted(model_language_code(locale) for locale in ("en", "as", "bn", "brx", "doi", "gu", "hi", "kn", "ks-Arab", "ks-Deva", "kok", "mai", "ml", "mni-Mtei", "mni-Beng", "mr", "ne", "or", "pa", "sa", "sat", "sd-Arab", "sd-Deva", "ta", "te", "ur")),
        }

    def _load(self) -> None:
        if self._model is not None:
            return
        with self._lock:
            if self._model is not None:
                return
            if not self.model_path:
                raise TranslationUnavailable("No local translation checkpoint is configured.")
            checkpoint = Path(self.model_path).expanduser().resolve()
            if not checkpoint.is_dir():
                raise TranslationUnavailable("The configured local translation checkpoint directory does not exist.")
            try:
                import torch
                from transformers import AutoModelForSeq2SeqLM, AutoTokenizer
                from IndicTransToolkit.processor import IndicProcessor
            except ImportError as error:
                raise TranslationUnavailable("Install the optional IndicTrans2 dependencies to enable local translation.") from error

            if self.requested_device not in {"auto", "cpu", "cuda"}:
                raise TranslationUnavailable("URJA_TRANSLATION_DEVICE must be auto, cpu, or cuda.")
            if self.requested_device == "cuda" and torch.cuda.is_available():
                device = "cuda"
            elif self.requested_device == "cpu" or not torch.cuda.is_available():
                device = "cpu"
            else:
                device = "cuda"
            dtype = torch.float16 if device == "cuda" else torch.float32
            try:
                tokenizer = AutoTokenizer.from_pretrained(str(checkpoint), trust_remote_code=True, local_files_only=True)
                model = AutoModelForSeq2SeqLM.from_pretrained(
                    str(checkpoint), trust_remote_code=True, local_files_only=True,
                    low_cpu_mem_usage=True, torch_dtype=dtype,
                )
                model.to(device)
                model.eval()
                processor = IndicProcessor(inference=True)
            except Exception as error:
                raise TranslationUnavailable(f"Could not load the local translation checkpoint: {type(error).__name__}.") from error
            self._torch, self._tokenizer, self._model, self._processor, self._device = torch, tokenizer, model, processor, device

    def translate_batch(self, texts: list[str], source_language: str, target_language: str) -> list[str]:
        source_code = model_language_code(source_language)
        target_code = model_language_code(target_language)
        if not source_code or not target_code:
            raise TranslationUnavailable("The selected language or script pair is unsupported.")
        self._load()
        outputs: list[str] = []
        for start in range(0, len(texts), self.max_batch_size):
            batch = texts[start:start + self.max_batch_size]
            prepared = self._processor.preprocess_batch(batch, src_lang=source_code, tgt_lang=target_code)
            inputs = self._tokenizer(prepared, truncation=True, padding="longest", return_tensors="pt", return_attention_mask=True).to(self._device)
            with self._torch.inference_mode():
                generated = self._model.generate(**inputs, use_cache=True, min_length=0, max_new_tokens=self.max_new_tokens, num_beams=4, num_return_sequences=1)
            decoded = self._tokenizer.batch_decode(generated, skip_special_tokens=True, clean_up_tokenization_spaces=True)
            outputs.extend(self._processor.postprocess_batch(decoded, lang=target_code))
            del inputs, generated
            if self._device == "cuda":
                self._torch.cuda.empty_cache()
        return outputs

    def unload(self) -> None:
        with self._lock:
            self._model = self._tokenizer = self._processor = None
            if self._torch is not None and self._device == "cuda":
                self._torch.cuda.empty_cache()
            self._device = None
