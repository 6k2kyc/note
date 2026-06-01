// --- GLOBAL STATE ---
let currentUser = null;
let allMemos = [];
let filteredMemos = [];
let authMode = 'login'; // 'login' or 'register'

// --- HELPER: COLOR CONVERSION (FOR DARK GLOWS) ---
// Converts a hex color string to rgb components for CSS drop-shadows
function hexToRgb(hex) {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16)
  } : { r: 255, g: 255, b: 255 };
}

// --- INITIALIZATION ---
document.addEventListener('DOMContentLoaded', () => {
  checkSession();
});

// Refresh Lucide icons after DOM manipulation
function refreshIcons() {
  if (typeof lucide !== 'undefined') {
    lucide.createIcons();
  }
}

// --- SCREEN TRANSITIONS ---
function showScreen(screenId) {
  // Hide all screens
  document.querySelectorAll('.screen').forEach(screen => {
    screen.classList.remove('active');
  });
  
  // Show target screen
  const target = document.getElementById(screenId);
  if (target) {
    target.classList.add('active');
  }
  refreshIcons();
}

// --- API FETCH UTILITY ---
async function apiRequest(url, options = {}) {
  const defaultHeaders = {
    'Content-Type': 'application/json',
  };

  options.headers = {
    ...defaultHeaders,
    ...options.headers
  };

  try {
    const response = await fetch(url, options);
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || '알 수 없는 오류가 발생했습니다.');
    }

    return data;
  } catch (error) {
    console.error(`API Error (${url}):`, error);
    throw error;
  }
}

// --- SESSION CHECK ---
async function checkSession() {
  try {
    const data = await apiRequest('/api/auth/me');
    if (data.loggedIn) {
      currentUser = data.user;
      document.getElementById('username-display').textContent = currentUser.username;
      showScreen('dashboard-screen');
      await fetchMemos();
    } else {
      currentUser = null;
      showScreen('auth-screen');
    }
  } catch (err) {
    currentUser = null;
    showScreen('auth-screen');
  }
}

// --- AUTHENTICATION HANDLERS ---
function switchAuthTab(mode) {
  authMode = mode;
  const loginTab = document.getElementById('tab-login');
  const registerTab = document.getElementById('tab-register');
  const submitBtnText = document.querySelector('#auth-submit-btn span');
  const errorAlert = document.getElementById('auth-error');
  const successAlert = document.getElementById('auth-success');

  // Hide alerts
  errorAlert.classList.add('hidden');
  successAlert.classList.add('hidden');

  if (mode === 'login') {
    loginTab.classList.add('active');
    registerTab.classList.remove('active');
    submitBtnText.textContent = '로그인하기';
  } else {
    loginTab.classList.remove('active');
    registerTab.classList.add('active');
    submitBtnText.textContent = '가입 완료하기';
  }
  
  // Reset form
  document.getElementById('auth-form').reset();
  refreshIcons();
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  
  const usernameInput = document.getElementById('username');
  const passwordInput = document.getElementById('password');
  const errorAlert = document.getElementById('auth-error');
  const successAlert = document.getElementById('auth-success');
  const submitBtn = document.getElementById('auth-submit-btn');

  const username = usernameInput.value.trim();
  const password = passwordInput.value;

  // Clear states
  errorAlert.classList.add('hidden');
  successAlert.classList.add('hidden');
  submitBtn.disabled = true;

  const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/register';

  try {
    const data = await apiRequest(endpoint, {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });

    // Success
    successAlert.querySelector('.alert-text').textContent = 
      authMode === 'login' ? '로그인에 성공했습니다! 환영합니다.' : '회원가입에 성공했습니다! 대시보드로 이동합니다.';
    successAlert.classList.remove('hidden');

    setTimeout(async () => {
      currentUser = data.user;
      document.getElementById('username-display').textContent = currentUser.username;
      
      // Reset forms & status
      document.getElementById('auth-form').reset();
      successAlert.classList.add('hidden');
      submitBtn.disabled = false;
      
      showScreen('dashboard-screen');
      await fetchMemos();
    }, 1200);

  } catch (error) {
    errorAlert.querySelector('.alert-text').textContent = error.message;
    errorAlert.classList.remove('hidden');
    submitBtn.disabled = false;
    refreshIcons();
  }
}

