const valUsers = document.getElementById('valUsers');
const valMatches = document.getElementById('valMatches');
const valQueue = document.getElementById('valQueue');
const valFlags = document.getElementById('valFlags');

async function fetchStats() {
    try {
        const res = await fetch('/api/admin/stats');
        const data = await res.json();
        
        valUsers.innerText = data.active_users;
        valMatches.innerText = data.matches_per_minute;
        valQueue.innerText = data.queue_size;
        valFlags.innerText = data.flagged_users;
    } catch(e) {
        console.error("Failed to fetch stats", e);
    }
}

setInterval(fetchStats, 2000);
fetchStats();

document.getElementById('blockBtn').addEventListener('click', async () => {
    const ip = document.getElementById('ipInput').value.trim();
    if (!ip) return;
    
    if(confirm(`Are you sure you want to block IP: ${ip}?`)){
        try {
            const res = await fetch(`/api/admin/block_ip?ip=${encodeURIComponent(ip)}`, {
                method: 'POST'
            });
            const data = await res.json();
            if (data.status === 'blocked') {
                alert(`IP ${ip} blocked successfully.`);
                document.getElementById('ipInput').value = '';
            }
        } catch(e) {
            console.error(e);
            alert("Error blocking IP");
        }
    }
});
