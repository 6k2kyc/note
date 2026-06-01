const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const path = require('path');
const db = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

// Body parsing middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Session middleware configuration
app.use(session({
  secret: 'personal_memo_secret_key_12345', // In production, this should be in environment variables
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
    httpOnly: true,
    sameSite: 'strict',
    secure: false // Set to true if using HTTPS
  }
}));

// Serve static files from the 'public' directory
app.use(express.static(path.join(__dirname, 'public')));

// Authentication Middleware to protect routes
function requireAuth(req, res, next) {
  if (req.session && req.session.userId) {
    next();
  } else {
    res.status(401).json({ error: 'Unauthorized. Please log in first.' });
  }
}

// ==========================================
// AUTHENTICATION ENDPOINTS
// ==========================================

// Register a new user
app.post('/api/auth/register', async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  const trimmedUsername = username.trim();
  if (trimmedUsername.length < 3) {
    return res.status(400).json({ error: 'Username must be at least 3 characters long.' });
  }
  if (password.length < 4) {
    return res.status(400).json({ error: 'Password must be at least 4 characters long.' });
  }

  try {
    // Check if user already exists
    const existingUser = await db.get('SELECT id FROM users WHERE username = ?', [trimmedUsername]);
    if (existingUser) {
      return res.status(400).json({ error: 'Username is already taken.' });
    }

    // Hash the password securely using bcryptjs
    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(password, saltRounds);

    // Save the user in the database
    const result = await db.run(
      'INSERT INTO users (username, password) VALUES (?, ?)',
      [trimmedUsername, hashedPassword]
    );

    // Automatically log the user in after registration
    req.session.userId = result.id;
    req.session.username = trimmedUsername;

    res.status(201).json({
      success: true,
      message: 'Registration successful',
      user: { username: trimmedUsername }
    });
  } catch (err) {
    console.error('Registration error:', err);
    res.status(500).json({ error: 'Internal server error during registration.' });
  }
});

// Login
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  const trimmedUsername = username.trim();

  try {
    // Retrieve the user from database
    const user = await db.get('SELECT * FROM users WHERE username = ?', [trimmedUsername]);
    if (!user) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    // Compare hashed password
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    // Set session data
    req.session.userId = user.id;
    req.session.username = user.username;

    res.json({
      success: true,
      message: 'Login successful',
      user: { username: user.username }
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Internal server error during login.' });
  }
});

// Logout
app.post('/api/auth/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      console.error('Logout error:', err);
      return res.status(500).json({ error: 'Could not log out. Please try again.' });
    }
    res.clearCookie('connect.sid'); // Clear session cookie
    res.json({ success: true, message: 'Logged out successfully.' });
  });
});

// Check Current Session Status
app.get('/api/auth/me', (req, res) => {
  if (req.session && req.session.userId) {
    res.json({
      loggedIn: true,
      user: { username: req.session.username }
    });
  } else {
    res.json({ loggedIn: false });
  }
});


// ==========================================
// MEMO CRUD ENDPOINTS (Protected)
// ==========================================

// Get all memos of the logged-in user
app.get('/api/memos', requireAuth, async (req, res) => {
  try {
    const memos = await db.all(
      'SELECT id, title, content, color, created_at, updated_at FROM memos WHERE user_id = ? ORDER BY updated_at DESC',
      [req.session.userId]
    );
    res.json(memos);
  } catch (err) {
    console.error('Fetch memos error:', err);
    res.status(500).json({ error: 'Failed to retrieve memos.' });
  }
});

// Create a new memo
app.post('/api/memos', requireAuth, async (req, res) => {
  const { title, content, color } = req.body;

  if (!title && !content) {
    return res.status(400).json({ error: 'Memo must have at least a title or content.' });
  }

  const memoTitle = (title || '').trim();
  const memoContent = (content || '').trim();
  const memoColor = color || '#ffffff'; // Default to white

  try {
    const result = await db.run(
      'INSERT INTO memos (user_id, title, content, color) VALUES (?, ?, ?, ?)',
      [req.session.userId, memoTitle, memoContent, memoColor]
    );

    const newMemo = await db.get(
      'SELECT id, title, content, color, created_at, updated_at FROM memos WHERE id = ?',
      [result.id]
    );

    res.status(201).json(newMemo);
  } catch (err) {
    console.error('Create memo error:', err);
    res.status(500).json({ error: 'Failed to create memo.' });
  }
});

// Update an existing memo
app.put('/api/memos/:id', requireAuth, async (req, res) => {
  const memoId = req.params.id;
  const { title, content, color } = req.body;

  if (!title && !content) {
    return res.status(400).json({ error: 'Memo must have at least a title or content.' });
  }

  const memoTitle = (title || '').trim();
  const memoContent = (content || '').trim();
  const memoColor = color || '#ffffff';

  try {
    // Check if the memo exists and belongs to the logged-in user
    const existingMemo = await db.get(
      'SELECT id FROM memos WHERE id = ? AND user_id = ?',
      [memoId, req.session.userId]
    );

    if (!existingMemo) {
      return res.status(404).json({ error: 'Memo not found or access denied.' });
    }

    // Update the memo
    await db.run(
      'UPDATE memos SET title = ?, content = ?, color = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [memoTitle, memoContent, memoColor, memoId]
    );

    // Fetch the updated memo
    const updatedMemo = await db.get(
      'SELECT id, title, content, color, created_at, updated_at FROM memos WHERE id = ?',
      [memoId]
    );

    res.json(updatedMemo);
  } catch (err) {
    console.error('Update memo error:', err);
    res.status(500).json({ error: 'Failed to update memo.' });
  }
});

// Delete a memo
app.delete('/api/memos/:id', requireAuth, async (req, res) => {
  const memoId = req.params.id;

  try {
    // Check if the memo exists and belongs to the logged-in user
    const existingMemo = await db.get(
      'SELECT id FROM memos WHERE id = ? AND user_id = ?',
      [memoId, req.session.userId]
    );

    if (!existingMemo) {
      return res.status(404).json({ error: 'Memo not found or access denied.' });
    }

    // Delete the memo
    await db.run('DELETE FROM memos WHERE id = ?', [memoId]);

    res.json({ success: true, message: 'Memo deleted successfully.' });
  } catch (err) {
    console.error('Delete memo error:', err);
    res.status(500).json({ error: 'Failed to delete memo.' });
  }
});

// Fallback to index.html for frontend single page routing
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});
