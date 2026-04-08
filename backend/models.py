from pydantic import BaseModel
from typing import Optional, Literal

class UserPreferences(BaseModel):
    gender: Literal["Male", "Female", "Prefer not to say"]
    match_preference: Literal["Male", "Female", "Any"]
    intent: Literal["Chat", "Friends", "Dating"]

class AdminStats(BaseModel):
    active_users: int
    matches_per_minute: int
    queue_size: int
    flagged_users: int
