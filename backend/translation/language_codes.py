"""UI locale identifiers mapped to IndicTrans2 language/script codes."""

LANGUAGE_CODES = {
    "en": "eng_Latn",
    "as": "asm_Beng",
    "bn": "ben_Beng",
    "brx": "brx_Deva",
    "doi": "doi_Deva",
    "gu": "guj_Gujr",
    "hi": "hin_Deva",
    "kn": "kan_Knda",
    "ks-Arab": "kas_Arab",
    "ks-Deva": "kas_Deva",
    "kok": "gom_Deva",
    "mai": "mai_Deva",
    "ml": "mal_Mlym",
    "mni-Mtei": "mni_Mtei",
    "mni-Beng": "mni_Beng",
    "mr": "mar_Deva",
    "ne": "npi_Deva",
    "or": "ory_Orya",
    "pa": "pan_Guru",
    "sa": "san_Deva",
    "sat": "sat_Olck",
    "sd-Arab": "snd_Arab",
    "sd-Deva": "snd_Deva",
    "ta": "tam_Taml",
    "te": "tel_Telu",
    "ur": "urd_Arab",
}


def model_language_code(locale: str) -> str | None:
    return LANGUAGE_CODES.get(locale)
