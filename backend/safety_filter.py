import re
import time
from typing import Dict, List, Set

class SafetyFilter:
    def __init__(self):
        self.sus_patterns = [
            re.compile(r'\b(f|m)\?\b', re.IGNORECASE),
            re.compile(r'\bgender\?\b', re.IGNORECASE),
            re.compile(r'\basl\b', re.IGNORECASE)
        ]
        self.url_pattern = re.compile(
            r'http[s]?://(?:[a-zA-Z]|[0-9]|[$-_@.&+]|[!*\\(\\),]|(?:%[0-9a-fA-F][0-9a-fA-F]))+'
        )
        self.message_times: Dict[str, List[float]] = {}
        self.RATE_LIMIT = 5 # max 5 messages per 5 seconds
        self.blocked_ips: Set[str] = set()
        self.shadow_banned_ids: Set[str] = set()

    def is_ip_blocked(self, ip: str) -> bool:
        return ip in self.blocked_ips

    def block_ip(self, ip: str):
        self.blocked_ips.add(ip)

    def shadow_ban(self, client_id: str):
        self.shadow_banned_ids.add(client_id)

    def is_shadow_banned(self, client_id: str) -> bool:
        return client_id in self.shadow_banned_ids

    def check_rate_limit(self, client_id: str) -> bool:
        now = time.time()
        if client_id not in self.message_times:
            self.message_times[client_id] = []
            
        times = self.message_times[client_id]
        times = [t for t in times if now - t < 5.0]
        times.append(now)
        self.message_times[client_id] = times
        
        return len(times) <= self.RATE_LIMIT

safety = SafetyFilter()
