import asyncio
import uuid
from fastapi import WebSocket
from typing import Dict, Any, Optional

from models import UserPreferences
from safety_filter import safety

class AppState:
    def __init__(self):
        self.matches_count = 0

app_state = AppState()

class Client:
    def __init__(self, websocket: WebSocket, ip: str):
        self.id = str(uuid.uuid4())
        self.websocket = websocket
        self.ip = ip
        self.prefs: Optional[UserPreferences] = None
        self.partner_id: Optional[str] = None
        self.is_searching = False
        self.match_time = 0.0

class ConnectionManager:
    def __init__(self):
        self.active_connections: Dict[str, Client] = {}
        self.queue: list[str] = []

    async def connect(self, websocket: WebSocket, ip: str) -> Optional[Client]:
        if safety.is_ip_blocked(ip):
            await websocket.close(code=1008, reason="IP Blocked")
            return None
            
        await websocket.accept()
        client = Client(websocket, ip)
        self.active_connections[client.id] = client
        return client

    def disconnect(self, client_id: str):
        client = self.active_connections.pop(client_id, None)
        if client:
            if client.is_searching and client_id in self.queue:
                self.queue.remove(client_id)
            if client.partner_id:
                self._disconnect_pair(client_id, client.partner_id)

    def _disconnect_pair(self, client_id: str, partner_id: str):
        client = self.active_connections.get(client_id)
        partner = self.active_connections.get(partner_id)
        if client:
            client.partner_id = None
        if partner:
            partner.partner_id = None
            asyncio.create_task(self.send_message(partner_id, {"type": "partner_disconnected"}))

    async def send_message(self, client_id: str, message: dict):
        client = self.active_connections.get(client_id)
        if client:
            try:
                await client.websocket.send_json(message)
            except Exception:
                self.disconnect(client_id)

    async def handle_find(self, client_id: str, prefs_data: dict):
        client = self.active_connections.get(client_id)
        if not client: return
        
        try:
            client.prefs = UserPreferences(**prefs_data)
        except Exception:
            await self.send_message(client_id, {"type": "error", "message": "Invalid preferences"})
            return

        client.is_searching = True
        matched_partner_id = None
        is_client_shadow_banned = safety.is_shadow_banned(client_id)

        for q_id in self.queue:
            q_client = self.active_connections.get(q_id)
            if not q_client or not q_client.prefs: continue

            if is_client_shadow_banned != safety.is_shadow_banned(q_id):
                continue

            prefs1 = client.prefs
            prefs2 = q_client.prefs

            if prefs1.intent != prefs2.intent: continue
            
            if prefs1.match_preference != "Any" and prefs1.match_preference != prefs2.gender: continue
            if prefs2.match_preference != "Any" and prefs2.match_preference != prefs1.gender: continue
            
            matched_partner_id = q_id
            break

        if matched_partner_id:
            self.queue.remove(matched_partner_id)
            client.is_searching = False
            client.partner_id = matched_partner_id
            
            partner = self.active_connections[matched_partner_id]
            partner.is_searching = False
            partner.partner_id = client_id
            
            app_state.matches_count += 1
            client.match_time = asyncio.get_event_loop().time()
            partner.match_time = client.match_time

            await self.send_message(client_id, {"type": "matched", "partner_gender": partner.prefs.gender})
            await self.send_message(partner_id, {"type": "matched", "partner_gender": client.prefs.gender})
        else:
            if client_id not in self.queue:
                self.queue.append(client_id)

    async def process_client_event(self, client_id: str, event: dict):
        client = self.active_connections.get(client_id)
        if not client: return

        etype = event.get("type")
        
        if etype == "find":
            await self.handle_find(client_id, event.get("preferences", {}))
            
        elif etype == "next":
            if client.partner_id:
                self._disconnect_pair(client_id, client.partner_id)
            if client_id in self.queue:
                self.queue.remove(client_id)
            if client.prefs:
                await self.handle_find(client_id, client.prefs.model_dump())
            
        elif etype == "report":
            if client.partner_id:
                safety.shadow_ban(client.partner_id)
                self._disconnect_pair(client_id, client.partner_id)
            if client.prefs:
                await self.handle_find(client_id, client.prefs.model_dump())

        elif etype in ["public_key", "message", "typing"]:
            partner_id = client.partner_id
            if not partner_id: return
            
            if etype == "message":
                if not safety.check_rate_limit(client_id):
                    await self.send_message(client_id, {"type": "error", "message": "Rate limit exceeded"})
                    return
                # Message decryption/filtering done on client-side for true E2E
                
            await self.send_message(partner_id, {
                "type": etype,
                "data": event.get("data")
            })

manager = ConnectionManager()
