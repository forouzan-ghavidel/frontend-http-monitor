const API_BASE_URL = 'http://localhost:4010';

export class ApiError extends Error {
    constructor(status, message, code) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

export async function apiRequest(path, { method = 'GET', body, token, signal } = {}) {
    const headers = { Accept: 'application/json' };

    if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
    }
    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    let response;
    try {
        response = await fetch(API_BASE_URL.replace(/\/$/, '') + path, {
            method,
            headers,
            signal,
            body: body === undefined ? undefined : JSON.stringify(body)
        });
    } catch {
        throw new Error('Could not reach the API. Check the server and try again.');
    }

    let data;
    try {
        data = await response.json();
    } catch (error) {
        if (response.ok && error instanceof SyntaxError) {
            throw new Error('The API returned an invalid JSON response.');
        }
        if (response.ok) {
            throw new Error('The connection ended before the API response could be read.');
        }
    }

    if (!response.ok) {
        throw new ApiError(
            response.status,
            data?.message || `The API returned HTTP ${response.status}.`,
            data?.code
        );
    }

    return data;
}
