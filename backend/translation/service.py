"""Bounded process-local translation cache and protected-value handling."""

from __future__ import annotations

import hashlib
import re
from collections import OrderedDict
from typing import Any

from backend.translation.language_codes import model_language_code
from backend.translation.provider import IndicTrans2Provider, TranslationUnavailable


_EMAIL = re.compile(r"(?<![\w.+-])[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}(?![\w.-])")
_CURRENCY = re.compile(r"(?<!\w)(?:₹|INR\s*|Rs\.?\s*)\s*-?\d[\d,]*(?:\.\d+)?", re.IGNORECASE)
_GSTIN = re.compile(r"\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]\b", re.IGNORECASE)
_LONG_NUMBER = re.compile(r"(?<!\w)\d[\d\s().+-]{5,}\d(?!\w)")


def protect_values(text: str, values: list[str] | None = None) -> tuple[str, dict[str, str]]:
    protected: dict[str, str] = {}
    counter = 0

    def replace(match: re.Match[str]) -> str:
        nonlocal counter
        token = f"URJAPROTECTEDTOKEN{counter:04d}X"
        protected[token] = match.group(0)
        counter += 1
        return token

    candidates = sorted({value for value in (values or []) if isinstance(value, str) and len(value.strip()) >= 2}, key=len, reverse=True)
    for value in candidates:
        text = re.sub(re.escape(value), replace, text, flags=re.IGNORECASE)
    for pattern in (_EMAIL, _GSTIN, _CURRENCY, _LONG_NUMBER):
        text = pattern.sub(replace, text)
    return text, protected


def restore_values(text: str, protected: dict[str, str]) -> str | None:
    for token, value in protected.items():
        if text.count(token) != 1:
            return None
        text = text.replace(token, value)
    return text


class TranslationService:
    def __init__(self, provider: IndicTrans2Provider | None = None, cache_size: int = 2048):
        self.provider = provider or IndicTrans2Provider()
        self.cache_size = max(0, cache_size)
        self._cache: OrderedDict[str, str] = OrderedDict()

    def status(self) -> dict[str, Any]:
        return {**self.provider.status(), "cache_entries": len(self._cache), "cache_limit": self.cache_size}

    def translate(self, texts: list[str], source_language: str, target_language: str, protected_values: list[str] | None = None) -> dict[str, Any]:
        if not model_language_code(source_language) or not model_language_code(target_language):
            return self._fallback(texts, source_language, target_language, "unsupported_language_pair")
        if not self.provider.status().get("model_path_exists"):
            return self._fallback(texts, source_language, target_language, "model_unavailable")

        masked: list[str] = []
        protections: list[dict[str, str]] = []
        keys: list[str] = []
        outputs: list[str | None] = [None] * len(texts)
        missing_indexes: list[int] = []
        for index, text in enumerate(texts):
            candidate, protected = protect_values(text, protected_values)
            protections.append(protected)
            key_payload = "\0".join((self.provider.model_version, source_language, target_language, candidate))
            key = hashlib.sha256(key_payload.encode("utf-8")).hexdigest()
            keys.append(key)
            if key in self._cache:
                self._cache.move_to_end(key)
                restored = restore_values(self._cache[key], protected)
                if restored is not None:
                    outputs[index] = restored
                    continue
            masked.append(candidate)
            missing_indexes.append(index)

        if masked:
            try:
                translated = self.provider.translate_batch(masked, source_language, target_language)
            except TranslationUnavailable as error:
                return self._fallback(texts, source_language, target_language, "model_unavailable", str(error))
            except Exception as error:
                return self._fallback(texts, source_language, target_language, "provider_error", type(error).__name__)
            if len(translated) != len(missing_indexes):
                return self._fallback(texts, source_language, target_language, "invalid_provider_response")
            for index, candidate in zip(missing_indexes, translated):
                if not isinstance(candidate, str):
                    outputs[index] = None
                    continue
                restored = restore_values(candidate, protections[index])
                if restored is None:
                    outputs[index] = None
                    continue
                outputs[index] = restored
                if self.cache_size:
                    # Only placeholder text is retained; protected personal values stay request-local.
                    self._cache[keys[index]] = candidate
                    self._cache.move_to_end(keys[index])
                    while len(self._cache) > self.cache_size:
                        self._cache.popitem(last=False)
        result = []
        for original, value in zip(texts, outputs):
            result.append({"text": value, "translated": True} if value and value != original else {"text": original, "translated": False, "reason": "translation_not_preserved" if value is None else "no_translation"})
        return {"translations": result, "source_language": source_language, "target_language": target_language, "model_version": self.provider.model_version}

    def _fallback(self, texts: list[str], source: str, target: str, reason: str, detail: str | None = None) -> dict[str, Any]:
        translations = [{"text": text, "translated": False, "reason": reason} for text in texts]
        response = {"translations": translations, "source_language": source, "target_language": target, "model_version": self.provider.model_version}
        if detail:
            response["detail"] = detail
        return response

    def clear_cache(self) -> None:
        self._cache.clear()

    def unload(self) -> None:
        self.clear_cache()
        self.provider.unload()
