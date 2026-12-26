import { ApiError, apiRequest } from './api.js';

const THEME_KEY = 'httpMonitorTheme';
const themeToggle = document.querySelector('#theme-toggle');
const loginView = document.querySelector('#login-view');
const registerView = document.querySelector('#register-view');

const TOKEN_KEY = 'httpMonitorToken';
const auth = document.querySelector('#auth');
const dashboard = document.querySelector('#dashboard');
const logoutButton = document.querySelector('#logout');
const loginForm = document.querySelector('#login-form');
const registerForm = document.querySelector('#register-form');
const loginNotice = document.querySelector('#login-notice');
const registerNotice = document.querySelector('#register-notice');
const URL_LIMIT = 20;
const urlList = document.querySelector('#url-list');
const urlCount = document.querySelector('#url-count');
const urlsNotice = document.querySelector('#urls-notice');
const refreshButton = document.querySelector('#refresh-urls');
const addForm = document.querySelector('#add-url-form');
const addButton = addForm.querySelector('button');
const addNotice = document.querySelector('#add-notice');
const quotaNotice = document.querySelector('#quota-notice');
const saveResult = document.querySelector('#save-result');
const saveNotice = document.querySelector('#save-notice');
const savedUrl = document.querySelector('#saved-url');
const editDialog = document.querySelector('#edit-dialog');
const editForm = document.querySelector('#edit-url-form');
const editButton = editForm.querySelector('button');
const closeEditButton = document.querySelector('#close-edit');
const activityUrl = document.querySelector('#activity-url');
const statsForm = document.querySelector('#stats-form');
const statsDate = statsForm.elements.date;
const statsButton = statsForm.querySelector('button');
const statsNotice = document.querySelector('#stats-notice');
const statsResult = document.querySelector('#stats-result');
const statsChart = document.querySelector('#stats-chart');
const alertList = document.querySelector('#alert-list');
const alertsNotice = document.querySelector('#alerts-notice');
const refreshAlertsButton = document.querySelector('#refresh-alerts');
let alertsRequest = 0;
let statsRequest = 0;
const editNotice = document.querySelector('#edit-notice');
const timeFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC' });

let urls = [];
let listRequest = 0;
let adding = false;
let editingUrl;
let session;
let signingInOrRegistering = false;

function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    themeToggle.textContent = theme === 'dark' ? 'Light theme' : 'Dark theme';
}

function showAuthView(showRegistration) {
    loginView.hidden = showRegistration;
    registerView.hidden = !showRegistration;
    (showRegistration ? registerForm : loginForm).elements.username.focus();
}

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
    loadUrls();
}

function signOut(message, kind = 'info') {
    session?.abort();
    session = undefined;
    sessionStorage.removeItem(TOKEN_KEY);
    listRequest++;
    urls = [];
    urlList.replaceChildren();
    urlCount.textContent = '';
    statsDate.value = utcToday();
    syncActivityUrls();
    clearStatistics();
    adding = false;
    updateAddButton();
    addForm.reset();
    editButton.disabled = false;
    closeEditButton.disabled = false;
    showNotice(addNotice);
    showNotice(urlsNotice);
    savedUrl.replaceChildren();
    showNotice(saveNotice);
    saveResult.hidden = true;
    editDialog.close();
    dashboard.hidden = true;
    logoutButton.hidden = true;
    auth.hidden = false;
    loginForm.reset();
    registerForm.reset();
    showNotice(registerNotice);
    showNotice(loginNotice, message, kind);
    showAuthView(false);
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
        if (signingInOrRegistering) {
            return;
        }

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

        signingInOrRegistering = true;
        loginForm.querySelector('button').disabled = true;
        registerForm.querySelector('button').disabled = true;
        showNotice(notice, loadingMessage);
        try {
            const result = await apiRequest(path, { method: 'POST', body: { username, password } });
            onSuccess(result);
            form.reset();
        } catch (error) {
            showNotice(notice, error.message, 'error');
        } finally {
            signingInOrRegistering = false;
            loginForm.querySelector('button').disabled = false;
            registerForm.querySelector('button').disabled = false;
        }
    });
}

