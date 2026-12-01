"""Shared domain schemas and enums for the RADAR AI research engine."""

from __future__ import annotations

from enum import Enum
from typing import Any, Literal, Optional
from pydantic import BaseModel, Field, field_validator


class ResearchStatus(str, Enum):
    """Lifecycle statuses for a background research investigation."""

    PENDING = "pending"
    PROCESSING = "processing"
    COMPLETED = "completed"
    FAILED = "failed"


class ModuleStatus(str, Enum):
    """Execution status for an individual research module or integration."""

    PENDING = "pending"
    PROCESSING = "processing"
    COMPLETED = "completed"
    NOT_CONFIGURED = "not_configured"
    FAILED = "failed"
    SKIPPED = "skipped"


class ResearchScope(BaseModel):
    """Validated user input defining a city-level market research study."""

    product_category: str = Field(..., min_length=1, max_length=120)
    target_city: str = Field(..., min_length=1, max_length=120)
    target_audience: str = Field(..., min_length=1, max_length=180)

    @field_validator("product_category", "target_city", "target_audience", mode="before")
    @classmethod
    def strip_and_require_non_empty(cls, value: Any) -> Any:
        if isinstance(value, str):
            stripped = value.strip()
            if not stripped:
                raise ValueError("Field must not be empty or whitespace only.")
            return stripped
        return value


class IntegrationResult(BaseModel):
    """Standardized envelope returned by every Scrapingdog integration module."""

    module: str
    source: str
    priority: Literal["P0", "P1", "P2"]
    status: Literal["not_configured", "success", "failed", "skipped"]
    is_placeholder: bool = True
    endpoint_configured: bool = False
    api_key_configured: bool = False
    raw_data: Optional[dict[str, Any] | list[Any]] = None
    message: str
    error: Optional[str] = None
    fetched_at: str


class ModuleResult(BaseModel):
    """Processed result of executing a single modular research step."""

    module: str
    source: str
    priority: Literal["P0", "P1", "P2"]
    status: ModuleStatus
    data_available: bool = False
    record_count: int = 0
    raw_data: Optional[dict[str, Any] | list[Any]] = None
    normalized_data: Optional[dict[str, Any]] = None
    validation_warnings: list[str] = Field(default_factory=list)
    message: str
    error: Optional[str] = None
    fetched_at: str
