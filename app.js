import { ApiError, apiRequest } from './api.js';

const TOKEN_KEY = 'httpMonitorToken';
const auth = document.querySelector('#auth');
const dashboard = document.querySelector('#dashboard');
const logoutButton = document.querySelector('#logout');
const loginForm = document.querySelector('#login-form');
const registerForm = document.querySelector('#register-form');
const loginNotice = document.querySelector('#login-notice');
const registerNotice = document.querySelector('#register-notice');
let session;

function showNotice(element, message = '', kind = 'info') {
    element.textContent = message;
    element.dataset.kind = kind;
    element.hidden = !message;
}

function openDashboard(token) {
    sessionStorage.setItem(TOKEN_KEY, token);
    session = new AbortController();
    auth.hidden = true;
    dashboard.hidden = false;
    logoutButton.hidden = false;
    document.querySelector('#dashboard-title').focus();
}

function signOut(message, kind = 'info') {
    session?.abort();
    session = undefined;
    sessionStorage.removeItem(TOKEN_KEY);
    dashboard.hidden = true;
    logoutButton.hidden = true;
    auth.hidden = false;
    loginForm.reset();
    registerForm.reset();
    showNotice(registerNotice);
    showNotice(loginNotice, message, kind);
    loginForm.elements.username.focus();
}

async function protectedRequest(path, options = {}) {
    const { signal } = session;
    try {
        const data = await apiRequest(path, {
            ...options,
            signal,
            token: sessionStorage.getItem(TOKEN_KEY)
        });
        signal.throwIfAborted();
        return data;
    } catch (error) {
        signal.throwIfAborted();
        if (error instanceof ApiError && error.status === 401) {
            signOut('Your session ended. Sign in again.', 'error');
            signal.throwIfAborted();
        }
        throw error;
    }
}

function handleCredentials(form, notice, path, loadingMessage, onSuccess) {
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const { username, password } = Object.fromEntries(new FormData(form));
        const passwordLength = Array.from(password).length;

        if (!/^[a-zA-Z0-9_]{3,32}$/.test(username)) {
            showNotice(notice, 'Use 3–32 letters (A–Z), digits, or underscores.', 'error');
            form.elements.username.focus();
            return;
        }
        if (passwordLength < 8 || passwordLength > 64) {
            showNotice(notice, 'Use a password with 8–64 characters.', 'error');
            form.elements.password.focus();
            return;
        }

        const button = form.querySelector('button');
        button.disabled = true;
        showNotice(notice, loadingMessage);
        try {
            const result = await apiRequest(path, { method: 'POST', body: { username, password } });
            onSuccess(result);
            form.reset();
        } catch (error) {
            showNotice(notice, error.message, 'error');
        } finally {
            button.disabled = false;
        }
    });
}

handleCredentials(loginForm, loginNotice, '/login', 'Signing in…', (result) => {
    if (typeof result.access_token !== 'string' || !result.access_token) {
        throw new Error('The API did not send a sign-in token.');
    }
    showNotice(loginNotice);
    openDashboard(result.access_token);
});

handleCredentials(registerForm, registerNotice, '/users', 'Creating your account…', (user) => {
    showNotice(registerNotice, `Account created for ${user.username} (ID ${user.id}).`, 'success');
});

logoutButton.addEventListener('click', () => signOut('You signed out.'));

const savedToken = sessionStorage.getItem(TOKEN_KEY);
if (savedToken) {
    openDashboard(savedToken);
}
