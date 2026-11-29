(function (root, factory) {
    const registry = factory();
    if (typeof module === "object" && module.exports) module.exports = registry;
    if (root) root.SmartUtilityLanguages = registry;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
    const languages = [
        { id:"en", language:"en", locale:"en-IN", name:"English", nativeName:"English", direction:"ltr", script:"Latn", indicCode:"eng_Latn", catalog:"en" },
        { id:"as", language:"as", locale:"as-IN", name:"Assamese", nativeName:"অসমীয়া", direction:"ltr", script:"Beng", indicCode:"asm_Beng", catalog:"as" },
        { id:"bn", language:"bn", locale:"bn-IN", name:"Bengali", nativeName:"বাংলা", direction:"ltr", script:"Beng", indicCode:"ben_Beng", catalog:"bn" },
        { id:"brx", language:"brx", locale:"brx-IN", name:"Bodo", nativeName:"बड़ो", direction:"ltr", script:"Deva", indicCode:"brx_Deva", catalog:"brx" },
        { id:"doi", language:"doi", locale:"doi-IN", name:"Dogri", nativeName:"डोगरी", direction:"ltr", script:"Deva", indicCode:"doi_Deva", catalog:"doi" },
        { id:"gu", language:"gu", locale:"gu-IN", name:"Gujarati", nativeName:"ગુજરાતી", direction:"ltr", script:"Gujr", indicCode:"guj_Gujr", catalog:"gu" },
        { id:"hi", language:"hi", locale:"hi-IN", name:"Hindi", nativeName:"हिन्दी", direction:"ltr", script:"Deva", indicCode:"hin_Deva", catalog:"hi" },
        { id:"kn", language:"kn", locale:"kn-IN", name:"Kannada", nativeName:"ಕನ್ನಡ", direction:"ltr", script:"Knda", indicCode:"kan_Knda", catalog:"kn" },
        { id:"ks-Arab", language:"ks", locale:"ks-Arab-IN", name:"Kashmiri (Perso-Arabic)", nativeName:"کٲشُر (عربی رسم الخط)", direction:"rtl", script:"Arab", indicCode:"kas_Arab", catalog:"ks-Arab" },
        { id:"ks-Deva", language:"ks", locale:"ks-Deva-IN", name:"Kashmiri (Devanagari)", nativeName:"कॉशुर (देवनागरी)", direction:"ltr", script:"Deva", indicCode:"kas_Deva", catalog:"ks-Deva" },
        { id:"kok", language:"kok", locale:"kok-IN", name:"Konkani", nativeName:"कोंकणी", direction:"ltr", script:"Deva", indicCode:"gom_Deva", catalog:"kok" },
        { id:"mai", language:"mai", locale:"mai-IN", name:"Maithili", nativeName:"मैथिली", direction:"ltr", script:"Deva", indicCode:"mai_Deva", catalog:"mai" },
        { id:"ml", language:"ml", locale:"ml-IN", name:"Malayalam", nativeName:"മലയാളം", direction:"ltr", script:"Mlym", indicCode:"mal_Mlym", catalog:"ml" },
        { id:"mni-Mtei", language:"mni", locale:"mni-Mtei-IN", name:"Manipuri (Meitei Mayek)", nativeName:"ꯃꯩꯇꯩ ꯂꯣꯟ (ꯃꯩꯇꯩ ꯃꯌꯦꯛ)", direction:"ltr", script:"Mtei", indicCode:"mni_Mtei", catalog:"mni-Mtei" },
        { id:"mni-Beng", language:"mni", locale:"mni-Beng-IN", name:"Manipuri (Bengali script)", nativeName:"মৈতৈলোন্ (বাংলা লিপি)", direction:"ltr", script:"Beng", indicCode:"mni_Beng", catalog:"mni-Beng" },
        { id:"mr", language:"mr", locale:"mr-IN", name:"Marathi", nativeName:"मराठी", direction:"ltr", script:"Deva", indicCode:"mar_Deva", catalog:"mr" },
        { id:"ne", language:"ne", locale:"ne-IN", name:"Nepali", nativeName:"नेपाली", direction:"ltr", script:"Deva", indicCode:"npi_Deva", catalog:"ne" },
        { id:"or", language:"or", locale:"or-IN", name:"Odia", nativeName:"ଓଡ଼ିଆ", direction:"ltr", script:"Orya", indicCode:"ory_Orya", catalog:"or" },
        { id:"pa", language:"pa", locale:"pa-IN", name:"Punjabi", nativeName:"ਪੰਜਾਬੀ", direction:"ltr", script:"Guru", indicCode:"pan_Guru", catalog:"pa" },
        { id:"sa", language:"sa", locale:"sa-IN", name:"Sanskrit", nativeName:"संस्कृतम्", direction:"ltr", script:"Deva", indicCode:"san_Deva", catalog:"sa" },
        { id:"sat", language:"sat", locale:"sat-Olck-IN", name:"Santali (Ol Chiki)", nativeName:"ᱥᱟᱱᱛᱟᱲᱤ", direction:"ltr", script:"Olck", indicCode:"sat_Olck", catalog:"sat" },
        { id:"sd-Arab", language:"sd", locale:"sd-Arab-PK", name:"Sindhi (Arabic script)", nativeName:"سنڌي (عربي رسم الخط)", direction:"rtl", script:"Arab", indicCode:"snd_Arab", catalog:"sd-Arab" },
        { id:"sd-Deva", language:"sd", locale:"sd-Deva-IN", name:"Sindhi (Devanagari)", nativeName:"सिन्धी (देवनागरी)", direction:"ltr", script:"Deva", indicCode:"snd_Deva", catalog:"sd-Deva" },
        { id:"ta", language:"ta", locale:"ta-IN", name:"Tamil", nativeName:"தமிழ்", direction:"ltr", script:"Taml", indicCode:"tam_Taml", catalog:"ta" },
        { id:"te", language:"te", locale:"te-IN", name:"Telugu", nativeName:"తెలుగు", direction:"ltr", script:"Telu", indicCode:"tel_Telu", catalog:"te" },
        { id:"ur", language:"ur", locale:"ur-IN", name:"Urdu", nativeName:"اُردُو", direction:"rtl", script:"Arab", indicCode:"urd_Arab", catalog:"ur" }
    ];
    const byId = Object.fromEntries(languages.map(language => [language.id, language]));
    return Object.freeze({ languages:Object.freeze(languages), byId, defaultLanguage:byId.en });
});
