import unittest

from backend.translation.language_codes import model_language_code
from backend.translation.provider import IndicTrans2Provider
from backend.translation.service import TranslationService, protect_values, restore_values
from fastapi.testclient import TestClient
from backend.main import app


class FakeProvider:
    model_version = "fake-v1"

    def __init__(self):
        self.calls = 0

    def status(self):
        return {"status": "ready", "available": True, "model_path_exists": True}

    def translate_batch(self, texts, source_language, target_language):
        self.calls += 1
        return [f"अनुवाद: {text}" for text in texts]

    def unload(self):
        pass


class TranslationServiceTests(unittest.TestCase):
    def test_registry_keeps_all_language_script_codes(self):
        self.assertEqual(model_language_code("ks-Arab"), "kas_Arab")
        self.assertEqual(model_language_code("mni-Mtei"), "mni_Mtei")
        self.assertEqual(model_language_code("sd-Deva"), "snd_Deva")
        self.assertEqual(model_language_code("sat"), "sat_Olck")
        self.assertIsNone(model_language_code("xx"))

    def test_no_configured_checkpoint_returns_original_without_loading(self):
        service = TranslationService(IndicTrans2Provider(model_path=""))
        result = service.translate(["Due date"], "en", "mr")
        self.assertEqual(result["translations"], [{"text": "Due date", "translated": False, "reason": "model_unavailable"}])
        self.assertFalse(service.status()["available"])

    def test_protected_identifiers_and_amounts_survive_translation_and_are_not_cached(self):
        provider = FakeProvider()
        service = TranslationService(provider, cache_size=8)
        text = "Account 00012345 has payable amount ₹1,360.00"
        result = service.translate([text], "en", "hi", ["00012345", "₹1,360.00"])
        translated = result["translations"][0]
        self.assertTrue(translated["translated"])
        self.assertIn("00012345", translated["text"])
        self.assertIn("₹1,360.00", translated["text"])
        self.assertNotIn("00012345", "".join(service._cache.values()))
        self.assertNotIn("1,360.00", "".join(service._cache.values()))

    def test_translation_cache_hits_and_model_version_invalidates(self):
        provider = FakeProvider()
        service = TranslationService(provider, cache_size=8)
        service.translate(["Due date"], "en", "mr")
        service.translate(["Due date"], "en", "mr")
        self.assertEqual(provider.calls, 1)
        provider.model_version = "fake-v2"
        service.translate(["Due date"], "en", "mr")
        self.assertEqual(provider.calls, 2)

    def test_unsupported_pair_and_missing_protected_marker_fail_closed(self):
        service = TranslationService(FakeProvider())
        result = service.translate(["Text"], "auto", "mr")
        self.assertFalse(result["translations"][0]["translated"])
        self.assertEqual(result["translations"][0]["reason"], "unsupported_language_pair")
        masked, protected = protect_values("Account 00123456", ["00123456"])
        self.assertIsNone(restore_values("Account token removed", protected))
        self.assertIn("URJAPROTECTEDTOKEN", masked)

    def test_configured_remote_model_reference_is_not_downloaded_implicitly(self):
        provider = IndicTrans2Provider(model_path="https://example.invalid/model")
        self.assertFalse(provider.status()["model_path_exists"])
        result = TranslationService(provider).translate(["hello"], "en", "hi")
        self.assertFalse(result["translations"][0]["translated"])

    def test_local_translation_api_reports_unavailable_without_checkpoint_and_keeps_original(self):
        with TestClient(app) as client:
            status = client.get("/api/translation/status")
            response = client.post("/api/translate", json={"texts":["Account 00012345 due date"],"source_language":"en","target_language":"mr","protected_values":["00012345"]})
        self.assertEqual(status.status_code, 200)
        self.assertTrue(status.json()["local_only"])
        self.assertFalse(status.json()["available"])
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["translations"][0]["text"], "Account 00012345 due date")
        self.assertFalse(response.json()["translations"][0]["translated"])


if __name__ == "__main__":
    unittest.main()
