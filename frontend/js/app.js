const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
const wsUrl = `${protocol}//${window.location.host}/ws`;
let ws = null;
let e2e = new E2EWrapper();
let isMatched = false;
let messageCount = 0;

// DOM Elements
const startBtn = document.getElementById('startBtn');
const chatInterface = document.getElementById('chatInterface');
const matchStatusText = document.getElementById('matchStatusText');
const loadingSpinner = document.getElementById('loadingSpinner');
const e2eBadge = document.getElementById('e2eBadge');
const chatArea = document.getElementById('chatArea');
const typingIndicator = document.getElementById('typingIndicator');
const messageInput = document.getElementById('messageInput');
const sendBtn = document.getElementById('sendBtn');
const nextBtn = document.getElementById('nextBtn');
const reportBtn = document.getElementById('reportBtn');

let typingTimeout = null;

// Form State
const prefs = {
    gender: 'Prefer not to say',
    match_preference: 'Any',
    intent: 'Chat'
};

function bindRadioButtons(selector, field) {
    const btns = document.querySelectorAll(`${selector} .radio-btn`);
    btns.forEach(btn => {
        btn.addEventListener('click', () => {
            if(isMatched || (ws && ws.readyState === WebSocket.OPEN)) return;
            btns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            prefs[field] = btn.getAttribute('data-val');
        });
    });
}

bindRadioButtons('#myGender', 'gender');
bindRadioButtons('#matchGender', 'match_preference');
bindRadioButtons('#intent', 'intent');

function appendMessage(text, side) {
    const msgDiv = document.createElement('div');
    msgDiv.className = `message ${side === 'left' ? 'msg-left' : 'msg-right'}`;
    msgDiv.innerText = text;
    
    const timeSpan = document.createElement('div');
    timeSpan.className = 'message-time';
    const now = new Date();
    timeSpan.innerText = `${now.getHours().toString().padStart(2,'0')}:${now.getMinutes().toString().padStart(2,'0')}`;
    
    msgDiv.appendChild(timeSpan);
    chatArea.appendChild(msgDiv);
    chatArea.scrollTop = chatArea.scrollHeight;
}

function appendSystemMessage(text, isError=false) {
    const div = document.createElement('div');
    div.className = isError ? 'system-error' : 'system-message';
    div.innerText = text;
    chatArea.appendChild(div);
    chatArea.scrollTop = chatArea.scrollHeight;
}

function updateState(state) {
    if (state === 'searching') {
        chatInterface.classList.remove('hidden');
        matchStatusText.innerText = 'Searching...';
        loadingSpinner.classList.remove('hidden');
        e2eBadge.classList.add('hidden');
        messageInput.disabled = true;
        sendBtn.disabled = true;
        nextBtn.disabled = false;
        reportBtn.classList.add('hidden');
        chatArea.innerHTML = '';
        isMatched = false;
        messageCount = 0;
    } else if (state === 'matched') {
        loadingSpinner.classList.add('hidden');
        messageInput.disabled = false;
        sendBtn.disabled = false;
        reportBtn.classList.remove('hidden');
        isMatched = true;
        
        appendSystemMessage("You're now matched. Be polite!");
        messageInput.focus();
    } else if (state === 'disconnected') {
        matchStatusText.innerText = 'Stranger disconnected';
        loadingSpinner.classList.add('hidden');
        e2eBadge.classList.add('hidden');
        messageInput.disabled = true;
        sendBtn.disabled = true;
        reportBtn.classList.add('hidden');
        typingIndicator.classList.add('hidden');
        isMatched = false;
        appendSystemMessage("The stranger has disconnected.");
    }
}

async function connect() {
    if (ws) {
        ws.close();
    }
    
    await e2e.generateKeyPair();
    
    ws = new WebSocket(wsUrl);
    
    ws.onopen = () => {
        ws.send(JSON.stringify({
            type: 'find',
            preferences: prefs
        }));
        updateState('searching');
    };
    
    ws.onmessage = async (event) => {
        let msg;
        try {
            msg = JSON.parse(event.data);
        } catch (e) { return; }
        
        switch (msg.type) {
            case 'matched':
                matchStatusText.innerText = `Matched with: ${msg.partner_gender}`;
                const pubKey = await e2e.getPublicKeyJwk();
                // Send public key
                ws.send(JSON.stringify({
                    type: 'public_key',
                    data: pubKey
                }));
                break;
                
            case 'public_key':
                await e2e.deriveSharedSecret(msg.data);
                e2eBadge.classList.remove('hidden');
                updateState('matched');
                break;
                
            case 'message':
                if (!e2e.sharedSecret) return;
                try {
                    const decrypted = await e2e.decryptMessage(msg.data);
                    if (typingIndicator) typingIndicator.classList.add('hidden');
                    appendMessage(decrypted, 'left');
                } catch(e) {
                    console.error("Decrypt fail", e);
                }
                break;
                
            case 'typing':
                typingIndicator.classList.remove('hidden');
                if (typingTimeout) clearTimeout(typingTimeout);
                typingTimeout = setTimeout(() => {
                    typingIndicator.classList.add('hidden');
                }, 3000);
                break;
                
            case 'partner_disconnected':
                updateState('disconnected');
                break;
                
            case 'error':
                appendSystemMessage(msg.message, true);
                break;
        }
    };
    
    ws.onclose = () => {
        if(isMatched) updateState('disconnected');
    };
}

startBtn.addEventListener('click', () => {
    startBtn.disabled = true;
    startBtn.innerText = "Finding Match...";
    connect();
});

nextBtn.addEventListener('click', () => {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'next' }));
        updateState('searching');
        startBtn.innerText = "Finding Match...";
    }
});

reportBtn.addEventListener('click', () => {
    if (confirm("Are you sure you want to report this user and skip?")) {
        if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'report' }));
            updateState('searching');
        }
    }
});

function checkSafety(text) {
    const lower = text.toLowerCase();
    
    if (messageCount === 0) {
        if (/https?:\/\//.test(lower) || /www\./.test(lower)) {
            return "Links are not allowed in the first message to prevent spam.";
        }
        if (/\b(f|m)\?\b/.test(lower) || /\bgender\?\b/.test(lower) || /\basl\b/.test(lower)) {
            return "Please do not send bot-like queries ('f?', 'm?', 'asl') immediately.";
        }
    }
    return null;
}

async function sendMessage() {
    if (!isMatched || !ws || !e2e.sharedSecret) return;
    
    const text = messageInput.value.trim();
    if (!text) return;
    
    const violation = checkSafety(text);
    if (violation) {
        appendSystemMessage(violation, true);
        return;
    }
    
    messageInput.value = '';
    appendMessage(text, 'right');
    messageCount++;
    
    const encrypted = await e2e.encryptMessage(text);
    ws.send(JSON.stringify({
        type: 'message',
        data: encrypted
    }));
}

sendBtn.addEventListener('click', sendMessage);

messageInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        sendMessage();
    } else {
        if (ws && ws.readyState === WebSocket.OPEN && isMatched) {
            ws.send(JSON.stringify({ type: 'typing' }));
        }
    }
});
