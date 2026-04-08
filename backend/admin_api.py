from fastapi import APIRouter
from models import AdminStats
from connection_manager import manager, app_state
from safety_filter import safety

admin_router = APIRouter()

@admin_router.get("/api/admin/stats", response_model=AdminStats)
async def get_stats():
    return AdminStats(
        active_users=len(manager.active_connections),
        matches_per_minute=app_state.matches_count,
        queue_size=len(manager.queue),
        flagged_users=len(safety.shadow_banned_ids)
    )

@admin_router.post("/api/admin/block_ip")
async def block_ip(ip: str):
    safety.block_ip(ip)
    to_disconnect = []
    for cid, client in manager.active_connections.items():
        if client.ip == ip:
            to_disconnect.append(cid)
    for cid in to_disconnect:
        manager.disconnect(cid)
    return {"status": "blocked", "ip": ip}