handleCredentials(loginForm, loginNotice, '/login', 'Signing in…', (result) => {
    if (typeof result?.access_token !== 'string' || !result.access_token) {
        throw new Error('The API did not send a sign-in token.');
    }
    showNotice(loginNotice);
    openDashboard(result.access_token);
});

handleCredentials(registerForm, registerNotice, '/users', 'Creating your account…', (user) => {
    showNotice(registerNotice, `Account created for ${user.username} (ID ${user.id}).`, 'success');
});

function readableTime(timestamp) {
    return timeFormat.format(new Date(timestamp)) + ' UTC';
}

function renderUrl(url, allowEdit = false) {
    const card = document.createElement('article');
    card.className = 'url-card';
    const heading = document.createElement('div');
    heading.className = 'url-heading';
    const title = document.createElement('h4');
    title.textContent = url.url;
    const status = document.createElement('span');
    status.className = 'url-status';
    status.dataset.status = url.status;
    status.textContent = url.status;
    heading.append(title, status);

    const details = document.createElement('dl');
    details.className = 'url-details';
    const fields = [
        ['Interval', url.interval_seconds + ' seconds'],
        ['Error threshold', url.failure_threshold],
        ['Last check', url.last_checked_at === null ? 'Not checked yet' : readableTime(url.last_checked_at)],
        ['Last HTTP status', url.last_status_code ?? 'Unavailable'],
        ['Consecutive errors', url.consecutive_failures]
    ];
    for (const [label, value] of fields) {
        const field = document.createElement('div');
        const term = document.createElement('dt');
        const description = document.createElement('dd');
        term.textContent = label;
        description.textContent = value;
        field.append(term, description);
        details.append(field);
    }
    card.append(heading, details);

    if (allowEdit) {
        const edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'secondary edit-button';
        edit.textContent = 'Edit settings';
        edit.setAttribute('aria-label', 'Edit settings for ' + url.url);
        edit.addEventListener('click', () => openEditDialog(url));
        card.append(edit);
    }

    return card;
}

function updateAddButton() {
    const limitReached = urls.length >= URL_LIMIT;
    addButton.disabled = adding || limitReached;
    showNotice(quotaNotice, limitReached ? 'You have reached the limit of 20 monitored URLs.' : '');
}

async function loadUrls() {
    const request = ++listRequest;
    refreshButton.disabled = true;
    showNotice(urlsNotice, 'Loading monitored URLs…');

    try {
        const result = await protectedRequest('/urls');
        if (request !== listRequest) {
            return;
        }

        urls = result;
        urlList.replaceChildren(...urls.map(url => renderUrl(url, true)));
        urlCount.textContent = urls.length + ' of ' + URL_LIMIT + ' URLs';
        showNotice(urlsNotice, urls.length === 0 ? 'No URLs are registered yet.' : '');
        updateAddButton();
        syncActivityUrls();
    } catch (error) {
        if (request === listRequest && error.name !== 'AbortError') {
            showNotice(urlsNotice, error.message, 'error');
        }
    } finally {
        if (request === listRequest) {
            refreshButton.disabled = false;
        }
    }
}

function monitoringSettings(form) {
    const interval = form.elements.interval_seconds.valueAsNumber;
    const threshold = form.elements.failure_threshold.valueAsNumber;
    if (!Number.isInteger(interval) || interval < 30 || interval > 300) {
        throw new Error('Enter a whole-number interval from 30 to 300 seconds.');
    }
    if (!Number.isInteger(threshold) || threshold < 0 || threshold > 100) {
        throw new Error('Enter a whole-number error threshold from 0 to 100.');
    }
    return { interval_seconds: interval, failure_threshold: threshold };
}

