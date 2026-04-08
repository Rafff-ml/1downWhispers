from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
import json
import os

from connection_manager import manager
from admin_api import admin_router

app = FastAPI(title="1DownWhisper Backend")

# Ensure frontend dir exists before mounting
frontend_dir = os.path.join(os.path.dirname(__file__), "..", "frontend")
os.makedirs(frontend_dir, exist_ok=True)

app.mount("/static", StaticFiles(directory=frontend_dir), name="static")
app.include_router(admin_router)

@app.get("/")
async def root():
    return FileResponse(os.path.join(frontend_dir, "index.html"))

@app.get("/admin")
async def admin():
    return FileResponse(os.path.join(frontend_dir, "admin.html"))

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    client_ip = websocket.client.host if websocket.client else "unknown"
    client = await manager.connect(websocket, client_ip)
    if not client:
        return

    try:
        while True:
            data = await websocket.receive_text()
            try:
                event = json.loads(data)
                await manager.process_client_event(client.id, event)
            except json.JSONDecodeError:
                pass
    except WebSocketDisconnect:
        manager.disconnect(client.id)
