"""MongoDB persistence repository for users, research jobs, opportunities, and reports."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional

from pymongo import DESCENDING
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError, PyMongoError

from app.db.mongodb import ensure_indexes, get_database


class DatabaseUnavailableError(RuntimeError):
    """Raised when MongoDB cannot be reached for a persistence operation."""


class DuplicateEmailError(ValueError):
    """Raised when attempting to register an email that already exists."""


def utc_now_iso() -> str:
    """Return the current UTC timestamp as an ISO-8601 string."""
    return datetime.now(timezone.utc).isoformat()


def _strip_mongo_id(doc: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    """Return a shallow copy of a MongoDB document without its internal _id."""
    if doc is None:
        return None
    cleaned = dict(doc)
    cleaned.pop("_id", None)
    return cleaned


class ResearchRepository:
    """Data access layer for RADAR AI users and research artifacts in MongoDB."""

    def __init__(self, database: Optional[Database] = None) -> None:
        self._database = database

    @property
    def db(self) -> Database:
        if self._database is not None:
            return self._database
        ensure_indexes()
        return get_database()

    def create_user(self, user: dict[str, Any]) -> dict[str, Any]:
        """Insert a new user account document."""
        try:
            self.db["users"].insert_one(dict(user))
            return dict(user)
        except DuplicateKeyError as exc:
            raise DuplicateEmailError("An account with this email already exists.") from exc
        except PyMongoError as exc:
            raise DatabaseUnavailableError(str(exc)) from exc

    def get_user_by_email(self, email: str) -> Optional[dict[str, Any]]:
        """Fetch a user account by normalized lowercase email."""
        try:
            doc = self.db["users"].find_one({"email": email.strip().lower()})
            return _strip_mongo_id(doc)
        except PyMongoError as exc:
            raise DatabaseUnavailableError(str(exc)) from exc

    def get_user_by_id(self, user_id: str) -> Optional[dict[str, Any]]:
        """Fetch a user account by user_id."""
        try:
            doc = self.db["users"].find_one({"user_id": user_id})
            return _strip_mongo_id(doc)
        except PyMongoError as exc:
            raise DatabaseUnavailableError(str(exc)) from exc

    def create_research_job(self, record: dict[str, Any]) -> dict[str, Any]:
        """Insert a new research job document."""
        try:
            self.db["research_jobs"].insert_one(dict(record))
            return dict(record)
        except PyMongoError as exc:
            raise DatabaseUnavailableError(str(exc)) from exc

    def update_research_job(
        self, research_id: str, updates: dict[str, Any]
    ) -> Optional[dict[str, Any]]:
        """Update fields on an existing research job and return the updated record."""
        payload = {**updates, "updated_at": utc_now_iso()}
        try:
            self.db["research_jobs"].update_one(
                {"research_id": research_id},
                {"$set": payload},
            )
            return self.get_research_job(research_id)
        except PyMongoError as exc:
            raise DatabaseUnavailableError(str(exc)) from exc

    def get_research_job(self, research_id: str) -> Optional[dict[str, Any]]:
        """Fetch a research job by research_id."""
        try:
            doc = self.db["research_jobs"].find_one({"research_id": research_id})
            return _strip_mongo_id(doc)
        except PyMongoError as exc:
            raise DatabaseUnavailableError(str(exc)) from exc

    def list_research_history(
        self,
        limit: int = 20,
        skip: int = 0,
        user_id: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        """List research jobs ordered newest first, scoped to user_id when provided."""
        query: dict[str, Any] = {}
        if user_id is not None:
            query["user_id"] = user_id
        try:
            cursor = (
                self.db["research_jobs"]
                .find(
                    query,
                    {
                        "_id": 0,
                        "research_id": 1,
                        "user_id": 1,
                        "input": 1,
                        "status": 1,
                        "current_step": 1,
                        "opportunity_ids": 1,
                        "report_id": 1,
                        "created_at": 1,
                        "updated_at": 1,
                        "completed_at": 1,
                    },
                )
                .sort("created_at", DESCENDING)
                .skip(skip)
                .limit(limit)
            )
            return list(cursor)
        except PyMongoError as exc:
            raise DatabaseUnavailableError(str(exc)) from exc

    def save_opportunities(self, opportunities: list[dict[str, Any]]) -> None:
        """Persist scored opportunity records for a research run."""
        if not opportunities:
            return
        try:
            for item in opportunities:
                self.db["opportunities"].replace_one(
                    {"opportunity_id": item["opportunity_id"]},
                    dict(item),
                    upsert=True,
                )
        except PyMongoError as exc:
            raise DatabaseUnavailableError(str(exc)) from exc

    def list_opportunities(
        self,
        research_id: Optional[str] = None,
        limit: int = 20,
        skip: int = 0,
        user_id: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        """List persisted opportunities filtered by user_id and optionally research_id."""
        query: dict[str, Any] = {}
        if user_id is not None:
            query["user_id"] = user_id
        if research_id:
            query["research_id"] = research_id
        try:
            cursor = (
                self.db["opportunities"]
                .find(query, {"_id": 0})
                .sort("created_at", DESCENDING)
                .skip(skip)
                .limit(limit)
            )
            return list(cursor)
        except PyMongoError as exc:
            raise DatabaseUnavailableError(str(exc)) from exc

    def get_opportunity(self, opportunity_id: str) -> Optional[dict[str, Any]]:
        """Retrieve a single opportunity by opportunity_id."""
        try:
            doc = self.db["opportunities"].find_one({"opportunity_id": opportunity_id})
            return _strip_mongo_id(doc)
        except PyMongoError as exc:
            raise DatabaseUnavailableError(str(exc)) from exc

    def save_report(self, report: dict[str, Any]) -> dict[str, Any]:
        """Store or update a structured report document."""
        try:
            self.db["reports"].replace_one(
                {"research_id": report["research_id"]},
                dict(report),
                upsert=True,
            )
            return dict(report)
        except PyMongoError as exc:
            raise DatabaseUnavailableError(str(exc)) from exc

    def get_report(self, identifier: str) -> Optional[dict[str, Any]]:
        """Retrieve a report by either report_id or research_id."""
        try:
            doc = self.db["reports"].find_one(
                {"$or": [{"report_id": identifier}, {"research_id": identifier}]}
            )
            return _strip_mongo_id(doc)
        except PyMongoError as exc:
            raise DatabaseUnavailableError(str(exc)) from exc