function monitoringUrl(value) {
    const invalidUrl = 'Enter a valid HTTP or HTTPS URL with at most 2,048 characters.';
    if (!/^https?:\/\/[^/?#]/.test(value) || /[\s\\\u0000-\u001f\u007f]|%(?![\da-f]{2})/i.test(value)) {
        throw new Error(invalidUrl);
    }

    let url;
    try {
        url = new URL(value);
    } catch {
        throw new Error(invalidUrl);
    }

    const address = /[^\u0021-\u007e]/.test(value) ? url.href : value;
    if (address.length > 2048) {
        throw new Error(invalidUrl);
    }
    return address;
}

function showSavedUrl(url, message) {
    savedUrl.replaceChildren(renderUrl(url));
    saveResult.hidden = false;
    showNotice(saveNotice, message, 'success');
    document.querySelector('#save-title').focus();
}

function openEditDialog(url) {
    editingUrl = url;
    document.querySelector('#edit-url').textContent = url.url;
    editForm.elements.interval_seconds.value = url.interval_seconds;
    editForm.elements.failure_threshold.value = url.failure_threshold;
    showNotice(editNotice);
    editDialog.showModal();
}

refreshButton.addEventListener('click', loadUrls);

addForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (adding || urls.length >= URL_LIMIT) {
        return;
    }
    const activeSession = session;
    try {
        const body = { url: monitoringUrl(addForm.elements.url.value), ...monitoringSettings(addForm) };
        adding = true;
        updateAddButton();
        showNotice(addNotice, 'Adding URL…');
        const result = await protectedRequest('/urls', { method: 'POST', body });
        addForm.reset();
        showNotice(addNotice);
        showSavedUrl(result, 'URL added');
        await loadUrls();
    } catch (error) {
        if (error.name !== 'AbortError') {
            showNotice(addNotice, error.message, 'error');
        }
    } finally {
        if (session === activeSession) {
            adding = false;
            updateAddButton();
        }
    }
});

editForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (editButton.disabled) {
        return;
    }
    const activeSession = session;
    try {
        const body = monitoringSettings(editForm);
        editButton.disabled = true;
        closeEditButton.disabled = true;
        showNotice(editNotice, 'Saving settings…');
        const result = await protectedRequest('/urls/' + editingUrl.id, { method: 'PATCH', body });
        editDialog.close();
        showSavedUrl(result, 'Settings saved');
        await loadUrls();
    } catch (error) {
        if (error.name !== 'AbortError') {
            showNotice(editNotice, error.message, 'error');
        }
    } finally {
        if (session === activeSession) {
            editButton.disabled = false;
            closeEditButton.disabled = false;
        }
    }
});

closeEditButton.addEventListener('click', () => editDialog.close());
editDialog.addEventListener('cancel', (event) => {
    if (editButton.disabled) {
        event.preventDefault();
    }
});

function utcToday() {
    return new Date().toISOString().slice(0, 10);
}

function syncActivityUrls() {
    const previous = activityUrl.value;
    const options = [new Option('Choose a monitored URL', '')];
    for (const url of urls) {
        const isDuplicate = urls.some(other => other.id !== url.id && other.url === url.url);
        const label = isDuplicate ? url.url + ' (#' + url.id + ')' : url.url;
        options.push(new Option(label, String(url.id)));
    }
    activityUrl.replaceChildren(...options);
    activityUrl.disabled = urls.length === 0;
    if (urls.some(url => String(url.id) === previous)) {
        activityUrl.value = previous;
    }
    if (activityUrl.value !== previous) {
        showSelectedActivity();
    }
}

function clearStatistics() {
    statsRequest++;
    statsResult.hidden = true;
    statsButton.disabled = !activityUrl.value;
    showNotice(statsNotice, activityUrl.value ? '' : 'Choose a monitored URL to see its statistics.');
}

