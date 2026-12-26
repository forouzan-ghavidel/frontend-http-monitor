# HTTP Monitor

A dashboard built with HTML, CSS, and JavaScript for managing monitored URLs. Users can register, sign in, adjust monitoring settings, and view UTC daily statistics and alert history.

## Prerequisites

- Node.js 24.18 or newer with npm and npx
- Python 3 for the local web server
- A web browser

## Run locally

From the repository root, start Prism with the bundled OpenAPI contract.

```sh
npx @stoplight/prism-cli mock http-monitor.yaml
```

In a second terminal at the repository root, start the frontend.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the dashboard](http://127.0.0.1:8000). Use a username and password that meet the form requirements to try the Prism sign-in flow.

## Configure the API

Set `API_BASE_URL` in [api.js](api.js) to change the server address. The default is `http://localhost:4010`. A backend on a different origin must allow requests from the frontend origin through CORS.

## Prism behavior

Prism returns examples from the contract and does not persist accounts or URL changes. The dashboard shows the create or edit response under **Latest change** and reloads the URL list from the API. Prism can also return the contract's example statistics date for other valid date requests.

## AI assistance

AI assistance was used to implement the frontend and verify it against the OpenAPI contract.
