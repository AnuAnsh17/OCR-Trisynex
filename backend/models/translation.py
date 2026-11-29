from pydantic import BaseModel, Field, field_validator


class TranslationRequest(BaseModel):
    texts: list[str] = Field(min_length=1, max_length=64)
    source_language: str = "auto"
    target_language: str
    protected_values: list[str] = Field(default_factory=list, max_length=256)

    @field_validator("texts")
    @classmethod
    def validate_texts(cls, values: list[str]) -> list[str]:
        if any(len(value) > 5000 for value in values):
            raise ValueError("Each translation input must be at most 5000 characters.")
        if sum(len(value) for value in values) > 20000:
            raise ValueError("Combined translation input must be at most 20000 characters.")
        return values

    @field_validator("protected_values")
    @classmethod
    def validate_protected_values(cls, values: list[str]) -> list[str]:
        if any(len(value) > 512 for value in values):
            raise ValueError("Protected values must be at most 512 characters.")
        return values
