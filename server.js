const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = socketIo(server);

// Middleware
app.use(express.static(__dirname));
app.use(express.json());

// Простое хранилище в памяти
let users = [];
let messages = [];

// API Routes
app.get('/api/status', (req, res) => {
    res.json({
        version: '1.1.0',
        status: 'ONLINE',
        users_online: users.filter(u => u.online).length,
        total_users: users.length,
        total_messages: messages.length,
        server: 'doxbin-render'
    });
});

app.get('/api/users', (req, res) => {
    res.json({ 
        users: users.map(u => ({ 
            id: u.id, 
            username: u.username, 
            online: u.online 
        })) 
    });
});

app.post('/api/register', (req, res) => {
    const { username, password } = req.body;
    
    if (!username || !password) {
        return res.status(400).json({ error: 'Username and password required' });
    }
    
    if (username.length < 3) {
        return res.status(400).json({ error: 'Username must be at least 3 characters' });
    }
    
    if (password.length < 4) {
        return res.status(400).json({ error: 'Password must be at least 4 characters' });
    }
    
    if (users.find(u => u.username === username)) {
        return res.status(400).json({ error: 'Username already exists' });
    }
    
    const user = {
        id: Date.now().toString(),
        username: username,
        password: password,
        online: false,
        friends: [],
        created: new Date()
    };
    
    users.push(user);
    res.json({ 
        status: 'success', 
        user: { 
            id: user.id, 
            username: user.username 
        } 
    });
});

app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    
    const user = users.find(u => u.username === username && u.password === password);
    if (!user) {
        return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    user.online = true;
    res.json({ 
        status: 'success', 
        user: { 
            id: user.id, 
            username: user.username 
        } 
    });
});

app.post('/api/friends/add', (req, res) => {
    const { userId, friendUsername } = req.body;
    
    const user = users.find(u => u.id === userId);
    const friend = users.find(u => u.username === friendUsername);
    
    if (!user || !friend) {
        return res.status(404).json({ error: 'User not found' });
    }
    
    if (user.id === friend.id) {
        return res.status(400).json({ error: 'Cannot add yourself' });
    }
    
    if (!user.friends) {
        user.friends = [];
    }
    
    if (!user.friends.includes(friend.id)) {
        user.friends.push(friend.id);
    }
    
    res.json({ status: 'success', message: 'Friend added' });
});

app.get('/api/friends/:userId', (req, res) => {
    const user = users.find(u => u.id === req.params.userId);
    if (!user) {
        return res.status(404).json({ error: 'User not found' });
    }
    
    const friendList = (user.friends || []).map(friendId => {
        const friend = users.find(u => u.id === friendId);
        return friend ? { 
            id: friend.id, 
            username: friend.username, 
            online: friend.online 
        } : null;
    }).filter(f => f !== null);
    
    res.json({ friends: friendList });
});

app.get('/api/messages', (req, res) => {
    const limit = parseInt(req.query.limit) || 50;
    const recentMessages = messages.slice(-limit);
    res.json({ messages: recentMessages });
});

// Socket.io обработчики
io.on('connection', (socket) => {
    console.log('User connected:', socket.id);

    socket.on('user_online', (userData) => {
        const user = users.find(u => u.id === userData.id);
        if (user) {
            user.online = true;
            user.socketId = socket.id;
        }
        io.emit('users_updated', users
            .filter(u => u.online)
            .map(u => ({ id: u.id, username: u.username }))
        );
    });

    socket.on('send_message', (data) => {
        const message = {
            id: Date.now(),
            userId: data.userId,
            username: data.username,
            text: data.text,
            timestamp: new Date(),
            type: 'public'
        };
        
        messages.push(message);
        
        // Ограничиваем историю сообщений
        if (messages.length > 200) {
            messages = messages.slice(-100);
        }
        
        io.emit('new_message', message);
    });

    socket.on('private_message', (data) => {
        const targetUser = users.find(u => u.id === data.toUserId && u.online);
        if (targetUser && targetUser.socketId) {
            io.to(targetUser.socketId).emit('private_message', {
                from: data.from,
                message: data.text,
                timestamp: new Date()
            });
        }
    });

    socket.on('disconnect', () => {
        const user = users.find(u => u.socketId === socket.id);
        if (user) {
            user.online = false;
            user.socketId = null;
        }
        io.emit('users_updated', users
            .filter(u => u.online)
            .map(u => ({ id: u.id, username: u.username }))
        );
        console.log('User disconnected:', socket.id);
    });
});

// Главная страница
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// Health check для Render
app.get('/health', (req, res) => {
    res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// 404 handler
app.use((req, res) => {
    res.status(404).json({ error: 'Route not found' });
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, '0.0.0.0', () => {
    console.log(`
╔═══════════════════════════════════════╗
║          DOXBIN MESSENGER v1.1        ║
║           RENDER READY                ║
║                                       ║
║  🚀 Server running on port ${PORT}      ║
║  🌐 Ready for deployment              ║
║  📧 Features: Auth, Friends, Chat     ║
╚═══════════════════════════════════════╝
    `);
});