async function handleLogout() {
  try {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    currentUser = null;
    allMemos = [];
    filteredMemos = [];
    showScreen('auth-screen');
    switchAuthTab('login');
  } catch (error) {
    alert('로그아웃 중 오류가 발생했습니다: ' + error.message);
  }
}

// --- MEMO CRUD HANDLERS ---
async function fetchMemos() {
  try {
    allMemos = await apiRequest('/api/memos');
    filteredMemos = [...allMemos];
    renderMemos();
  } catch (error) {
    console.error('메모 목록을 가져오는 데 실패했습니다:', error);
  }
}

function renderMemos() {
  const grid = document.getElementById('memos-grid');
  const emptyState = document.getElementById('empty-state');

  // Clear previous list
  grid.innerHTML = '';

  if (filteredMemos.length === 0) {
    grid.classList.add('hidden');
    emptyState.classList.remove('hidden');
    return;
  }

  grid.classList.remove('hidden');
  emptyState.classList.add('hidden');

  filteredMemos.forEach(memo => {
    const card = document.createElement('div');
    card.className = 'memo-card';
    
    // Set custom CSS variables for color styling
    const rgb = hexToRgb(memo.color);
    card.style.setProperty('--theme-color', memo.color);
    card.style.setProperty('--theme-rgb', `${rgb.r}, ${rgb.g}, ${rgb.b}`);

    // Format updated date
    const date = new Date(memo.updated_at);
    const dateFormatted = `${date.getFullYear()}. ${String(date.getMonth() + 1).padStart(2, '0')}. ${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

    // Secure strings to prevent XSS injection
    const safeTitle = escapeHTML(memo.title || '제목 없음');
    const safeContent = escapeHTML(memo.content || '');

    card.innerHTML = `
      <div class="memo-body" onclick="openNoteModal(${memo.id})">
        <h4 class="memo-title">${safeTitle}</h4>
        <div class="memo-text">${safeContent}</div>
      </div>
      <div class="memo-footer">
        <span class="memo-date" title="작성일자: ${memo.created_at}">${dateFormatted}</span>
        <div class="memo-actions">
          <button class="action-btn" onclick="openNoteModal(${memo.id})" title="메모 수정">
            <i data-lucide="edit-3"></i>
          </button>
          <button class="action-btn delete-btn" onclick="openDeleteModal(${memo.id}, event)" title="메모 삭제">
            <i data-lucide="trash-2"></i>
          </button>
        </div>
      </div>
    `;

    grid.appendChild(card);
  });

  refreshIcons();
}

// Escapes special characters to prevent HTML/XSS injection
function escapeHTML(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// --- MEMO WRITE/EDIT MODAL HANDLERS ---
function selectNoteColor(color, element) {
  // Update inputs
  document.getElementById('note-color-input').value = color;
  
  // Update active border
  document.querySelectorAll('.color-option').forEach(opt => {
    opt.classList.remove('active');
  });
  element.classList.add('active');
}

function openNoteModal(memoId = null) {
  const modal = document.getElementById('note-modal');
  const form = document.getElementById('note-form');
  const modalTitle = document.getElementById('modal-title');
  const errorAlert = document.getElementById('modal-error');

  // Reset & Clear
  form.reset();
  errorAlert.classList.add('hidden');

  // Set default color select (White)
  const defaultColor = '#ffffff';
  document.getElementById('note-color-input').value = defaultColor;
  document.querySelectorAll('.color-option').forEach(opt => {
    if (opt.getAttribute('data-color') === defaultColor) {
      opt.classList.add('active');
    } else {
      opt.classList.remove('active');
    }
  });

  if (memoId) {
    // Edit Mode
    modalTitle.textContent = '메모 수정';
    const memo = allMemos.find(m => m.id === memoId);
    if (memo) {
      document.getElementById('note-id').value = memo.id;
      document.getElementById('note-title-input').value = memo.title;
      document.getElementById('note-content-input').value = memo.content;
      
      const memoColor = memo.color || '#ffffff';
      document.getElementById('note-color-input').value = memoColor;
      
      document.querySelectorAll('.color-option').forEach(opt => {
        if (opt.getAttribute('data-color') === memoColor) {
          opt.classList.add('active');
        } else {
          opt.classList.remove('active');
        }
      });
    }
  } else {
    // Create Mode
    modalTitle.textContent = '새 메모 작성';
    document.getElementById('note-id').value = '';
  }

  modal.classList.remove('hidden');
  document.getElementById('note-title-input').focus();
  refreshIcons();
}

function closeNoteModal() {
  document.getElementById('note-modal').classList.add('hidden');
}

function closeNoteModalOnOutsideClick(event) {
  if (event.target.id === 'note-modal') {
    closeNoteModal();
  }
}

async function handleNoteSubmit(event) {
  event.preventDefault();

  const id = document.getElementById('note-id').value;
  const title = document.getElementById('note-title-input').value.trim();
  const content = document.getElementById('note-content-input').value.trim();
  const color = document.getElementById('note-color-input').value;
  const errorAlert = document.getElementById('modal-error');
  const submitBtn = document.getElementById('note-submit-btn');

  if (!title && !content) {
    errorAlert.querySelector('.alert-text').textContent = '제목이나 내용 중 하나는 반드시 입력해야 합니다.';
    errorAlert.classList.remove('hidden');
    refreshIcons();
    return;
  }

  submitBtn.disabled = true;
  errorAlert.classList.add('hidden');

  const isEdit = id !== '';
  const url = isEdit ? `/api/memos/${id}` : '/api/memos';
  const method = isEdit ? 'PUT' : 'POST';

  try {
    await apiRequest(url, {
      method,
      body: JSON.stringify({ title, content, color })
    });

    closeNoteModal();
    await fetchMemos();
  } catch (error) {
    errorAlert.querySelector('.alert-text').textContent = error.message;
    errorAlert.classList.remove('hidden');
    refreshIcons();
  } finally {
    submitBtn.disabled = false;
  }
}

// --- DELETE NOTE CONFIRMATION HANDLERS ---
function openDeleteModal(memoId, event) {
  // Prevent card click event from triggering when clicking delete action button
  if (event) {
    event.stopPropagation();
  }
  
  document.getElementById('delete-note-id').value = memoId;
  document.getElementById('delete-modal').classList.remove('hidden');
  refreshIcons();
}

function closeDeleteModal() {
  document.getElementById('delete-modal').classList.add('hidden');
}

function closeDeleteModalOnOutsideClick(event) {
  if (event.target.id === 'delete-modal') {
    closeDeleteModal();
  }
}

async function confirmDeleteNote() {
  const memoId = document.getElementById('delete-note-id').value;
  if (!memoId) return;

  try {
    await apiRequest(`/api/memos/${memoId}`, {
      method: 'DELETE'
    });
    
    closeDeleteModal();
    await fetchMemos();
  } catch (error) {
    alert('메모 삭제에 실패했습니다: ' + error.message);
  }
}

// --- SEARCH & FILTER ---
function filterMemos() {
  const query = document.getElementById('search-input').value.toLowerCase().trim();
  const clearBtn = document.getElementById('clear-search-btn');

  if (query.length > 0) {
    clearBtn.classList.remove('hidden');
  } else {
    clearBtn.classList.add('hidden');
  }

  filteredMemos = allMemos.filter(memo => {
    const titleMatch = memo.title && memo.title.toLowerCase().includes(query);
    const contentMatch = memo.content && memo.content.toLowerCase().includes(query);
    return titleMatch || contentMatch;
  });

  renderMemos();
}

function clearSearch() {
  const searchInput = document.getElementById('search-input');
  searchInput.value = '';
  document.getElementById('clear-search-btn').classList.add('hidden');
  filteredMemos = [...allMemos];
  renderMemos();
  searchInput.focus();
}