function renderStatistics(stats, requestedDate) {
    document.querySelector('#stats-day').textContent = stats.date + ' UTC';
    document.querySelector('#total-checks').textContent = stats.total_checks;
    document.querySelector('#successful-checks').textContent = stats.successful_checks;
    document.querySelector('#failed-checks').textContent = stats.failed_checks;

    statsChart.hidden = stats.total_checks === 0;
    if (stats.total_checks > 0) {
        const successPercent = (stats.successful_checks / stats.total_checks) * 100;
        const failurePercent = (stats.failed_checks / stats.total_checks) * 100;
        document.querySelector('#success-bar').style.width = successPercent + '%';
        document.querySelector('#failure-bar').style.width = failurePercent + '%';
    }

    statsResult.hidden = false;
    let message = '';
    if (stats.date !== requestedDate) {
        message = 'The API returned statistics for ' + stats.date + ' UTC.';
    }
    if (stats.total_checks === 0) {
        message += (message ? ' ' : '') + 'No checks were completed on this UTC date.';
    }
    showNotice(statsNotice, message);
}

function showSelectedActivity() {
    clearStatistics();
    loadAlerts();
}

activityUrl.addEventListener('change', showSelectedActivity);
statsDate.addEventListener('input', clearStatistics);
statsDate.value = utcToday();

statsForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const id = activityUrl.value;
    const date = statsDate.value;
    if (!id || statsButton.disabled) {
        return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !statsDate.checkValidity()) {
        showNotice(statsNotice, 'Choose a date in YYYY-MM-DD format.', 'error');
        return;
    }

    const request = ++statsRequest;
    statsResult.hidden = true;
    statsButton.disabled = true;
    showNotice(statsNotice, 'Loading daily statistics…');
    try {
        const stats = await protectedRequest('/urls/' + id + '/statistics?date=' + encodeURIComponent(date));
        if (request === statsRequest) {
            renderStatistics(stats, date);
        }
    } catch (error) {
        if (request === statsRequest && error.name !== 'AbortError') {
            showNotice(statsNotice, error.message, 'error');
        }
    } finally {
        if (request === statsRequest) {
            statsButton.disabled = false;
        }
    }
});

function renderAlert(alert) {
    const item = document.createElement('li');
    const time = document.createElement('time');
    time.dateTime = alert.created_at;
    time.textContent = readableTime(alert.created_at);
    const counts = document.createElement('p');
    counts.textContent = 'Recorded errors: ' + alert.failure_count + ' | Threshold at alert: ' + alert.failure_threshold;
    item.append(time, counts);
    return item;
}

async function loadAlerts() {
    const request = ++alertsRequest;
    const id = activityUrl.value;
    alertList.replaceChildren();
    refreshAlertsButton.disabled = true;

    if (!id) {
        showNotice(alertsNotice, 'Choose a monitored URL to see its alerts.');
        return;
    }

    showNotice(alertsNotice, 'Loading alerts…');
    try {
        const alerts = await protectedRequest('/urls/' + id + '/alerts');
        if (request === alertsRequest) {
            alertList.replaceChildren(...alerts.map(renderAlert));
            showNotice(alertsNotice, alerts.length === 0 ? 'No alerts for this URL.' : '');
        }
    } catch (error) {
        if (request === alertsRequest && error.name !== 'AbortError') {
            showNotice(alertsNotice, error.message, 'error');
        }
    } finally {
        if (request === alertsRequest) {
            refreshAlertsButton.disabled = false;
        }
    }
}

refreshAlertsButton.addEventListener('click', loadAlerts);

let savedTheme;
try {
    savedTheme = localStorage.getItem(THEME_KEY);
} catch {
    // The theme can still be switched when storage is unavailable.
}
applyTheme(savedTheme === 'light' ? 'light' : 'dark');

themeToggle.addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(theme);
    try {
        localStorage.setItem(THEME_KEY, theme);
    } catch {
        // Keep the selected theme for this page.
    }
});

document.querySelector('#show-register').addEventListener('click', () => showAuthView(true));
document.querySelector('#show-login').addEventListener('click', () => showAuthView(false));

logoutButton.addEventListener('click', () => signOut('You signed out.'));

const savedToken = sessionStorage.getItem(TOKEN_KEY);
if (savedToken) {
    openDashboard(savedToken);
}
