const http = require('http');
const WebSocket = require('ws');

const server = http.createServer((req, res) => {
  res.writeHead(200, {'Content-Type':'text/plain'});
  res.end('Casino server is running. WebSocket endpoint: /ws');
});
const wss = new WebSocket.Server({ server, path: '/ws' });
const users = {};
const clients = new Map();

wss.on('connection', (ws) => {
  let login = null;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch(e) { return; }

    if (msg.type === 'auth') {
      login = msg.login;
      clients.set(login, ws);
      if (!users[login]) users[login] = { pass: msg.pass, id: msg.id, balance: 100, banned: false, banUntil: null };
      else {
        if (msg.id) users[login].id = msg.id;
        if (msg.pass) users[login].pass = msg.pass;
      }
      ws.send(JSON.stringify({ type:'auth_ok', user: users[login] }));
    }

    if (msg.type === 'sync' && login) {
      users[login] = Object.assign(users[login] || {}, msg.data);
    }

    if (msg.type === 'transfer' && login) {
      const from = users[login];
      const toLogin = Object.keys(users).find(l => users[l].id === msg.toId);
      if (!toLogin) { ws.send(JSON.stringify({ type:'transfer_err', text:'Игрок с таким ID не найден' })); return; }
      if (from.balance < msg.amount) { ws.send(JSON.stringify({ type:'transfer_err', text:'Недостаточно средств' })); return; }
      from.balance -= msg.amount;
      users[toLogin].balance += msg.amount;
      ws.send(JSON.stringify({ type:'transfer_ok', amount: msg.amount, toLogin, balance: from.balance }));
      const toWs = clients.get(toLogin);
      if (toWs && toWs.readyState === 1) toWs.send(JSON.stringify({ type:'balance_update', balance: users[toLogin].balance }));
    }

    if (msg.type === 'admin_add' && login === 'admin') {
      const toLogin = Object.keys(users).find(l => users[l].id === msg.toId);
      if (!toLogin) { ws.send(JSON.stringify({ type:'admin_err', text:'Игрок не найден' })); return; }
      users[toLogin].balance = (users[toLogin].balance || 0) + msg.amount;
      ws.send(JSON.stringify({ type:'admin_ok', toLogin, amount: msg.amount }));
      const toWs = clients.get(toLogin);
      if (toWs && toWs.readyState === 1) toWs.send(JSON.stringify({ type:'balance_update', balance: users[toLogin].balance }));
    }

    if (msg.type === 'admin_sub' && login === 'admin') {
      const toLogin = Object.keys(users).find(l => users[l].id === msg.toId);
      if (!toLogin) { ws.send(JSON.stringify({ type:'admin_err', text:'Игрок не найден' })); return; }
      users[toLogin].balance = Math.max(0, (users[toLogin].balance || 0) - msg.amount);
      ws.send(JSON.stringify({ type:'admin_ok', toLogin, amount: -msg.amount }));
      const toWs = clients.get(toLogin);
      if (toWs && toWs.readyState === 1) toWs.send(JSON.stringify({ type:'balance_update', balance: users[toLogin].balance }));
    }

    if (msg.type === 'ban' && login === 'admin') {
      const toLogin = Object.keys(users).find(l => users[l].id === msg.toId);
      if (!toLogin) { ws.send(JSON.stringify({ type:'ban_err', text:'Игрок не найден' })); return; }
      users[toLogin].banned = true;
      users[toLogin].banUntil = msg.banUntil;
      ws.send(JSON.stringify({ type:'ban_ok', toLogin }));
    }

    if (msg.type === 'unban' && login === 'admin') {
      const toLogin = Object.keys(users).find(l => users[l].id === msg.toId);
      if (!toLogin) { ws.send(JSON.stringify({ type:'ban_err', text:'Игрок не найден' })); return; }
      users[toLogin].banned = false;
      users[toLogin].banUntil = null;
      ws.send(JSON.stringify({ type:'ban_ok', toLogin }));
    }
  });

  ws.on('close', () => { if (login) clients.delete(login); });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Server on port ' + PORT));
